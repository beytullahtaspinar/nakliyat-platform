"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { MoveOutcome } from "@/lib/api";
import { answerMoveOutcome } from "@/lib/actions/requests";
import { MOVE_OUTCOME_LABELS } from "@/lib/request-options";

type Props = {
  requestId: string;
  outcome: MoveOutcome | null;
  companyId: string | null;
  /** Teklif veren firmalar: "Platformdaki bir firmayla" dendiyse hangisi olduğu sorulur (isteğe bağlı) */
  companies: { id: string; name: string }[];
};

const OPTIONS: { value: MoveOutcome; hint: string }[] = [
  { value: "PLATFORM_COMPANY", hint: "Teklif veren firmalardan biriyle" },
  { value: "OTHER_COMPANY", hint: "Burada teklif vermeyen bir firmayla" },
  { value: "NOT_MOVED", hint: "Taşınmam ileri bir tarihte" },
  { value: "GAVE_UP", hint: "Taşınmayacağım" },
];

/**
 * Teklif seçmeden taşınma günü geçen müşteriye "taşındın mı, hangi firmayla?" sorusu: tek dokunuşla yanıt.
 * "Platformdaki bir firmayla" yanıtından sonra firma isteğe bağlı sorulur. Yanıt değiştirilebilir.
 */
export function MoveOutcomeCard({ requestId, outcome: savedOutcome, companyId: savedCompanyId, companies }: Props) {
  const [answer, setAnswer] = useState({ outcome: savedOutcome, companyId: savedCompanyId });
  const { outcome, companyId } = answer;
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [choosing, setChoosing] = useState<string | null>(null);

  const save = (value: MoveOutcome, company?: string) => {
    setError(undefined);
    setChoosing(company ?? value);
    startTransition(async () => {
      const result = await answerMoveOutcome(requestId, value, company);
      if (result.error) {
        setError(result.error);
        return;
      }
      setAnswer({ outcome: value, companyId: company ?? null });
      setEditing(false);
    });
  };

  const companyName = companies.find((c) => c.id === companyId)?.name;
  const askCompany = outcome === "PLATFORM_COMPANY" && !companyId && companies.length > 0;

  return (
    <section
      id="tasinma-sorusu"
      aria-labelledby="tasinma-sorusu-baslik"
      className="scroll-mt-24 rounded-2xl border border-accent-200 bg-accent-50 p-4 sm:p-5"
    >
      <h2 id="tasinma-sorusu-baslik" className="text-lg font-semibold text-slate-900">
        Taşındın mı? Hangi firmayla?
      </h2>

      {editing || outcome === null ? (
        <>
          <p className="mt-1 text-sm text-slate-700">
            Taşınma tarihin geçti ve bir teklif seçmedin. Tek dokunuşla söylersen hizmetimizi senin için iyileştiririz.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                disabled={pending}
                onClick={() => save(o.value)}
                aria-pressed={outcome === o.value}
                className={`flex min-h-14 flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition disabled:opacity-60 ${
                  outcome === o.value
                    ? "border-brand-700 bg-brand-700 text-white"
                    : "border-slate-300 bg-white text-slate-900 hover:border-brand-500 hover:bg-brand-50"
                }`}
              >
                <span className="font-semibold">{pending && choosing === o.value ? "Kaydediliyor…" : MOVE_OUTCOME_LABELS[o.value]}</span>
                <span className={`text-xs ${outcome === o.value ? "text-white/80" : "text-slate-600"}`}>{o.hint}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-800">
            Yanıtın: <strong>{MOVE_OUTCOME_LABELS[outcome]}</strong>
            {companyName && ` (${companyName})`}. Teşekkürler!
          </p>

          {askCompany && (
            <div className="mt-4">
              <p className="text-sm font-medium text-slate-800">Hangi firmayla taşındın? (isteğe bağlı)</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {companies.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => save("PLATFORM_COMPANY", c.id)}
                      className="rounded-full border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 hover:border-brand-500 hover:bg-brand-50 disabled:opacity-60"
                    >
                      {pending && choosing === c.id ? "Kaydediliyor…" : c.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {outcome === "NOT_MOVED" && (
            <p className="mt-3 text-sm text-slate-700">
              Yeni bir tarihte taşınacaksan{" "}
              <Link href="/talep-olustur" className="font-semibold text-brand-700 underline">
                yeni talep oluştur
              </Link>
              , firmalar yeniden teklif versin.
            </p>
          )}

          <button type="button" onClick={() => setEditing(true)} className="mt-3 text-sm font-medium text-brand-700 underline">
            Yanıtı değiştir
          </button>
        </>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
