import { bonusCreditsFor, creditsForAmount, formatCredits, formatTryWhole, type BonusTier } from "@/lib/credits";

/**
 * Yükleme kampanyası kartları: her kademede tutar ve karşılığı (kredi + bonus).
 * İlk kart kampanya eşiğinin altını gösterir ("bonus yok"), böylece kademe farkı görünür.
 */
export function BonusTiers({
  tiers,
  creditValueTry,
  minTry,
  href,
  selected,
  onSelect,
}: {
  tiers: BonusTier[];
  creditValueTry: number;
  minTry: number;
  /** Kart bağlantı olur (ör. yükleme formuna) */
  href?: string;
  /** Verilirse kartlar tutar seçme düğmesidir */
  selected?: number;
  onSelect?: (amountTry: number) => void;
}) {
  const below = tiers[0] && minTry < tiers[0].minTry ? minTry : null;
  const cards = [...(below !== null ? [{ minTry: below, percent: 0 }] : []), ...tiers];
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Kampanya kademeleri">
      {cards.map((t) => {
        const credits = creditsForAmount(t.minTry, creditValueTry);
        const bonus = bonusCreditsFor(credits, t.percent);
        const body = (
          <>
            <p className="text-xl font-bold text-slate-900 tabular-nums">
              {formatTryWhole(t.minTry)}
              {t.percent > 0 && <span className="text-sm font-medium text-slate-600"> ve üzeri</span>}
            </p>
            {t.percent > 0 ? (
              <>
                <p className="mt-1 text-sm font-semibold text-accent-700">+%{t.percent} bonus</p>
                <p className="text-sm text-slate-600 tabular-nums">
                  {formatCredits(credits)} + {bonus.toLocaleString("tr-TR")} bonus = <strong className="text-slate-900">{formatCredits(credits + bonus)}</strong>
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm font-medium text-slate-600">Bonus yok</p>
                <p className="text-sm text-slate-600 tabular-nums">{formatCredits(credits)}</p>
              </>
            )}
          </>
        );
        const cls = `block h-full rounded-xl border bg-white p-4 shadow-sm ${t.percent > 0 ? "border-accent-300" : "border-slate-200"}`;
        const active = selected === t.minTry;
        return (
          <li key={t.minTry}>
            {onSelect ? (
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(t.minTry)}
                className={`${cls} w-full text-left hover:border-brand-500 ${active ? "ring-2 ring-brand-700" : ""}`}
              >
                {body}
              </button>
            ) : href ? (
              <a href={href} className={`${cls} hover:border-brand-500`}>
                {body}
              </a>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
