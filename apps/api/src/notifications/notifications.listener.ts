import { Injectable, OnModuleInit } from '@nestjs/common';
import { getCityByCode, getDistrict } from '@nakliyat/locations';
import { formatTrPhone } from '../common/utils/phone.js';
import { DomainEvents } from '../events/domain-events.js';
import type { MovingRequest } from '../generated/prisma/client.js';
import {
  BankTransferStatus,
  BookingActor,
  BookingStatus,
  QuoteStatus,
  RequestStatus,
  UserRole,
  UserStatus,
  VerificationStatus,
} from '../generated/prisma/enums.js';
import { ONBOARDING_COMPANY_SELECT, onboardingMissing } from '../companies/onboarding-rules.js';
import { autoCompleteDay } from '../reviews/review-rules.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from './notifications.service.js';
import { templates } from './templates.js';

const HOME_TYPE_LABELS: Record<string, string> = {
  STUDIO: 'Stüdyo (1+0)',
  ONE_PLUS_ONE: '1+1 ev',
  TWO_PLUS_ONE: '2+1 ev',
  THREE_PLUS_ONE: '3+1 ev',
  FOUR_PLUS_ONE: '4+1 ve üzeri ev',
  VILLA: 'Villa',
  OFFICE: 'Ofis',
};

/** "İstanbul, Kadıköy" biçiminde yer adı. Müşterinin açık adresi bildirimlere hiç girmez. */
const place = (cityCode: string, districtSlug: string) => {
  const city = getCityByCode(cityCode);
  if (!city) return cityCode;
  const district = getDistrict(city, districtSlug);
  return district ? `${city.name}, ${district.name}` : city.name;
};
const route = (r: MovingRequest) => ({
  from: place(r.fromCityCode, r.fromDistrict),
  to: place(r.toCityCode, r.toDistrict),
  moveDate: r.moveDate,
});

/** İş olaylarını dinleyip ilgili kişilere bildirim gönderir. */
@Injectable()
export class NotificationsListener implements OnModuleInit {
  constructor(
    private readonly events: DomainEvents,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.events.on('request.created', ({ requestId }) => this.onRequestCreated(requestId));
    this.events.on('request.quote_reminder_due', ({ requestId }) => this.onQuoteReminderDue(requestId));
    this.events.on('request.move_outcome_due', ({ requestId }) => this.onMoveOutcomeDue(requestId));
    this.events.on('quote.created', ({ quoteId }) => this.onQuoteCreated(quoteId));
    this.events.on('quote.accepted', ({ quoteId }) => this.onQuoteAccepted(quoteId));
    this.events.on('message.sent', ({ messageId }) => this.onMessageSent(messageId));
    this.events.on('booking.move_day_approaching', ({ bookingId }) => this.onMoveDayApproaching(bookingId));
    this.events.on('booking.completed', (p) => this.onBookingCompleted(p.bookingId, p.completedBy));
    this.events.on('booking.cancelled', (p) => this.onBookingCancelled(p.bookingId, p.cancelledBy));
    this.events.on('booking.completion_check', ({ bookingId }) => this.onCompletionCheck(bookingId));
    this.events.on('booking.disputed', ({ bookingId }) => this.onBookingDisputed(bookingId));
    this.events.on('booking.dispute_resolved', (p) => this.onDisputeResolved(p.bookingId, p.decision, p.note));
    this.events.on('review.created', ({ reviewId }) => this.onReviewCreated(reviewId));
    this.events.on('review.updated', ({ reviewId, previousRating }) => this.onReviewUpdated(reviewId, previousRating));
    this.events.on('company.verification_changed', ({ companyId }) => this.onVerificationChanged(companyId));
    this.events.on('company.name_change_reviewed', ({ changeId }) => this.onNameChangeReviewed(changeId));
    this.events.on('credit.transfer_reviewed', ({ transferId }) => this.onTransferReviewed(transferId));
    this.events.on('credit.card_paid', ({ paymentId }) => this.onCardPaid(paymentId));
    this.events.on('company_account.created', ({ userId }) => this.onCompanyAccountCreated(userId));
    this.events.on('company_account.reminder_due', ({ userId, step }) => this.onCompanyOnboardingReminder(userId, step));
  }

