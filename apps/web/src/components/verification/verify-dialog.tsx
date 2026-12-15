"use client";

import { useId, type ReactNode, type RefObject } from "react";
import { CloseIcon } from "@/components/ui/icons";
import type { ContactVerification } from "@/lib/api";
import { VerificationSteps } from "./verification-steps";

/**
 * Sayfadan ayrılmadan hesap doğrulama: kodu gönder ve gir aynı pencerede. Tamamlanınca pencere kapanır
 * ve onComplete çağrılır (ör. teklif formu kendiliğinden gönderilir).
 */
export function VerifyDialog({
  dialogRef,
  status,
  next,
  title = "Hesabını doğrula",
  intro,
  onComplete,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  status: ContactVerification;
  next: string;
  title?: string;
  intro: ReactNode;
  onComplete?: () => void;
}) {
  const titleId = useId();
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-0 text-left shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-xl font-bold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Kapat"
            className="-m-1 rounded-lg p-1 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
          >
            <CloseIcon className="h-6 w-6" />
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-700">{intro}</p>
        <VerificationSteps
          status={status}
          next={next}
          className="mt-4"
          onComplete={() => {
            dialogRef.current?.close();
            onComplete?.();
          }}
        />
      </div>
    </dialog>
  );
}
