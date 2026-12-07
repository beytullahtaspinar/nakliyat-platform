import Link from "next/link";
import { COMPANY } from "@/lib/legal";

/**
 * Girişte seçilen hesap türü ("Taşınacağım" / "Nakliyat firmasıyım") hesaba uymayınca kişi kendi
 * paneline girer ve burada nedenini görür (/hesabim?giris=farkli-hesap, /firma-paneli?giris=farkli-hesap).
 */
export function RoleMismatchNotice({ role, show }: { role: "CUSTOMER" | "COMPANY"; show: unknown }) {
  if (show !== "farkli-hesap") return null;
  const mail = (
    <a href={`mailto:${COMPANY.supportEmail}`} className="font-medium underline">
      {COMPANY.supportEmail}
    </a>
  );
  return (
    <div role="status" className="rounded-xl border border-accent-300 bg-accent-50 px-4 py-3 text-sm text-zinc-800">
      {role === "CUSTOMER" ? (
        <>
          <p className="font-semibold text-zinc-900">Bu hesap bir taşınma (müşteri) hesabı</p>
          <p className="mt-1">
            Giriş yaptığın numara taşınacaklar için açılmış, bu yüzden Hesabım sayfasına geldin. Nakliyat firmasıysan ve
            yanlışlıkla bu hesap türüyle kaydolduysan yeni hesap açmana gerek yok: bu hesabı firma hesabına çevirebilirsin.
          </p>
          <Link
            href="/hesabim/firma-hesabina-gec"
            className="mt-3 inline-flex items-center rounded-lg bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-800"
          >
            Firma hesabına çevir
          </Link>
        </>
      ) : (
        <>
          <p className="font-semibold text-zinc-900">Bu hesap bir nakliyat firması hesabı</p>
          <p className="mt-1">
            Giriş yaptığın numara firma olarak kayıtlı, bu yüzden firma paneline geldin. Kendi taşınman için teklif almak
            istiyorsan farklı bir telefon ve e-postayla ayrı bir taşınma hesabı açabilirsin. Sorun varsa {mail} adresine yaz.
          </p>
        </>
      )}
    </div>
  );
}
