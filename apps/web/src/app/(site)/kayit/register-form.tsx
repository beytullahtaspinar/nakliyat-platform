"use client";

import Link from "next/link";
import { Field, FormError, Input, SubmitButton } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import { ConsentFields } from "@/components/legal/consent-fields";
import { register } from "@/lib/actions/auth";

export function RegisterForm({ role, next, loginHref }: { role: "CUSTOMER" | "COMPANY"; next?: string; loginHref: string }) {
  const { state, pending, formProps } = useFormAction(register, {});
  const isCompany = role === "COMPANY";
  // Numara ya da e-posta zaten kayıtlıysa kişi büyük olasılıkla hesabını unutmuştur: girişe yönlendir
  const alreadyRegistered = state.error?.includes("zaten kayıtlı");
  return (
    <form {...formProps} className="space-y-4">
      <input type="hidden" name="role" value={role} />
      {next && <input type="hidden" name="next" value={next} />}
      <Field label={isCompany ? "Yetkili adı soyadı" : "Ad soyad"}>
        <Input name="fullName" autoComplete="name" minLength={3} maxLength={100} required />
      </Field>
      <Field label="Cep telefonu" hint="Giriş yaparken bu numarayı kullanacaksın.">
        <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="05XX XXX XX XX" required />
      </Field>
      <Field label="E-posta" hint="Hesabını doğrulamak için bu adrese 6 haneli bir kod göndereceğiz.">
        <Input name="email" type="email" autoComplete="email" maxLength={191} required />
      </Field>
      <Field label="Şifre" hint="En az 8 karakter.">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
      </Field>
      <ConsentFields />
      <FormError message={state.error} />
      {alreadyRegistered && (
        <p className="-mt-2 text-sm text-zinc-700">
          Bu bilgilerle açılmış bir hesabın var.{" "}
          <Link href={loginHref} className="font-medium text-blue-700 hover:underline">
            Giriş yap
          </Link>{" "}
          ya da şifreni hatırlamıyorsan{" "}
          <Link href="/sifre-sifirla" className="font-medium text-blue-700 hover:underline">
            şifreni yenile
          </Link>
          .
          {isCompany && (
            <>
              {" "}
              Daha önce yanlışlıkla “Taşınacağım” seçerek kaydolduysan aynı numarayla giriş yap; hesabını firma hesabına
              çevirebilirsin.
            </>
          )}
        </p>
      )}
      <SubmitButton pending={pending}>{isCompany ? "Firma hesabı oluştur" : "Kayıt ol"}</SubmitButton>
      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        Zaten hesabın var mı?{" "}
        <Link href={loginHref} className="font-medium text-blue-700 hover:underline">
          Giriş yap
        </Link>
        {" · "}
        <Link href="/sifre-sifirla" className="font-medium text-blue-700 hover:underline">
          Şifremi unuttum
        </Link>
      </p>
    </form>
  );
}
