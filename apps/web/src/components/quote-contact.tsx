import { PhoneIcon } from "@/components/ui/icons";
import { formatPhone } from "@/lib/format";

/**
 * Teklifle açılan iletişim: firma teklif verince firma ile müşteri birbirinin adını ve telefonunu görür
 * (kullanıcı kararı 2026-12-16). Açık adres yine yalnızca kabulden sonra açılır.
 */
export function QuoteContact({
  label,
  name,
  phone,
  hint,
  className = "",
}: {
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
          <a href={`tel:${phone}`} className="font-semibold whitespace-nowrap underline">
            {formatPhone(phone)}
          </a>
        </p>
        <a
          href={`tel:${phone}`}
          aria-label={`${name} adlı kişiyi ara`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-2 font-semibold text-white hover:bg-green-800"
        >
          <PhoneIcon className="h-4 w-4" />
          Ara
        </a>
      </div>
      {hint && <p className="mt-2 text-green-900">{hint}</p>}
    </div>
  );
}
