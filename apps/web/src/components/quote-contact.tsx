import { CallLink } from "@/components/call-link";
import { PhoneIcon } from "@/components/ui/icons";
import { formatPhone } from "@/lib/format";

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
  className = "",
}: {
  /** "Ara" basışları bu teklife yazılır (istatistik) */
  quoteId: string;
  label: string;
  name: string;
  phone: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-950 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <span className="block text-xs font-semibold tracking-wide text-green-800 uppercase">{label}</span>
          <span className="font-semibold">{name}</span>
          {" · "}
          <CallLink quoteId={quoteId} phone={phone} className="font-semibold whitespace-nowrap underline">
            {formatPhone(phone)}
          </CallLink>
        </p>
        <CallLink
          quoteId={quoteId}
          phone={phone}
          aria-label={`${name} adlı kişiyi ara`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-2 font-semibold text-white hover:bg-green-800"
        >
          <PhoneIcon className="h-4 w-4" />
          Ara
        </CallLink>
      </div>
      {hint && <p className="mt-2 text-green-900">{hint}</p>}
    </div>
  );
}
