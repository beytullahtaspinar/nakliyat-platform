"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CodeInput, useSecondsUntil } from "@/components/forms/code-input";
import { Field, FormError, Input } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { contactStep, type ContactFormState } from "@/lib/actions/contact";
import type { ContactVerification } from "@/lib/api";
import { formatPhone } from "@/lib/format";

type Props = {
  status: ContactVerification;
  /** Değişiklikten sonra yenilenecek sayfa */
  path: string;
  /** Yönetici görünümünde değişiklik kapalı (API de reddeder) */
  impersonating: boolean;
  supportEmail: string;
  /** Doğrulanmamış e-posta için doğrulama sayfası */
  verifyHref: string;
};

/**
 * E-posta ve cep telefonu: görüntüleme ve değiştirme. Değişiklikte kod yeni adrese/numaraya gider;
 * kod onaylanana kadar eski bilgi geçerli kalır (giriş, bildirimler, teklif yetkisi).
 * Telefon değişikliği SMS sağlayıcısı bağlanınca açılır (phoneChangeAvailable).
 */
export function ContactSettings({ status, path, impersonating, supportEmail, verifyHref }: Props) {
  return (
    <div className="divide-y divide-slate-100 text-sm">
      <EmailRow status={status} path={path} impersonating={impersonating} verifyHref={verifyHref} />
      <PhoneRow status={status} path={path} impersonating={impersonating} supportEmail={supportEmail} />
    </div>
  );
}

const verifiedBadge = (ok: boolean) =>
  ok ? <Badge tone="success">Doğrulandı</Badge> : <Badge tone="warning">Doğrulanmadı</Badge>;

function Notice({ state }: { state: ContactFormState }) {
  if (state.error) return <FormError message={state.error} />;
  if (!state.notice) return null;
  return (
    <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
      {state.notice}
    </p>
  );
}

function EmailRow({ status, path, impersonating, verifyHref }: Omit<Props, "supportEmail">) {
  const pendingTo = status.emailCodeSentTo && status.emailCodeSentTo !== status.email ? status.emailCodeSentTo : null;
  const [editing, setEditing] = useState(false);
  // Yeni kod gönderilince (bekleyen adres değişince) düzenleme kapanır, kod alanı açılır
  const [shownPending, setShownPending] = useState(pendingTo);
  if (shownPending !== pendingTo) {
    setShownPending(pendingTo);
    setEditing(false);
  }
  // Onay formu satırda tutulur: kod onaylanınca bekleyen değişiklik kutusu kapanır, başarı iletisi kalır
  const confirm = useFormAction<ContactFormState>(contactStep.bind(null, path), {});
  const done = confirm.state.done ? confirm.state.notice : undefined;

  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-500">E-posta</span>
        <div className="flex min-w-0 flex-wrap items-center gap-2 font-medium text-slate-900">
          <span className="break-all">{status.email ?? "Eklenmedi"}</span>
          {status.email && verifiedBadge(status.emailVerified)}
          {!impersonating && !editing && !pendingTo && (
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(true)}>
              {status.email ? "Değiştir" : "E-posta ekle"}
            </Button>
          )}
        </div>
      </div>
      {done && !editing && !pendingTo && (
        <p role="status" className="mt-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
          {done}
        </p>
      )}
      {status.email && !status.emailVerified && !pendingTo && !editing && (
        <p className="mt-2 text-sm text-amber-900">
          Bu adres doğrulanmadı.{" "}
          <Link href={verifyHref} className="font-semibold underline">
            Şimdi doğrula
          </Link>
        </p>
      )}
      {!impersonating && editing && !pendingTo && (
        <EmailSendForm path={path} current={status.email} onCancel={() => setEditing(false)} onSent={() => setEditing(false)} />
      )}
      {!impersonating && pendingTo && (
        <PendingChange
          what={pendingTo}
          oldValue={status.email}
          path={path}
          confirmIntent="email-confirm"
          resendIntent="email-send"
          resendField={{ name: "email", value: pendingTo }}
          resendAt={status.emailResendAt}
          changeLabel="Başka adres gir"
          onChangeAddress={() => setEditing(true)}
          confirm={confirm}
          editing={editing}
          editForm={<EmailSendForm path={path} current={status.email} onCancel={() => setEditing(false)} onSent={() => setEditing(false)} />}
        />
      )}
    </div>
  );
}

