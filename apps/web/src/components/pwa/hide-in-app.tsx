"use client";

import { useSyncExternalStore } from "react";
import { inMobileApp } from "@/lib/pwa";

const noop = () => () => {};

/**
 * İçindekini mobil uygulamanın içinde (WebView) açılan sayfada gizler: "uygulamayı indir" önerileri
 * uygulamayı zaten kullanana gösterilmez. Sunucuda ve normal tarayıcıda gösterilir (yer kayması olmaz).
 */
export function HideInApp({ children }: { children: React.ReactNode }) {
  const hidden = useSyncExternalStore(noop, inMobileApp, () => false);
  return hidden ? null : <>{children}</>;
}
