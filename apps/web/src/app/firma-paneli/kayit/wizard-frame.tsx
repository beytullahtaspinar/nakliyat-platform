import Link from "next/link";
import type { CompanySetup, SetupStepKey } from "@/lib/api";
import { SETUP_STEP_META, setupHref } from "@/lib/company-setup";

/**
 * Kayıt sihirbazının çerçevesi: üstte ilerleme çubuğu ve adım noktaları, ortada tek adımın ekranı, altta
 * geri/ileri. Telefona göre tasarlandı; firma bilgisi yokken (ilk adım) diğer adımlara geçilemez.
 */
export function WizardFrame({
  setup,
  step,
  description,
  children,
  footer,
}: {
  setup: CompanySetup;
  step: SetupStepKey;
  description: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const index = setup.steps.findIndex((s) => s.key === step);
  const percent = Math.round((setup.doneCount / setup.total) * 100);
  const linked = setup.status !== "NO_PROFILE";
  const meta = SETUP_STEP_META[step];

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-semibold text-brand-700">Firma kaydı</p>
          <p className="text-sm font-semibold text-slate-900" id="kayit-ilerleme">
            {setup.doneCount}/{setup.total} tamamlandı
          </p>
        </div>
        <div
          role="progressbar"
          aria-labelledby="kayit-ilerleme"
          aria-valuemin={0}
          aria-valuemax={setup.total}
          aria-valuenow={setup.doneCount}
          className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"
        >
          <div className="h-full rounded-full bg-accent-500 transition-[width]" style={{ width: `${percent}%` }} />
        </div>

        <ol aria-label="Kayıt adımları" className="mt-4 grid grid-cols-6 gap-1">
          {setup.steps.map((s, i) => {
            const current = s.key === step;
            const dot = `mx-auto flex size-8 items-center justify-center rounded-full text-sm font-bold ${
              current
                ? "bg-brand-700 text-white ring-4 ring-brand-100"
                : s.done
                  ? "bg-green-700 text-white"
                  : "border border-slate-300 bg-white text-slate-600"
            }`;
            const body = (
              <>
                <span aria-hidden className={dot}>
                  {s.done && !current ? "✓" : i + 1}
                </span>
                <span
                  className={`mt-1 block truncate text-center text-[11px] leading-tight sm:text-xs ${
                    current ? "font-semibold text-slate-900" : "text-slate-600"
                  }`}
                >
                  {SETUP_STEP_META[s.key].short}
                  <span className="sr-only">{s.done ? " (tamam)" : s.optional ? " (isteğe bağlı)" : ""}</span>
                </span>
              </>
            );
            return (
              <li key={s.key} aria-current={current ? "step" : undefined} className="min-w-0">
                {linked && !current ? (
                  <Link href={setupHref(s.key)} className="block min-h-12 rounded-lg py-1 hover:bg-slate-50">
                    {body}
                  </Link>
                ) : (
                  <div className="block min-h-12 py-1">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <section aria-labelledby="adim-baslik" className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <p className="text-sm font-medium text-slate-500">
          Adım {index + 1}/{setup.total}
          {setup.steps[index]?.optional && " · isteğe bağlı"}
        </p>
        <h1 id="adim-baslik" className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
          {meta.title}
        </h1>
        <div className="mt-1.5 text-[0.95rem] text-slate-600">{description}</div>
        <div className="mt-5">{children}</div>
      </section>

      {footer && <div className="mt-4 flex flex-wrap items-center justify-between gap-3">{footer}</div>}
    </div>
  );
}
