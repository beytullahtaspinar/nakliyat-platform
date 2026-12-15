"use client";

import { usePathname } from "next/navigation";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { ShieldCheckIcon } from "@/components/ui/icons";
import type { ContactVerification } from "@/lib/api";
import { VerifyDialog } from "./verify-dialog";

/** Kodun nereye gideceği: e-posta doğrulandıysa sıradaki adım telefon */
export function codeTarget(status: ContactVerification): string {
  if (!status.emailVerified) {
    const to = status.emailCodeSentTo ?? status.email;
    return to ? `${to} adresine` : "e-posta adresine";
  }
  return status.phoneChannel === "whatsapp" ? "WhatsApp numarana" : "telefonuna";
}

/** "… 6 haneli bir kod göndereceğiz" ya da kod zaten gittiyse "… gönderdik" */
export function codeSentence(status: ContactVerification): string {
  const sent = status.emailVerified ? status.phoneCodeSent : Boolean(status.emailCodeSentTo);
  return sent ? `${codeTarget(status)} 6 haneli bir kod gönderdik` : `${codeTarget(status)} 6 haneli bir kod göndereceğiz`;
}

/**
 * Doğrulanmamış hesaba panelin üstünde, gözden kaçmayan turuncu kart. Eski soluk sarı bant firmalarca fark
 * edilmiyordu; artık ikon, kalın başlık ve ana düğme var ve düğme doğrulama penceresini burada açar.
 */
export function VerifyBanner({ status, company, returnTo }: { status: ContactVerification; company: boolean; returnTo: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();
  const title = company ? "Teklif vermek için önce hesabını doğrula" : "Talebinin firmalara gitmesi için hesabını doğrula";
  const why = company
    ? "Doğrulanmamış hesap taleplere teklif gönderemez; müşteriler doğrulanmış firmalarla çalışır."
    : "Doğrulayana kadar talebin firmalara iletilmez.";
  return (
    <section
      aria-labelledby="hesap-dogrula-uyari"
      data-testid="verify-banner"
      className="mt-4 flex flex-col gap-3 rounded-xl border-2 border-accent-400 bg-accent-50 p-4 shadow-sm sm:flex-row sm:items-center sm:gap-5"
    >
      <span className="hidden size-11 shrink-0 items-center justify-center rounded-full bg-accent-500 text-brand-950 sm:flex">
        <ShieldCheckIcon />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="hesap-dogrula-uyari" className="text-lg font-bold text-slate-900">
          {title}
        </h2>
        <p className="mt-1 text-sm text-slate-700">
          {why} {codeSentence(status)}, kodu bu sayfada girersin. 1 dakika sürer.
        </p>
      </div>
      <Button
        type="button"
        variant="accent"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className="min-h-12 w-full shrink-0 sm:w-auto"
      >
        Şimdi doğrula
      </Button>
      <VerifyDialog
        dialogRef={dialog}
        status={status}
        next={pathname || returnTo}
        intro={
          company
            ? "Kodu gönder, gelen 6 haneyi aşağıya yaz. Doğrulanınca hemen teklif verebilirsin."
            : "Kodu gönder, gelen 6 haneyi aşağıya yaz. Doğrulanınca talebin firmalara iletilir."
        }
      />
    </section>
  );
}
