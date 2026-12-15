import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import {
  apiFetch,
  type CompanyDocumentSummary,
  type CompanyProfile,
  type CompanySetup,
  type CompanyShowcase,
  type CompanyVehicleSummary,
} from "@/lib/api";
import { cityOptions, getCompanyContext } from "@/lib/company";
import { DOCUMENT_TYPES, REQUIREMENT_STATES } from "@/lib/company-documents";
import { SETUP_STEP_META, isSetupStep, nextStep, safePanelPath, setupHref } from "@/lib/company-setup";
import { formatDate, formatPhone } from "@/lib/format";
import { oneParam } from "@/lib/params";
import { MAX_VEHICLES, VEHICLE_STATES, formatPlate } from "@/lib/vehicles";
import { VehicleForm } from "../../araclar/vehicle-form";
import { DocumentUpload } from "../../belgeler/document-upload";
import { ShowcaseForm } from "../../tanitim/showcase-form";
import { StepNav } from "../step-nav";
import { RegionStepForm, SubmitReviewForm } from "../step-forms";
import { WizardFrame } from "../wizard-frame";

export async function generateMetadata({ params }: PageProps<"/firma-paneli/kayit/[adim]">): Promise<Metadata> {
  const { adim } = await params;
  return { title: isSetupStep(adim) ? `Firma kaydı: ${SETUP_STEP_META[adim].short}` : "Firma kaydı" };
}

