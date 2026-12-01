import { redirect } from "next/navigation";
import { apiFetch, type CompanySetup } from "@/lib/api";
import { getCompanyContext } from "@/lib/company";
import { setupHref } from "@/lib/company-setup";

/** Kayıt sihirbazı: kalınan adımdan devam */
export default async function CompanySetupIndex() {
  const { token } = await getCompanyContext();
  const setup = await apiFetch<CompanySetup>("/company/setup", { token });
  redirect(setupHref(setup.current));
}
