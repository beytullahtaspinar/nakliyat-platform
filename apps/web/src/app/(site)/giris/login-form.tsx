"use client";

import Link from "next/link";
import { Field, FormError, Input, SubmitButton } from "@/components/forms/fields";
import { useFormAction } from "@/components/forms/use-form-action";
import type { AccountRole } from "@/components/auth/role-picker";
import { login } from "@/lib/actions/auth";

export function LoginForm({ role, next }: { role: AccountRole | null; next?: string }) {
  const registerParams = new URLSearchParams();
  if (role) registerParams.set("rol", role === "COMPANY" ? "firma" : "musteri");
  if (next) registerParams.set("next", next);
  const { state, pending, formProps } = useFormAction(login, {});
  return (
    <form {...formProps} className="space-y-4">
      {role && <input type="hidden" name="expectedRole" value={role} />}
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="Cep telefonu veya e-posta">
        <Input
          name="login"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="05XX XXX XX XX ya da ad@ornek.com"
          required
        />
      </Field>
      <Field label="Şifre">
        <Input name="password" type="password" autoComplete="current-password" required />
      </Field>
      <p className="-mt-2 text-right text-sm">
        <Link href="/sifre-sifirla" className="font-medium text-blue-700 hover:underline">
          Şifremi unuttum
        </Link>
      </p>
      <FormError message={state.error} />
      <SubmitButton pending={pending}>Giriş yap</SubmitButton>
      <p className="text-center text-sm text-zinc-600 dark:text-zinc-400">
        Hesabın yok mu?{" "}
        <Link
          href={registerParams.size ? `/kayit?${registerParams}` : "/kayit"}
          className="font-medium text-blue-700 hover:underline"
        >
          {role === "COMPANY" ? "Firma hesabı aç" : "Kayıt ol"}
        </Link>
      </p>
    </form>
  );
}
