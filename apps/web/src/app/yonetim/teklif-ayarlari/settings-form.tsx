"use client";

import { FormError } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { updateQuoteSettings } from "@/lib/actions/admin";

export type QuoteSettings = { maxQuotesPerRequest: number };

const cardClass = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
const input =
  "mt-1 block w-full max-w-40 rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20";

export function QuoteSettingsForm({ settings, defaults }: { settings: QuoteSettings; defaults: QuoteSettings }) {
  const { state, pending, invalid, formProps } = useFormAction(updateQuoteSettings, {});
  return (
    <form {...formProps} className="max-w-3xl space-y-5">
      <div className={cardClass}>
        <label className="block">
          <span className="text-base font-semibold text-slate-900">Talep başına en fazla teklif</span>
          <input
            name="maxQuotesPerRequest"
            type="number"
            inputMode="numeric"
            min={1}
            max={50}
            step={1}
            required
            defaultValue={settings.maxQuotesPerRequest}
            className={input}
          />
          <span className="mt-1 block text-sm text-slate-600">
            Bir talebe en fazla bu kadar firma teklif verebilir (1–50). Varsayılan: {defaults.maxQuotesPerRequest}.
          </span>
        </label>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Sınır dolunca firma panelinde talep “Teklif sınırı doldu” olarak görünür ve yeni teklif alınmaz.</li>
          <li>Geri çekilen teklif sayılmaz: bir firma teklifini geri çekerse yeri başka firmaya açılır.</li>
          <li>Teklif vermiş firmalar sınır dolsa da tekliflerini güncelleyebilir.</li>
          <li>Sınırı düşürmek verilmiş teklifleri silmez; yalnızca yeni teklifleri durdurur.</li>
        </ul>
      </div>

      <div className="space-y-3">
        <FormError message={state.error ?? invalid} />
        {state.notice && (
          <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
            {state.notice}
          </p>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Kaydediliyor…" : "Kaydet"}
        </Button>
      </div>
    </form>
  );
}
