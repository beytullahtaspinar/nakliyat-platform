"use client";

import { Checkbox, FormError } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import { convertToCompany, type ConvertState } from "@/lib/actions/account";

export function ConvertForm({ draftRequests }: { draftRequests: number }) {
  const { state, pending, invalid, formProps } = useFormAction<ConvertState>(convertToCompany, {});
  return (
    <form {...formProps} className="space-y-4">
      <Checkbox
        name="onay"
        required
        label={
          draftRequests > 0
            ? `Bu hesabın firma hesabı olacağını ve yayınlanmamış ${draftRequests} talebimin iptal edileceğini anladım.`
            : "Bu hesabın nakliyat firması hesabı olacağını, taşınma talebi açamayacağımı anladım."
        }
      />
      <FormError message={state.error ?? invalid} />
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-brand-700 px-5 py-3 font-semibold text-white hover:bg-brand-800 disabled:cursor-wait disabled:opacity-70 sm:w-auto"
      >
        {pending ? "Çevriliyor…" : "Firma hesabına çevir ve devam et"}
      </button>
    </form>
  );
}
