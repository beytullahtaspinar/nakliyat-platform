"use client";

import { useState, useTransition } from "react";
import { FormError } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { changeUserRole } from "@/lib/actions/admin";
import type { RoleChangeCheck } from "@/lib/api";

/**
 * Yanlış türde açılmış hesabı düzeltme (ör. "Taşınacağım" diye kaydolan firma). Kullanıcı bunu müşteri hesabında
 * kendisi de yapabilir (/hesabim/firma-hesabina-gec); burada destek isteyenler için.
 */
export function RoleChangeCard({ userId, to, check }: { userId: string; to: "CUSTOMER" | "COMPANY"; check: RoleChangeCheck }) {
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<{ error?: string; notice?: string }>({});
  const [pending, startTransition] = useTransition();
  const target = to === "COMPANY" ? "firma hesabına" : "müşteri hesabına";

  return (
    <Card className="p-5">
      <h2 className="font-semibold">Hesap türü</h2>
      <p className="mt-1 text-sm text-zinc-600">
        {to === "COMPANY"
          ? "Yanlışlıkla taşınma (müşteri) hesabı açan firmayı, aynı telefon, e-posta ve şifreyle firma hesabına çevirir. Yayınlanmamış talepleri iptal edilir; firma kayıt adımları baştan açılır."
          : "Yanlışlıkla firma hesabı açan müşteriyi, aynı bilgilerle müşteri hesabına çevirir. Yalnızca firma bilgisi girilmemiş hesapta yapılabilir."}{" "}
        Kullanıcının açık oturumları kapanır.
      </p>
      {state.notice ? (
        <p role="status" className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
          {state.notice}
        </p>
      ) : !check.allowed ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-900">
          {check.blockers.map((b) => (
            <li key={b.code}>{b.message}</li>
          ))}
        </ul>
      ) : !confirming ? (
        <Button type="button" size="sm" variant="secondary" className="mt-3" onClick={() => setConfirming(true)}>
          {to === "COMPANY" ? "Firma hesabına çevir" : "Müşteri hesabına çevir"}
        </Button>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="text-sm font-medium text-zinc-900">
            Hesap {target} çevrilecek
            {to === "COMPANY" && check.draftRequests > 0 ? ` ve yayınlanmamış ${check.draftRequests} talebi iptal edilecek` : ""}.
            Onaylıyor musun?
          </p>
          <FormError message={state.error} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={pending}
              onClick={() => startTransition(async () => setState(await changeUserRole(userId, to)))}
            >
              {pending ? "Çevriliyor…" : "Evet, çevir"}
            </Button>
            <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => setConfirming(false)}>
              Vazgeç
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
