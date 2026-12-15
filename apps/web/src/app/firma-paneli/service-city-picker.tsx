"use client";

import { useState } from "react";

type City = { code: string; name: string };

/**
 * Hizmet verilen iller (serviceCityCodes onay kutuları). Merkez il her zaman dahildir ve kaldırılamaz.
 * Firma profili formu ve kayıt sihirbazının bölge adımı ortak kullanır.
 */
export function ServiceCityPicker({
  cities,
  cityCode,
  initial,
  legend = "Hizmet verdiğin iller",
}: {
  cities: City[];
  cityCode: string;
  initial: string[];
  legend?: string;
}) {
  const [service, setService] = useState<Set<string>>(new Set(initial));
  const toggle = (code: string) =>
    setService((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  const allSelected = service.size === cities.length;
  const count = new Set([...service, ...(cityCode ? [cityCode] : [])]).size;

  return (
    <fieldset>
      <legend className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{legend}</legend>
      <p className="mt-1 text-xs text-zinc-500">
        Bu illerden çıkan veya bu illere giden talepleri görürsün. Merkez il her zaman dahildir.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={() => setService(allSelected ? new Set() : new Set(cities.map((c) => c.code)))}
          className="min-h-10 text-sm font-medium text-brand-700 hover:underline"
        >
          {allSelected ? "Seçimi temizle" : "Tüm Türkiye"}
        </button>
        <span className="text-sm text-zinc-600" aria-live="polite">
          {count} il seçili
        </span>
      </div>
      <div className="mt-2 grid max-h-60 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto rounded-lg border border-zinc-200 p-3 text-sm sm:grid-cols-3 dark:border-zinc-800">
        {cities.map((c) => {
          const isCenter = c.code === cityCode;
          return (
            <label key={c.code} className="flex min-h-8 min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
              <input
                type="checkbox"
                name="serviceCityCodes"
                value={c.code}
                checked={isCenter || service.has(c.code)}
                disabled={isCenter}
                onChange={() => toggle(c.code)}
                className="h-4 w-4 accent-brand-700"
              />
              {c.name}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
