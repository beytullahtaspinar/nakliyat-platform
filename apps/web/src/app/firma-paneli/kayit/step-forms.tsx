"use client";

import { useState } from "react";
import { Field, FormError, Input, inputClass } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { createCompanyBasics, saveCompanyRegion, submitCompanyForReview } from "@/lib/actions/company-setup";
import { ServiceCityPicker } from "../service-city-picker";

type City = { code: string; name: string };

function CitySelect({ cities, value, onChange }: { cities: City[]; value: string; onChange: (code: string) => void }) {
  return (
    <Field label="Merkez il" hint="Firmanın bulunduğu il.">
      <select name="cityCode" required value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        <option value="" disabled>
          İl seç
        </option>
        {cities.map((c) => (
          <option key={c.code} value={c.code}>
            {c.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

function Submit({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <Button type="submit" variant="accent" size="lg" disabled={pending} className="w-full sm:w-auto">
      {pending ? "Kaydediliyor…" : children}
    </Button>
  );
}

/** 1. adım: firmanın adı, resmi unvanı, vergi numarası ve merkez ili */
export function NameStepForm({ cities }: { cities: City[] }) {
  const { state, pending, invalid, formProps } = useFormAction(createCompanyBasics, {});
  const [cityCode, setCityCode] = useState("");
  return (
    <form {...formProps} aria-label="Firma adı" className="space-y-4">
      <Field label="Firma adın" hint="Müşteriler teklifinde bu adı görür. Örnek: Yılmaz Nakliyat">
        <Input name="displayName" minLength={2} maxLength={80} required autoComplete="organization" />
      </Field>
      <Field label="Ticari unvan" hint="Vergi levhanda yazan tam unvan. Sonradan yalnızca destek ekibi değiştirebilir.">
        <Input name="legalName" minLength={3} maxLength={200} required placeholder="Yılmaz Nakliyat Taşımacılık Ltd. Şti." />
      </Field>
      <Field label="Vergi numarası" hint="10 hane. Şahıs şirketiysen 11 haneli TC kimlik no.">
        <Input name="taxNumber" inputMode="numeric" pattern="\d{10,11}" required />
      </Field>
      <CitySelect cities={cities} value={cityCode} onChange={setCityCode} />
      <FormError message={state.error ?? invalid} />
      <Submit pending={pending}>Kaydet ve devam et</Submit>
    </form>
  );
}

/** 2. adım: merkez il ve hizmet verilen iller */
export function RegionStepForm({
  cities,
  cityCode: initialCity,
  serviceCityCodes,
  returnTo,
}: {
  cities: City[];
  cityCode: string;
  serviceCityCodes: string[];
  /** Panel uyarısından gelindiyse kaydedince dönülecek sayfa */
  returnTo?: string;
}) {
  const { state, pending, invalid, formProps } = useFormAction(saveCompanyRegion, {});
  const [cityCode, setCityCode] = useState(initialCity);
  return (
    <form {...formProps} aria-label="Hizmet bölgesi" className="space-y-5">
      {returnTo && <input type="hidden" name="donus" value={returnTo} />}
      <CitySelect cities={cities} value={cityCode} onChange={setCityCode} />
      <ServiceCityPicker cities={cities} cityCode={cityCode} initial={serviceCityCodes} legend="İş aldığın diğer iller" />
      <FormError message={state.error ?? invalid} />
      <Submit pending={pending}>{returnTo ? "Kaydet" : "Kaydet ve devam et"}</Submit>
    </form>
  );
}

/** Son adım: onaya gönder */
export function SubmitReviewForm({ label }: { label: string }) {
  const { state, pending, formProps } = useFormAction(submitCompanyForReview, {});
  return (
    <form {...formProps} aria-label="Onaya gönder">
      <FormError message={state.error} />
      <Button type="submit" variant="accent" size="lg" disabled={pending} className="mt-2 w-full sm:w-auto">
        {pending ? "Gönderiliyor…" : label}
      </Button>
    </form>
  );
}
