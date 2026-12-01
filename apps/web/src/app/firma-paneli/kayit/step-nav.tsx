import Link from "next/link";
import type { CompanySetup, SetupStepKey } from "@/lib/api";
import { SETUP_STEP_META, nextStep, previousStep, setupHref } from "@/lib/company-setup";

/** Sihirbazın altı: önceki adım ve sonraki adım (tamamlanmamış adım da sonraya bırakılabilir) */
export function StepNav({ setup, step }: { setup: CompanySetup; step: SetupStepKey }) {
  const prev = previousStep(setup, step);
  const next = nextStep(setup, step);
  const done = setup.steps.find((s) => s.key === step)?.done;
  return (
    <>
      {prev ? (
        <Link href={setupHref(prev)} className="inline-flex min-h-12 items-center px-1 text-sm font-semibold text-slate-700 hover:underline">
          ← Geri: {SETUP_STEP_META[prev].short}
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link
          href={setupHref(next)}
          className="inline-flex min-h-12 items-center px-1 text-sm font-semibold text-brand-700 hover:underline"
        >
          {done ? `Sonraki: ${SETUP_STEP_META[next].short} →` : "Bu adımı sonra yap →"}
        </Link>
      )}
    </>
  );
}
