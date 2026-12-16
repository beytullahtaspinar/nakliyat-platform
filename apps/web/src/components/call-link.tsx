"use client";

import type { ReactNode } from "react";
import { recordQuoteCall } from "@/lib/actions/quote-calls";

/** tel: bağlantısı; basış teklif arama istatistiğine yazılır (aramayı bekletmez) */
export function CallLink({
  quoteId,
  phone,
  className,
  children,
  "aria-label": ariaLabel,
}: {
  quoteId: string;
  phone: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <a href={`tel:${phone}`} className={className} aria-label={ariaLabel} onClick={() => void recordQuoteCall(quoteId)}>
      {children}
    </a>
  );
}
