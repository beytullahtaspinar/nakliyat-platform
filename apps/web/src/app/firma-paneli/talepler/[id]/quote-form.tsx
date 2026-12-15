"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Checkbox, Field, FormError, Input, SubmitButton, inputClass } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import { submitQuote } from "@/lib/actions/company";
import { codeSentence } from "@/components/verification/verify-banner";
import { VerifyDialog } from "@/components/verification/verify-dialog";
import type { CompanyRequestView, ContactVerification, OwnQuote } from "@/lib/api";
import { formatCredits, type RequestCredit } from "@/lib/credits";
import { VEHICLE_LABELS } from "@/lib/request-options";

type Props = {
  request: CompanyRequestView;
  quote: OwnQuote | null;
  /** Bu talebe teklifin kredisi ve bakiye; güncellemede kredi düşmez */
  credit: RequestCredit;
  minDate: string;
  maxDate: string;
  /** Hesap doğrulanmadıysa durum: gönderimde doğrulama penceresi açılır, bitince teklif kendiliğinden gider */
  verification?: ContactVerification | null;
};

/** Müşterinin istediği hizmet, işaret kaldırılsa da görünür kalsın */
const withWish = (label: string, wanted: boolean) =>
  wanted ? (
    <>
      {label} <span className="font-semibold text-accent-800">(müşteri istiyor)</span>
    </>
  ) : (
    label
  );

export function QuoteForm({ request, quote, credit, minDate, maxDate, verification }: Props) {
  const { state, pending, formProps } = useFormAction(submitQuote.bind(null, request.id), {});
  const charged = !quote && credit.enabled && credit.cost > 0;
  const short = charged && credit.balance < credit.cost;
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  // Pencerede doğrulama bitti: sayfa yenilenmeden önce gelen gönderim de geçsin. Ref gönderimde hemen
  // okunur (requestSubmit aynı tıklamada çağrılıyor), state düğme yazısı için.
  const verifiedRef = useRef(false);
  const [verifiedNow, setVerifiedNow] = useState(false);
  const needsVerification = Boolean(verification) && !verifiedNow;
  // Kod onaylanınca sayfa yenilenir ve verification boş gelir; pencere (ve "teklifi gönder" adımı) kapanmadan
  // sökülmesin diye son durum tutulur
  const [dialogStatus, setDialogStatus] = useState(verification);
  if (verification && verification !== dialogStatus) setDialogStatus(verification);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (verification && !verifiedRef.current) {
      // Tarayıcı alan kontrolü geçti; teklif kaybolmasın diye önce doğrulama penceresi
      event.preventDefault();
      dialog.current?.showModal();
      return;
    }
    formProps.onSubmit(event);
  };

  const verb = quote ? "Teklifi güncelle" : charged ? `Teklifi gönder (${formatCredits(credit.cost)})` : "Teklifi gönder";
  return (
    <>
      {dialogStatus && (
        <VerifyDialog
          dialogRef={dialog}
          status={dialogStatus}
          next={pathname}
          title="Teklifin gitmeden önce hesabını doğrula"
          intro="Yazdıkların kaybolmaz. Kodu gönder, gelen 6 haneyi gir; doğrulanınca teklifin kendiliğinden gönderilir."
          onComplete={() => {
            verifiedRef.current = true;
            setVerifiedNow(true);
            form.current?.requestSubmit();
          }}
        />
      )}
      <form {...formProps} ref={form} onSubmit={onSubmit} className="space-y-4">
        {needsVerification && verification && (
          <p
            data-testid="quote-verify-hint"
            className="rounded-lg border-2 border-accent-400 bg-accent-50 px-3 py-2 text-sm text-slate-900"
          >
            <strong className="font-semibold">Hesabın henüz doğrulanmadı.</strong> {codeSentence(verification)}. Formu doldurup gönder,
            kodu açılan pencerede girince teklifin gider.
          </p>
        )}
        {quote && <input type="hidden" name="quoteId" value={quote.id} />}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Toplam fiyat (TL, KDV dahil)" className="col-span-2">
            <Input
              name="priceTry"
              type="number"
              inputMode="numeric"
              min={500}
              max={1000000}
              step={50}
              defaultValue={quote ? Math.round(Number(quote.priceTry)) : undefined}
              required
            />
          </Field>
          <Field label="Araç">
            <select name="vehicleType" required defaultValue={quote?.vehicleType ?? ""} className={inputClass}>
              <option value="" disabled>
                Seçin
              </option>
              {Object.entries(VEHICLE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ekip (kişi)">
            <Input name="crewSize" type="number" min={1} max={20} defaultValue={quote?.crewSize ?? request.estimatedCrew ?? 2} required />
          </Field>
          <Field label="Geçerlilik (isteğe bağlı)" hint="Boş bırakırsan talep kapanana kadar geçerli." className="col-span-2">
            <Input
              name="validUntil"
              type="date"
              min={minDate}
              max={maxDate}
              defaultValue={quote ? quote.validUntil.slice(0, 10) : undefined}
            />
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">Fiyata dahil</p>
          <Checkbox
            name="includesPacking"
            label={withWish("Paketleme", request.needsPacking)}
            defaultChecked={quote?.includesPacking ?? request.needsPacking}
          />
          <Checkbox
            name="includesAssembly"
            label={withWish("Mobilya söküm ve kurulumu", request.needsAssembly)}
            defaultChecked={quote?.includesAssembly ?? request.needsAssembly}
          />
          <Checkbox name="includesInsurance" label="Taşıma sigortası" defaultChecked={quote?.includesInsurance ?? false} />
        </div>
        <Field label="Müşteriye notun (isteğe bağlı)">
          <textarea
            name="message"
            rows={3}
            maxLength={2000}
            defaultValue={quote?.message ?? ""}
            placeholder="Örnek: Asansörlü taşıma ve koli malzemesi fiyata dahildir."
            className={inputClass}
          />
        </Field>
        {charged && (
          <p
            className={`rounded-lg border px-3 py-2 text-sm ${short ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-200 bg-slate-50 text-slate-700"}`}
          >
            Bu teklif <strong>{formatCredits(credit.cost)}</strong>. Bakiyen: {formatCredits(credit.balance)}.
            {short && (
              <>
                {" "}
                Bakiyen yetmiyor,{" "}
                <Link href="/firma-paneli/kredi" className="font-semibold underline">
                  kredi yükle
                </Link>
                .
              </>
            )}
          </p>
        )}
        <FormError message={state.error} />
        {state.notice && (
          <p role="status" className="text-sm font-medium text-green-700">
            {state.notice}
          </p>
        )}
        <SubmitButton pending={pending} disabled={short}>
          {needsVerification ? (quote ? "Doğrula ve güncelle" : "Doğrula ve teklif ver") : verb}
        </SubmitButton>
      </form>
    </>
  );
}
