"use client";

import { FormError } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { updateAppVersions } from "@/lib/actions/admin";
import type { MobileApp } from "@/lib/mobile-apps";

type PlatformVersion = { enabled: boolean; latestVersion: string | null; minVersion: string | null };
export type AppVersionEntry = { notes: string; ios: PlatformVersion; android: PlatformVersion };

const cardClass = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
const input =
  "mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-base focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20";
const VERSION_PATTERN = "\\d{1,3}(\\.\\d{1,3}){0,2}";

export function AppVersionForm({ app, entry }: { app: MobileApp; entry: AppVersionEntry }) {
  const { state, pending, invalid, formProps } = useFormAction(updateAppVersions.bind(null, app.kind), {});
  const platforms = [
    { key: "android", label: "Android (Google Play)", storeUrl: app.playUrl, value: entry.android },
    { key: "ios", label: "iOS (App Store)", storeUrl: app.appStoreUrl, value: entry.ios },
  ] as const;

  return (
    <form {...formProps} className={cardClass} aria-labelledby={`surum-${app.kind}`}>
      <h2 id={`surum-${app.kind}`} className="text-lg font-semibold text-slate-900">
        {app.name} <span className="text-sm font-normal text-slate-500">· {app.audience}</span>
      </h2>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {platforms.map((p) => (
          <fieldset key={p.key} className="rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">{p.label}</legend>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                name={`${p.key}.enabled`}
                defaultChecked={p.value.enabled}
                className="mt-1 h-5 w-5 accent-brand-700"
              />
              <span className="text-sm text-slate-800">
                <span className="font-medium">Yeni sürüm mağazada</span>
                <span className="block text-slate-600">Açıkken eski sürümü kullananlara uyarı gösterilir.</span>
              </span>
            </label>
            <label className="mt-3 block">
              <span className="text-sm font-medium text-slate-800">Mağazadaki son sürüm</span>
              <input
                name={`${p.key}.latestVersion`}
                defaultValue={p.value.latestVersion ?? ""}
                placeholder="1.2.0"
                inputMode="decimal"
                pattern={VERSION_PATTERN}
                className={input}
              />
            </label>
            <label className="mt-3 block">
              <span className="text-sm font-medium text-slate-800">Zorunlu en düşük sürüm (isteğe bağlı)</span>
              <input
                name={`${p.key}.minVersion`}
                defaultValue={p.value.minVersion ?? ""}
                placeholder="Boş: zorunlu güncelleme yok"
                inputMode="decimal"
                pattern={VERSION_PATTERN}
                className={input}
              />
            </label>
            <a href={p.storeUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm text-brand-700 underline">
              Mağaza sayfasını aç
            </a>
          </fieldset>
        ))}
      </div>

      <label className="mt-4 block">
        <span className="text-sm font-medium text-slate-800">Yenilikler (uyarıda görünür, isteğe bağlı)</span>
        <textarea name="notes" rows={3} maxLength={300} defaultValue={entry.notes} className={input} />
        <span className="mt-1 block text-sm text-slate-600">En fazla 300 karakter. Kısa tut: “Teklif artık tek ekranda.” gibi.</span>
      </label>

      <div className="mt-4 space-y-3">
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
