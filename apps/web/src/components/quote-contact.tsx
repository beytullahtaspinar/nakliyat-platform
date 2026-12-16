import { CallLink } from "@/components/call-link";
import { PhoneIcon, ShieldCheckIcon } from "@/components/ui/icons";
import { formatPhone } from "@/lib/format";

/** Tamamı büyük harfle yazılmış adı ("HALİL ÖZTÜRK") Türkçe kurallarıyla "Halil Öztürk" yapar; karışık yazılmışa dokunmaz */
export function displayName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (trimmed !== trimmed.toLocaleUpperCase("tr-TR")) return trimmed;
  return trimmed
    .toLocaleLowerCase("tr-TR")
    .split(" ")
    .map((w) => w.charAt(0).toLocaleUpperCase("tr-TR") + w.slice(1))
    .join(" ");
}

/** Ad ve soyadın baş harfleri (avatar) */
function initials(name: string): string {
  const words = name.split(" ").filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((w) => w.charAt(0).toLocaleUpperCase("tr-TR")).join("") || "?";
}

/**
 * Teklifle açılan iletişim: firma teklif verince firma ile müşteri birbirinin adını ve telefonunu görür
 * (kullanıcı kararı 2026-12-16). Açık adres yine yalnızca kabulden sonra açılır.
 */
export function QuoteContact({
  quoteId,
  label,
  name,
  phone,
  hint,
  id,
  className = "",
}: {
  /** "Ara" basışları bu teklife yazılır (istatistik) */
  quoteId: string;
  label: string;
  name: string;
  phone: string;
  hint?: string;
  id?: string;
  className?: string;
}) {
  const shown = displayName(name);
  return (
    <section
      id={id}
      aria-label={`${label} iletişim bilgileri`}
      className={`overflow-hidden rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 via-white to-white shadow-sm ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <span
            aria-hidden
            className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-700 text-base font-bold tracking-wide text-white ring-4 ring-white"
          >
            {initials(shown)}
            <span className="absolute -right-0.5 -bottom-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-accent-500 text-brand-950 ring-2 ring-white">
              <PhoneIcon className="h-3 w-3" />
            </span>
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wider text-brand-600 uppercase">{label}</p>
            <p className="truncate text-base leading-snug font-semibold text-slate-900">{shown}</p>
            <CallLink
              quoteId={quoteId}
              phone={phone}
              className="text-sm font-medium whitespace-nowrap text-slate-600 tabular-nums underline-offset-2 hover:text-brand-700 hover:underline"
            >
              {formatPhone(phone)}
            </CallLink>
          </div>
        </div>
        <CallLink
          quoteId={quoteId}
          phone={phone}
          aria-label={`${shown} adlı kişiyi ara`}
          className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 sm:w-auto"
        >
          <PhoneIcon className="h-4 w-4" />
          Ara
        </CallLink>
      </div>
      {hint && (
        <p className="flex items-start gap-2 border-t border-brand-100 bg-white/70 px-4 py-2.5 text-sm text-slate-600">
          <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <span>{hint}</span>
        </p>
      )}
    </section>
  );
}
