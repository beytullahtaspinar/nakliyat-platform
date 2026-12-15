import Link from "next/link";
import { ArrowRightIcon, CheckIcon, HomeIcon, TruckIcon } from "@/components/ui/icons";

export type AccountRole = "CUSTOMER" | "COMPANY";

/**
 * Giriş ve kayıtta "taşınacak kişi" ile "nakliyat firması" karışmasın diye ortak hesap türü metinleri.
 * Müşteri lacivert, firma turuncu: iki hesap ekranı renginden de ayırt edilir.
 */
export const ROLE_COPY = {
  CUSTOMER: {
    title: "Taşınacağım",
    short: "Teklif almak için",
    long: "Eşyanı taşıtacaksın. Ücretsiz talep oluştur, firmalardan gelen teklifleri karşılaştır.",
    login: "Taşınma hesabına giriş",
    loginText: "Taleplerini ve gelen teklifleri görmek için giriş yap.",
    register: "Taşınma hesabı aç",
    registerText: "Ücretsiz hesap aç, taşınma talebini oluştur, doğrulanmış firmalardan teklifleri karşılaştır.",
  },
  COMPANY: {
    title: "Nakliyat firmasıyım",
    short: "Teklif vermek için",
    long: "Nakliyat firmasısın. Bölgendeki taşınma taleplerini gör, teklif ver, işlerini yönet.",
    login: "Firma paneline giriş",
    loginText: "Bölgendeki talepleri görmek, teklif vermek ve işlerini yönetmek için giriş yap.",
    register: "Firma hesabı aç",
    registerText:
      "Firma hesabını aç, ardından K3 veya L1 yetki belgeni ve firma bilgilerini gir. Doğrulamadan sonra bölgendeki taleplere teklif verebilirsin.",
  },
} as const;

const ICONS = { CUSTOMER: HomeIcon, COMPANY: TruckIcon };

const ACTIVE = {
  CUSTOMER: {
    card: "border-brand-700 bg-brand-50",
    icon: "bg-brand-700 text-white",
    check: "bg-brand-700 text-white",
  },
  COMPANY: {
    card: "border-accent-500 bg-accent-50",
    icon: "bg-accent-500 text-brand-950",
    check: "bg-accent-500 text-brand-950",
  },
};

/** Seçili hesap türünü değiştirmek için yan yana iki kart (giriş, kayıt formu, Google/Apple kaydı) */
export function RolePicker({ active, hrefs }: { active: AccountRole | null; hrefs: Record<AccountRole, string> }) {
  return (
    <nav aria-label="Hesap türü" className="grid grid-cols-2 gap-3">
      {(["CUSTOMER", "COMPANY"] as const).map((role) => {
        const Icon = ICONS[role];
        const on = role === active;
        return (
          <Link
            key={role}
            href={hrefs[role]}
            replace
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={`relative flex flex-col items-start gap-2 rounded-xl border-2 p-3 text-left transition-colors ${
              on ? ACTIVE[role].card : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50"
            }`}
          >
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full ${on ? ACTIVE[role].icon : "bg-zinc-100 text-zinc-600"}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-semibold leading-tight text-zinc-900">{ROLE_COPY[role].title}</span>
              <span className="mt-0.5 block text-xs text-zinc-600">{ROLE_COPY[role].short}</span>
            </span>
            {on && (
              <span
                className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full ${ACTIVE[role].check}`}
              >
                <CheckIcon className="h-3.5 w-3.5" />
                <span className="sr-only"> (seçili)</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

/** Seçilen hesap türünün renkli başlık şeridi: formun kimin için olduğu ilk bakışta görünsün */
export function RoleBanner({ role, title, text }: { role: AccountRole; title: string; text: string }) {
  const Icon = ICONS[role];
  return (
    <div
      className={`flex gap-3 rounded-xl border-l-4 px-4 py-3 ${
        role === "COMPANY" ? "border-accent-500 bg-accent-50" : "border-brand-700 bg-brand-50"
      }`}
    >
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${role === "COMPANY" ? "text-accent-700" : "text-brand-700"}`} />
      <div>
        <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
        <p className="mt-0.5 text-sm text-zinc-700">{text}</p>
      </div>
    </div>
  );
}

/** Kayıtta hesap türü seçilmeden form gösterilmez: iki büyük seçim kartı */
export function RoleChoice({ hrefs }: { hrefs: Record<AccountRole, string> }) {
  return (
    <ul className="space-y-3">
      {(["CUSTOMER", "COMPANY"] as const).map((role) => {
        const Icon = ICONS[role];
        const company = role === "COMPANY";
        return (
          <li key={role}>
            <Link
              href={hrefs[role]}
              className={`group flex items-center gap-4 rounded-2xl border-2 bg-white p-4 shadow-sm transition-colors ${
                company
                  ? "border-accent-300 hover:border-accent-500 hover:bg-accent-50"
                  : "border-brand-200 hover:border-brand-700 hover:bg-brand-50"
              }`}
            >
              <span
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                  company ? "bg-accent-500 text-brand-950" : "bg-brand-700 text-white"
                }`}
              >
                <Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold text-zinc-900">{ROLE_COPY[role].title}</span>
                <span className="mt-0.5 block text-sm text-zinc-600">{ROLE_COPY[role].long}</span>
              </span>
              <ArrowRightIcon className="h-5 w-5 shrink-0 text-zinc-400 group-hover:text-zinc-700" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Adresten hesap türü: ?rol=firma / ?rol=musteri; yoksa gidilecek panelden (firma paneli → firma,
 * hesabım → müşteri). Belli değilse null: kişi kendisi seçer.
 */
export function roleFromParams(rol: unknown, next?: string): AccountRole | null {
  if (rol === "firma") return "COMPANY";
  if (rol === "musteri") return "CUSTOMER";
  if (next === "/firma-paneli" || next?.startsWith("/firma-paneli/")) return "COMPANY";
  if (next === "/hesabim" || next?.startsWith("/hesabim/")) return "CUSTOMER";
  return null;
}

/** Hesap türünü değiştiren bağlantı; `next` korunur */
export function roleHref(path: string, role: AccountRole, next?: string) {
  const q = new URLSearchParams();
  q.set("rol", role === "COMPANY" ? "firma" : "musteri");
  if (next) q.set("next", next);
  return `${path}?${q}`;
}