/** Kayıt sihirbazının tek adımı (firma bilgisi yokken panel düzeni 1. adımı kendisi gösterir) */
export default async function CompanySetupStepPage({ params, searchParams }: PageProps<"/firma-paneli/kayit/[adim]">) {
  const { adim } = await params;
  const returnTo = safePanelPath(oneParam((await searchParams).donus));
  if (!isSetupStep(adim)) notFound();
  const { profile, token } = await getCompanyContext();
  if (!profile) return null;
  const setup = await apiFetch<CompanySetup>("/company/setup", { token });
  const frame = { setup, step: adim, footer: <StepNav setup={setup} step={adim} /> };
  const next = nextStep(setup, adim);

  switch (adim) {
    case "firma":
      return (
        <WizardFrame {...frame} description="Firman kaydedildi. Bilgilerini kontrol et, sonra devam et.">
          <NameSummary profile={profile} />
          <ButtonLink href={setupHref("bolge")} variant="accent" size="lg" className="mt-5 w-full sm:w-auto">
            Devam et
          </ButtonLink>
        </WizardFrame>
      );
    case "bolge":
      return (
        <WizardFrame
          {...frame}
          description={
            <>
              <strong className="font-semibold text-slate-900">Talepler sana hizmet illerine göre gelir.</strong> Seçtiğin
              illerden çıkan ve bu illere giden taşıma taleplerini Gelen talepler sayfasında görür, teklif verirsin. Ne
              kadar çok il seçersen o kadar çok talep görürsün; sonra değiştirebilirsin.
            </>
          }
        >
          <RegionStepForm
            cities={cityOptions}
            cityCode={profile.cityCode}
            serviceCityCodes={profile.serviceCityCodes}
            returnTo={returnTo}
          />
        </WizardFrame>
      );
    case "tanitim": {
      const showcase = await apiFetch<CompanyShowcase>("/company/showcase", { token });
      return (
        <WizardFrame
          {...frame}
          description="Müşteriler teklifini karşılaştırırken firmanı buradan tanır. Birkaç cümle yeter; bu adımı sonra da yapabilirsin."
        >
          {profile.contactPhone && (
            <p className="mb-5 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
              Müşteri teklifini kabul edince seni{" "}
              <strong className="whitespace-nowrap font-semibold text-slate-900">{formatPhone(profile.contactPhone)}</strong> numarasından
              arar. Bu numara herkese açık sayfada görünmez.
            </p>
          )}
          <ShowcaseForm showcase={showcase} nextHref={setupHref("belgeler")} />
          <p className="mt-4 text-sm text-slate-600">
            Logo ve fotoğrafları sonra{" "}
            <Link href="/firma-paneli/tanitim" className="font-semibold text-brand-700 hover:underline">
              Tanıtım sayfası
            </Link>{" "}
            bölümünden ekleyebilirsin.
          </p>
        </WizardFrame>
      );
    }
    case "belgeler": {
      const { documents, requirements } = await apiFetch<CompanyDocumentSummary>("/company/documents", { token });
      const required = DOCUMENT_TYPES.filter((d) => d.required);
      return (
        <WizardFrame
          {...frame}
          description="İki zorunlu belgeyi telefonundan fotoğraf ya da PDF olarak yükle. Ticaret sicil gibi isteğe bağlı belgeleri sonra Belgeler sayfasından ekleyebilirsin. Belgelerini yalnızca sen ve ekibimiz görür."
        >
          <ul className="space-y-3">
            {required.map((spec) => {
              const state = requirements.find((r) => r.type === spec.type)?.state ?? "MISSING";
              const badge = REQUIREMENT_STATES[state];
              const rejected = documents.find((d) => d.type === spec.type && d.status === "REJECTED" && d.reviewNote);
              return (
                <li key={spec.type}>
                  <div role="region" aria-label={spec.label} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold text-slate-900">{spec.label}</h2>
                    <Badge tone={badge.tone} className="ml-auto">
                      {badge.label}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{spec.hint}</p>
                  {(state === "REJECTED" || state === "EXPIRED") && rejected?.reviewNote && (
                    <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
                      Ret gerekçesi: {rejected.reviewNote}
                    </p>
                  )}
                  {state !== "VERIFIED" && state !== "PENDING" && (
                    <DocumentUpload type={spec.type} dated={spec.dated} label={state === "MISSING" ? "Yükle" : "Yenisini yükle"} />
                  )}
                  </div>
                </li>
              );
            })}
          </ul>
          <StepDone done={setup.steps.find((s) => s.key === "belgeler")!.done} next={next}>
            Belgelerin yüklendi.
          </StepDone>
          <p className="mt-4 text-sm text-slate-600">
            Sigorta poliçesi gibi isteğe bağlı belgeler:{" "}
            <Link href="/firma-paneli/belgeler" className="font-semibold text-brand-700 hover:underline">
              Belgeler
            </Link>
          </p>
        </WizardFrame>
      );
    }
    case "arac": {
      const { vehicles } = await apiFetch<CompanyVehicleSummary>("/company/vehicles", { token });
      const done = setup.steps.find((s) => s.key === "arac")!.done;
      return (
        <WizardFrame
          {...frame}
          description="İsteğe bağlı: yetki belgene kayıtlı bir aracın ruhsatını ve plakası okunan önden, yandan, arkadan 3 fotoğrafını yükle. Onaylı araç müşteriye teklifinde gösterilir; bu adımı atlayabilirsin."
        >
          {vehicles.length > 0 && (
            <ul className="mb-5 space-y-2">
              {vehicles.map((v) => (
                <li key={v.id} className="rounded-xl border border-slate-200 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-bold tracking-wider text-slate-900">{formatPlate(v.plate)}</span>
                    <Badge tone={VEHICLE_STATES[v.status].tone} className="ml-auto">
                      {VEHICLE_STATES[v.status].label}
                    </Badge>
                  </div>
                  {v.status === "REJECTED" && v.reviewNote && (
                    <p className="mt-2 text-red-900">
                      Ret gerekçesi: {v.reviewNote}.{" "}
                      <Link href="/firma-paneli/araclar" className="font-semibold underline">
                        Düzelt
                      </Link>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!done && vehicles.length < MAX_VEHICLES && <VehicleForm />}
          <StepDone done={done} next={next}>
            Aracın eklendi. Başka araç eklemek istersen{" "}
            <Link href="/firma-paneli/araclar" className="font-semibold underline">
              Araçlar
            </Link>{" "}
            sayfasını kullan.
          </StepDone>
        </WizardFrame>
      );
    }
    case "onay":
      return <ReviewStep setup={setup} />;
  }
}

function NameSummary({ profile }: { profile: CompanyProfile }) {
  const rows = [
    ["Firma adın", profile.nameChange?.pending?.newName ?? profile.displayName],
    ["Ticari unvan", profile.legalName],
    ["Vergi numarası", profile.taxNumber],
    ["Merkez il", profile.cityName ?? "—"],
  ];
  return (
    <>
      <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-0.5 px-4 py-3 sm:grid-cols-3">
            <dt className="text-sm text-slate-500">{label}</dt>
            <dd className="break-words font-medium text-slate-900 sm:col-span-2">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-slate-600">
        Yanlış bir şey mi var?{" "}
        <Link href="/firma-paneli/profil" className="font-semibold text-brand-700 hover:underline">
          Firma profilinden düzelt
        </Link>
      </p>
    </>
  );
}

/** Adım tamamsa sonraki adıma geçiş */
function StepDone({ done, next, children }: { done: boolean; next: ReturnType<typeof nextStep>; children: React.ReactNode }) {
  if (!done || !next) return null;
  return (
    <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4">
      <p role="status" className="text-sm text-green-900">
        <strong>✓</strong> {children}
      </p>
      <ButtonLink href={setupHref(next)} variant="accent" size="lg" className="mt-3 w-full sm:w-auto">
        Devam et
      </ButtonLink>
    </div>
  );
}

function ReviewStep({ setup }: { setup: CompanySetup }) {
  const frame = { setup, step: "onay" as const, footer: <StepNav setup={setup} step="onay" /> };
  const missing = setup.steps.filter((s) => !s.done && !s.optional && s.key !== "onay");

  if (setup.status === "VERIFIED") {
    return (
      <WizardFrame {...frame} description="Firman onaylandı. Bölgendeki taleplere teklif verebilirsin.">
        <ButtonLink href="/firma-paneli/talepler" variant="accent" size="lg" className="w-full sm:w-auto">
          Talepleri gör
        </ButtonLink>
      </WizardFrame>
    );
  }
  if (setup.status === "IN_REVIEW") {
    const pendingSteps = setup.steps.filter((s) => !s.done && !s.optional && s.key !== "onay");
    return (
      <WizardFrame {...frame} description="Başvurun ekibimize ulaştı.">
        <div role="status" className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-brand-950">
          <p className="text-lg font-semibold">Başvurun inceleniyor</p>
          <p className="mt-1 text-sm">
            {setup.reviewRequestedAt && <>{formatDate(setup.reviewRequestedAt)} tarihinde gönderdin. </>}
            {setup.missingForApproval.length
              ? "Ekibimiz bilgilerini kontrol ediyor. Sonucu bildirim ve e-postayla haber veririz."
              : "Ekibimiz belgelerini kontrol ediyor. Sonucu bildirim ve e-postayla haber veririz."}
          </p>
        </div>
        {setup.missingForApproval.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            <p className="font-semibold">Onay için eksiklerin var: {setup.missingForApproval.join(", ")}.</p>
            <p className="mt-1">Hazır olduğunda yükle; yükledikçe ekibimiz inceler. Eksikler tamamlanmadan firman onaylanmaz.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {pendingSteps.map((s) => (
                <ButtonLink key={s.key} href={setupHref(s.key)} variant="secondary" className="min-h-11">
                  {s.key === "belgeler" ? "Belgeleri yükle" : s.key === "arac" ? "Araç ekle" : SETUP_STEP_META[s.key].title}
                </ButtonLink>
              ))}
            </div>
          </div>
        )}
        <p className="mt-4 text-sm text-slate-700">Bu sırada bölgendeki talepleri görebilirsin; onaydan sonra teklif verirsin.</p>
        <ButtonLink href="/firma-paneli/talepler" variant="secondary" size="lg" className="mt-3 w-full sm:w-auto">
          Bölgendeki talepler
        </ButtonLink>
      </WizardFrame>
    );
  }

  const rejected = setup.status === "REJECTED";
  return (
    <WizardFrame
      {...frame}
      description={
        rejected
          ? "Başvurun onaylanmadı. Gerekçeye göre düzelt ve yeniden gönder."
          : "Gönderdiğinde ekibimiz belgelerini kontrol edip firmanı onaylar."
      }
    >
      {rejected && (
        <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <strong>Ret gerekçesi:</strong> {setup.verificationNote ?? "Belirtilmedi."}
        </div>
      )}
      <ul className="space-y-2">
        {setup.steps
          .filter((s) => s.key !== "onay")
          .map((s) => (
            <li key={s.key} className="flex items-center gap-3 text-[0.95rem]">
              <span
                aria-hidden
                className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  s.done ? "bg-green-700 text-white" : "border border-slate-300 text-slate-500"
                }`}
              >
                {s.done ? "✓" : "!"}
              </span>
              <span className="min-w-0 flex-1">
                {SETUP_STEP_META[s.key].title}
                <span className="sr-only">{s.done ? ": tamam" : ": eksik"}</span>
                {s.optional && !s.done && <span className="text-sm text-slate-500"> (isteğe bağlı)</span>}
              </span>
              {!s.done && (
                <Link href={setupHref(s.key)} className="inline-flex min-h-10 items-center text-sm font-semibold text-brand-700 hover:underline">
                  Tamamla
                </Link>
              )}
            </li>
          ))}
      </ul>
      {setup.canSubmit ? (
        <div className="mt-5">
          {missing.length > 0 && (
            <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <strong>Eksiklerin olsa da gönderebilirsin.</strong> Ekibimiz başvurunu görür; {missing.map((s) => SETUP_STEP_META[s.key].short.toLocaleLowerCase("tr")).join(" ve ")}{" "}
              hazır olduğunda yüklersin. Eksikler tamamlanmadan firman onaylanmaz ve teklif veremezsin.
            </p>
          )}
          <SubmitReviewForm label={rejected ? "Düzelttim, yeniden gönder" : missing.length ? "Eksiklerle onaya gönder" : "Onaya gönder"} />
        </div>
      ) : (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Onaya göndermek için önce şunları tamamla: {missing.map((s) => SETUP_STEP_META[s.key].short).join(", ")}.
        </p>
      )}
    </WizardFrame>
  );
}