function EmailSendForm({ path, current, onCancel, onSent }: { path: string; current: string | null; onCancel: () => void; onSent: () => void }) {
  const { state, pending, formProps } = useFormAction<ContactFormState>(contactStep.bind(null, path), {});
  useEffect(() => {
    if (state.notice) onSent();
  }, [state, onSent]);
  return (
    <form {...formProps} aria-label="Yeni e-posta adresi" className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <input type="hidden" name="intent" value="email-send" />
      <Field
        label="Yeni e-posta adresin"
        hint={current ? `Yeni adrese 6 haneli kod göndereceğiz. Kodu girene kadar ${current} geçerli kalır.` : "Adrese 6 haneli kod göndereceğiz."}
      >
        <Input name="email" type="email" autoComplete="email" maxLength={191} required placeholder="ornek@eposta.com" />
      </Field>
      <Notice state={state} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Gönderiliyor…" : "Kod gönder"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={pending}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}

function PhoneRow({ status, path, impersonating, supportEmail }: Omit<Props, "verifyHref">) {
  const pendingTo = status.phoneChangeAvailable ? status.phoneChangeTo : null;
  const [editing, setEditing] = useState(false);
  // Yeni kod gönderilince (bekleyen adres değişince) düzenleme kapanır, kod alanı açılır
  const [shownPending, setShownPending] = useState(pendingTo);
  if (shownPending !== pendingTo) {
    setShownPending(pendingTo);
    setEditing(false);
  }
  // Onay formu satırda tutulur: kod onaylanınca bekleyen değişiklik kutusu kapanır, başarı iletisi kalır
  const confirm = useFormAction<ContactFormState>(contactStep.bind(null, path), {});
  const done = confirm.state.done ? confirm.state.notice : undefined;

  return (
    <div className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-slate-500">Cep telefonu</span>
        <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
          <span className="whitespace-nowrap">{formatPhone(status.phone)}</span>
          {status.phoneVerified && verifiedBadge(true)}
          {!impersonating && status.phoneChangeAvailable && !editing && !pendingTo && (
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(true)}>
              Değiştir
            </Button>
          )}
        </div>
      </div>
      {done && !editing && !pendingTo && (
        <p role="status" className="mt-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-900">
          {done}
        </p>
      )}
      {!status.phoneChangeAvailable && (
        <p className="mt-2 text-xs text-slate-500">
          Numaranı değiştirmek için{" "}
          <a href={`mailto:${supportEmail}`} className="font-medium text-brand-700 underline">
            {supportEmail}
          </a>{" "}
          adresine yaz. SMS doğrulaması açıldığında numaranı buradan kendin değiştirip yeni numaranı kodla doğrulayacaksın.
        </p>
      )}
      {!impersonating && editing && !pendingTo && <PhoneSendForm path={path} current={status.phone} onDone={() => setEditing(false)} />}
      {!impersonating && pendingTo && (
        <PendingChange
          what={formatPhone(pendingTo)}
          oldValue={formatPhone(status.phone)}
          path={path}
          confirmIntent="phone-change-confirm"
          resendIntent="phone-change-send"
          resendField={{ name: "phone", value: pendingTo }}
          resendAt={status.phoneChangeResendAt}
          changeLabel="Başka numara gir"
          onChangeAddress={() => setEditing(true)}
          confirm={confirm}
          editing={editing}
          editForm={<PhoneSendForm path={path} current={status.phone} onDone={() => setEditing(false)} />}
        />
      )}
    </div>
  );
}

function PhoneSendForm({ path, current, onDone }: { path: string; current: string; onDone: () => void }) {
  const { state, pending, formProps } = useFormAction<ContactFormState>(contactStep.bind(null, path), {});
  useEffect(() => {
    if (state.notice) onDone();
  }, [state, onDone]);
  return (
    <form {...formProps} aria-label="Yeni telefon numarası" className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <input type="hidden" name="intent" value="phone-change-send" />
      <Field label="Yeni cep telefonun" hint={`Yeni numarana SMS ile kod göndereceğiz. Kodu girene kadar ${formatPhone(current)} geçerli kalır.`}>
        <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} required placeholder="05XX XXX XX XX" />
      </Field>
      <Notice state={state} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Gönderiliyor…" : "Kod gönder"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone} disabled={pending}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}

/** Kod gönderilmiş değişiklik: yeni adres, eski adresin geçerli olduğu notu, kod alanı ve yeniden gönder */
function PendingChange({
  what,
  oldValue,
  path,
  confirmIntent,
  resendIntent,
  resendField,
  resendAt,
  changeLabel,
  onChangeAddress,
  confirm,
  editing,
  editForm,
}: {
  what: string;
  oldValue: string | null;
  path: string;
  confirmIntent: "email-confirm" | "phone-change-confirm";
  resendIntent: "email-send" | "phone-change-send";
  resendField: { name: string; value: string };
  resendAt: string | null;
  changeLabel: string;
  onChangeAddress: () => void;
  confirm: ReturnType<typeof useFormAction<ContactFormState>>;
  editing: boolean;
  editForm: React.ReactNode;
}) {
  const resend = useFormAction<ContactFormState>(contactStep.bind(null, path), {});
  const wait = useSecondsUntil(resendAt);
  const formRef = useRef<HTMLFormElement>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    if (code.length === 6) formRef.current?.requestSubmit();
  }, [code]);

  if (editing) return <>{editForm}</>;
  return (
    <div className="mt-3 rounded-xl border-2 border-brand-200 bg-white p-4">
      <p className="text-sm text-brand-950">
        <strong className="break-all">{what}</strong> için 6 haneli kodu gönderdik.
        {oldValue && <> Kodu girene kadar <strong className="break-all">{oldValue}</strong> geçerli kalır.</>}
      </p>
      <form {...confirm.formProps} ref={formRef} className="mt-3 space-y-3">
        <input type="hidden" name="intent" value={confirmIntent} />
        <CodeInput value={code} onChange={setCode} disabled={confirm.pending} autoFocus={false} />
        <Notice state={confirm.state} />
        <Button type="submit" disabled={confirm.pending} className="w-full sm:w-auto">
          {confirm.pending ? "Kontrol ediliyor…" : "Doğrula ve değiştir"}
        </Button>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <form {...resend.formProps}>
          <input type="hidden" name="intent" value={resendIntent} />
          <input type="hidden" name={resendField.name} value={resendField.value} />
          <button
            type="submit"
            disabled={resend.pending || wait > 0}
            suppressHydrationWarning
            className="inline-flex min-h-10 items-center text-sm font-medium text-brand-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-600 disabled:no-underline"
          >
            {wait > 0 ? `Yeni kod (${wait} sn)` : resend.pending ? "Gönderiliyor…" : "Yeni kod gönder"}
          </button>
        </form>
        <button type="button" onClick={onChangeAddress} className="inline-flex min-h-10 items-center text-sm font-medium text-brand-700 hover:underline">
          {changeLabel}
        </button>
      </div>
      {resend.state.error && <FormError message={resend.state.error} />}
    </div>
  );
}