  /** Kaydı yarım firma hesabı ve eksikleri; firmanın yapacağı bir şey kalmadıysa null */
  private async incompleteCompanyAccount(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, fullName: true, company: { select: ONBOARDING_COMPANY_SELECT } },
    });
    if (!user || user.role !== UserRole.COMPANY) return null;
    const missing = onboardingMissing(user.company);
    if (!missing) return null;
    return { firstName: user.fullName.trim().split(/\s+/)[0] ?? user.fullName, hasProfile: !!user.company, missing };
  }

  async onCompanyAccountCreated(userId: string) {
    const account = await this.incompleteCompanyAccount(userId);
    if (!account || account.hasProfile) return;
    await this.notifications.notify(userId, templates.companyWelcome(account));
  }

  async onCompanyOnboardingReminder(userId: string, step: number | 'manual') {
    const account = await this.incompleteCompanyAccount(userId);
    if (!account) return;
    const openRequests = await this.prisma.movingRequest.count({
      where: { status: RequestStatus.OPEN, deletedAt: null, expiresAt: { gt: new Date() } },
    });
    await this.notifications.notify(userId, templates.companyOnboardingReminder({ ...account, step, openRequests }));
  }

  /** Talebin çıkış veya varış iline hizmet veren doğrulanmış firmalara haber ver. */
  async onRequestCreated(requestId: string) {
    const request = await this.prisma.movingRequest.findUnique({ where: { id: requestId } });
    if (!request) return;
    const cities = [...new Set([request.fromCityCode, request.toCityCode])];
    const companies = await this.prisma.company.findMany({
      where: {
        verificationStatus: VerificationStatus.VERIFIED,
        deletedAt: null,
        owner: { status: UserStatus.ACTIVE, deletedAt: null },
        OR: [{ cityCode: { in: cities } }, { serviceCities: { some: { cityCode: { in: cities } } } }],
      },
      select: { ownerId: true },
    });
    await this.notifications.notifyMany(
      companies.map((c) => c.ownerId),
      templates.newRequest({
        ...route(request),
        requestId,
        homeTypeLabel: HOME_TYPE_LABELS[request.homeType] ?? request.homeType,
      }),
    );
  }

  /** Seçim yapılmamış açık talep: geçerli tekliflerle müşteriye hatırlatma */
  async onQuoteReminderDue(requestId: string) {
    const now = new Date();
    const request = await this.prisma.movingRequest.findUnique({
      where: { id: requestId },
      include: { quotes: { where: { status: QuoteStatus.PENDING, validUntil: { gt: now } }, select: { priceTry: true } } },
    });
    if (!request || request.status !== RequestStatus.OPEN || request.deletedAt || !request.quotes.length) return;
    const lowest = request.quotes.reduce((min, q) => (q.priceTry.lessThan(min) ? q.priceTry : min), request.quotes[0]!.priceTry);
    await this.notifications.notify(
      request.customerId,
      templates.quoteReminder({
        ...route(request),
        requestId,
        quoteCount: request.quotes.length,
        lowestPriceTry: lowest.toString(),
        closesOn: request.expiresAt,
      }),
    );
  }

  /** Teklif seçilmeden taşınma tarihi geçti: "taşındın mı, hangi firmayla?" */
  async onMoveOutcomeDue(requestId: string) {
    const request = await this.prisma.movingRequest.findUnique({
      where: { id: requestId },
      include: { _count: { select: { quotes: { where: { status: { not: QuoteStatus.WITHDRAWN } } } } } },
    });
    if (!request || request.deletedAt || request.moveOutcome || !request._count.quotes) return;
    if (request.status !== RequestStatus.OPEN && request.status !== RequestStatus.EXPIRED) return;
    await this.notifications.notify(
      request.customerId,
      templates.moveOutcomeQuestion({ ...route(request), requestId, quoteCount: request._count.quotes }),
    );
  }

  async onQuoteCreated(quoteId: string) {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: { request: true, company: { select: { displayName: true } } },
    });
    if (!quote) return;
    await this.notifications.notify(
      quote.request.customerId,
      templates.newQuote({
        ...route(quote.request),
        requestId: quote.requestId,
        companyName: quote.company.displayName,
        priceTry: quote.priceTry.toString(),
      }),
    );
  }

  async onQuoteAccepted(quoteId: string) {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: { request: true, company: { select: { displayName: true, ownerId: true } } },
    });
    if (!quote) return;
    const common = { ...route(quote.request), priceTry: quote.priceTry.toString() };
    await this.notifications.notify(
      quote.request.customerId,
      templates.quoteAcceptedForCustomer({ ...common, requestId: quote.requestId, companyName: quote.company.displayName }),
    );
    await this.notifications.notify(quote.company.ownerId, templates.quoteAcceptedForCompany(common));
  }

  /**
   * Karşı tarafa yeni mesaj bildirimi. Okunmamış mesajı zaten bekleyen kişiye her mesajda yeniden
   * e-posta gitmez: yalnızca okunmamışların ilki bildirilir, okuyunca sıradaki yeni mesaj yine bildirilir.
   */
  async onMessageSent(messageId: string) {
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      include: {
        booking: {
          select: {
            id: true,
            requestId: true,
            request: { select: { customerId: true, customer: { select: { fullName: true } } } },
            company: { select: { ownerId: true, displayName: true } },
          },
        },
      },
    });
    if (!message?.booking || message.readAt) return;
    const { booking } = message;
    const earlierUnread = await this.prisma.message.count({
      where: { bookingId: booking.id, senderId: message.senderId, readAt: null, createdAt: { lt: message.createdAt } },
    });
    if (earlierUnread > 0) return;

    const fromCustomer = message.senderId === booking.request.customerId;
    await this.notifications.notify(
      fromCustomer ? booking.company.ownerId : booking.request.customerId,
      templates.newMessage({
        senderName: fromCustomer ? booking.request.customer.fullName : booking.company.displayName,
        body: message.body,
        path: fromCustomer ? `/firma-paneli/isler/${booking.id}` : `/hesabim/talepler/${booking.requestId}#mesajlar`,
      }),
    );
  }

  /** Taşınmadan bir gün önce iki tarafa hatırlatma: karşı tarafın adı ve telefonu da yazılır. */
  async onMoveDayApproaching(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        request: { include: { customer: { select: { fullName: true, phone: true } } } },
        company: { select: { displayName: true, ownerId: true, owner: { select: { phone: true } } } },
      },
    });
    if (!booking) return;
    const { request, company } = booking;
    const common = { ...route(request), moveDate: booking.scheduledAt };
    await this.notifications.notify(
      request.customerId,
      templates.moveReminderForCustomer({
        ...common,
        requestId: request.id,
        companyName: company.displayName,
        companyPhone: formatTrPhone(company.owner.phone),
      }),
    );
    await this.notifications.notify(
      company.ownerId,
      templates.moveReminderForCompany({
        ...common,
        bookingId,
        customerName: request.customer.fullName,
        customerPhone: formatTrPhone(request.customer.phone),
      }),
    );
  }

  /** İptali yapmayan tarafa haber ver. */
  async onBookingCancelled(bookingId: string, cancelledBy: 'CUSTOMER' | 'COMPANY') {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { request: true, company: { select: { ownerId: true, displayName: true } } },
    });
    if (!booking) return;
    const reason = booking.cancelReason ?? '';
    if (cancelledBy === 'COMPANY') {
      await this.notifications.notify(
        booking.request.customerId,
        templates.bookingCancelledForCustomer({
          ...route(booking.request),
          requestId: booking.requestId,
          companyName: booking.company.displayName,
          reason,
        }),
      );
    } else {
      await this.notifications.notify(
        booking.company.ownerId,
        templates.bookingCancelledForCompany({ ...route(booking.request), bookingId, reason }),
      );
    }
  }

  /**
   * Firma işi tamamladıysa ya da iş süre dolunca kendiliğinden tamamlandıysa müşteriden değerlendirme iste;
   * müşteri kendisi tamamladıysa formu zaten görüyor. Yönetici kararı ayrı bildirimle duyurulur.
   */
  async onBookingCompleted(bookingId: string, completedBy: 'CUSTOMER' | 'COMPANY' | 'SYSTEM' | 'ADMIN') {
    if (completedBy !== 'COMPANY' && completedBy !== 'SYSTEM') return;
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        request: { include: { customer: { select: { fullName: true } } } },
        company: { select: { displayName: true, ownerId: true } },
      },
    });
    if (!booking) return;
    await this.notifications.notify(
      booking.request.customerId,
      templates.reviewRequest({ companyName: booking.company.displayName, requestId: booking.requestId, by: completedBy }),
    );
    if (completedBy === 'SYSTEM') {
      await this.notifications.notify(
        booking.company.ownerId,
        templates.autoCompletedForCompany({
          ...route(booking.request),
          moveDate: booking.scheduledAt,
          bookingId,
          customerName: booking.request.customer.fullName,
        }),
      );
    }
  }

  /** Taşınma gününün ertesi günü iki tarafa: tamamlandıysa işaretle, yapılmadıysa itiraz et */
  async onCompletionCheck(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        request: { include: { customer: { select: { fullName: true } } } },
        company: { select: { displayName: true, ownerId: true } },
      },
    });
    if (!booking || booking.status !== BookingStatus.SCHEDULED || booking.disputedAt) return;
    const common = { ...route(booking.request), moveDate: booking.scheduledAt, autoCompleteOn: new Date(`${autoCompleteDay(booking.scheduledAt)}T12:00:00.000Z`) };
    await this.notifications.notify(
      booking.request.customerId,
      templates.completionCheckForCustomer({ ...common, requestId: booking.requestId, companyName: booking.company.displayName }),
    );
    await this.notifications.notify(
      booking.company.ownerId,
      templates.completionCheckForCompany({ ...common, bookingId, customerName: booking.request.customer.fullName }),
    );
  }

  /** İtirazı yapmayan tarafa haber ver */
  async onBookingDisputed(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { request: true, company: { select: { ownerId: true, displayName: true } } },
    });
    if (!booking?.disputedBy) return;
    const common = { ...route(booking.request), moveDate: booking.scheduledAt, reason: booking.disputeReason ?? '' };
    if (booking.disputedBy === BookingActor.COMPANY) {
      await this.notifications.notify(
        booking.request.customerId,
        templates.bookingDisputed({ ...common, by: booking.company.displayName, path: `/hesabim/talepler/${booking.requestId}` }),
      );
    } else {
      await this.notifications.notify(
        booking.company.ownerId,
        templates.bookingDisputed({ ...common, by: 'Müşteri', path: `/firma-paneli/isler/${bookingId}` }),
      );
    }
  }

  /** Yönetimin itiraz kararını iki tarafa duyur */
  async onDisputeResolved(bookingId: string, decision: 'complete' | 'cancel', note: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { request: true, company: { select: { ownerId: true } } },
    });
    if (!booking) return;
    const common = { ...route(booking.request), moveDate: booking.scheduledAt, decision, note };
    await this.notifications.notify(
      booking.request.customerId,
      templates.disputeResolved({ ...common, forCustomer: true, path: `/hesabim/talepler/${booking.requestId}` }),
    );
    await this.notifications.notify(
      booking.company.ownerId,
      templates.disputeResolved({ ...common, forCustomer: false, path: `/firma-paneli/isler/${bookingId}` }),
    );
  }

  async onReviewCreated(reviewId: string) {
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
      select: { rating: true, comment: true, company: { select: { ownerId: true } } },
    });
    if (!review) return;
    await this.notifications.notify(review.company.ownerId, templates.newReview(review));
  }

  /** Müşteri yorumunu düzenledi: firma yeni hâlini görsün, gerekirse yanıtını güncellesin */
  async onReviewUpdated(reviewId: string, previousRating: number) {
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
      select: { rating: true, comment: true, companyReply: true, company: { select: { ownerId: true } } },
    });
    if (!review) return;
    await this.notifications.notify(
      review.company.ownerId,
      templates.reviewUpdated({ ...review, previousRating, hasReply: review.companyReply !== null }),
    );
  }

  async onVerificationChanged(companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) return;
    if (company.verificationStatus === VerificationStatus.VERIFIED) {
      await this.notifications.notify(company.ownerId, templates.companyVerified({ companyName: company.displayName }));
    } else if (company.verificationStatus === VerificationStatus.REJECTED) {
      await this.notifications.notify(
        company.ownerId,
        templates.companyRejected({ companyName: company.displayName, reason: company.verificationNote }),
      );
    }
  }

  async onNameChangeReviewed(changeId: string) {
    const change = await this.prisma.companyNameChange.findUnique({
      where: { id: changeId },
      select: { newName: true, status: true, reviewNote: true, company: { select: { ownerId: true } } },
    });
    if (!change) return;
    if (change.status === VerificationStatus.VERIFIED) {
      await this.notifications.notify(change.company.ownerId, templates.companyNameApproved({ newName: change.newName }));
    } else if (change.status === VerificationStatus.REJECTED) {
      await this.notifications.notify(
        change.company.ownerId,
        templates.companyNameRejected({ newName: change.newName, reason: change.reviewNote }),
      );
    }
  }

  async onTransferReviewed(transferId: string) {
    const transfer = await this.prisma.bankTransfer.findUnique({
      where: { id: transferId },
      select: {
        status: true,
        amountTry: true,
        approvedAmountTry: true,
        credits: true,
        bonusCredits: true,
        rejectReason: true,
        transaction: { select: { balanceAfter: true } },
        company: { select: { ownerId: true } },
      },
    });
    if (!transfer) return;
    if (transfer.status === BankTransferStatus.APPROVED && transfer.credits && transfer.transaction) {
      await this.notifications.notify(
        transfer.company.ownerId,
        templates.transferApproved({
          amountTry: (transfer.approvedAmountTry ?? transfer.amountTry).toString(),
          credits: transfer.credits,
          bonus: transfer.bonusCredits ?? 0,
          // Bonus, yüklemeden hemen sonra ayrı satırla eklenir
          balance: transfer.transaction.balanceAfter + (transfer.bonusCredits ?? 0),
        }),
      );
    } else if (transfer.status === BankTransferStatus.REJECTED) {
      await this.notifications.notify(
        transfer.company.ownerId,
        templates.transferRejected({ amountTry: transfer.amountTry.toString(), reason: transfer.rejectReason }),
      );
    }
  }

  async onCardPaid(paymentId: string) {
    const payment = await this.prisma.cardPayment.findUnique({
      where: { id: paymentId },
      select: { amountTry: true, credits: true, bonusCredits: true, transaction: { select: { balanceAfter: true } }, company: { select: { ownerId: true } } },
    });
    if (!payment?.transaction) return;
    await this.notifications.notify(
      payment.company.ownerId,
      templates.cardPaid({
        amountTry: payment.amountTry.toString(),
        credits: payment.credits,
        bonus: payment.bonusCredits,
        balance: payment.transaction.balanceAfter + payment.bonusCredits,
      }),
    );
  }
}
