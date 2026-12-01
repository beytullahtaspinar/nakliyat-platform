"use client";

import { useEffect, useState, useTransition } from "react";
import { HideInApp } from "@/components/pwa/hide-in-app";
import { StoreBadges } from "@/components/store-badges";
import { Button } from "@/components/ui/button";
import { sendTestPush, subscribePush, unsubscribePush } from "@/lib/actions/push";
import {
  announcePushChange,
  currentPushSubscription,
  detectDevice,
  subscribeThisDevice,
  type PushState,
  subscriptionPayload,
} from "@/lib/pwa";

type Notice = { tone: "ok" | "error"; text: string } | null;

/**
 * "Uygulama ve anlık bildirimler" bölümü: mağazadaki uygulamayı indirme (müşteriye müşteri, firmaya firma
 * uygulaması; uygulamanın içinde gösterilmez) ve bu tarayıcıda anlık bildirimi açma/kapama.
 * Siteyi ana ekrana ekleme artık önerilmez: telefonda bildirim için mağaza uygulaması var.
 */
export function AppAndPush({
  publicKey,
  devices,
  mobileDevices = 0,
  impersonating,
  viewer = "COMPANY",
}: {
  /** API'nin VAPID açık anahtarı; null ise anlık bildirim sunucuda kapalı */
  publicKey: string | null;
  /** Hesapta bildirimi açık tarayıcı sayısı */
  devices: number;
  /** Hesaba giriş yapılmış, bildirim alan mobil uygulama sayısı */
  mobileDevices?: number;
  impersonating: boolean;
  /** Bildirim türlerinin anlatımı: firma (yeni talep) ya da müşteri (yeni teklif) */
  viewer?: "COMPANY" | "CUSTOMER";
}) {
  const [push, setPush] = useState<PushState | "checking">("checking");
  const [deviceCount, setDeviceCount] = useState(devices);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    void detectDevice().then(async (device) => {
      setPush(device.push);
      // Sunucudaki kayıt silinmiş olabilir (ör. bu telefonda başka hesap açıldı): yeniden kaydet
      if (device.subscription && device.push === "on" && publicKey && !impersonating) {
        await subscribePush(subscriptionPayload(device.subscription));
      }
    });
  }, [publicKey, impersonating]);

  const enable = () =>
    startTransition(async () => {
      setNotice(null);
      if (!publicKey) return;
      try {
        const subscription = await subscribeThisDevice(publicKey);
        if (!subscription) {
          setPush(Notification.permission === "denied" ? "denied" : "off");
          return;
        }
        const result = await subscribePush(subscriptionPayload(subscription));
        if (result.error) {
          setNotice({ tone: "error", text: result.error });
          return;
        }
        setPush("on");
        announcePushChange();
        setDeviceCount((n) => n + 1);
        setNotice({ tone: "ok", text: "Bu tarayıcıda bildirimler açıldı. Deneme bildirimi göndererek kontrol edebilirsin." });
      } catch {
        setNotice({ tone: "error", text: "Bildirimler açılamadı. Sayfayı yenileyip tekrar dene." });
      }
    });

  const disable = () =>
    startTransition(async () => {
      setNotice(null);
      const subscription = await currentPushSubscription().catch(() => null);
      if (subscription) {
        await unsubscribePush(subscription.endpoint);
        await subscription.unsubscribe().catch(() => undefined);
      }
      setPush("off");
      announcePushChange();
      setDeviceCount((n) => Math.max(0, n - 1));
      setNotice({ tone: "ok", text: "Bu tarayıcıda bildirimler kapatıldı." });
    });

  const test = () =>
    startTransition(async () => {
      setNotice(null);
      const result = await sendTestPush();
      setNotice(
        result.error
          ? { tone: "error", text: result.error }
          : result.sent
            ? { tone: "ok", text: "Deneme bildirimi gönderildi, birkaç saniye içinde gelmeli." }
            : { tone: "error", text: "Deneme bildirimi gönderilemedi. Bildirimleri kapatıp yeniden açmayı dene." },
      );
    });

  return (
    <div className="space-y-6">
      <HideInApp>
        <section aria-labelledby="uygulama-indir">
          <h3 id="uygulama-indir" className="font-medium text-zinc-900">
            Uygulamayı indir
          </h3>
          <p className="mt-1 text-sm text-zinc-600">
            {viewer === "CUSTOMER"
              ? "Yeni teklif ve firma mesajları telefonuna bildirim olarak gelir. Aynı telefon numarası ve şifreyle giriş yaparsın."
              : "Yeni talep, teklif kabulü ve mesajlar telefonuna bildirim olarak gelir. Aynı telefon numarası ve şifreyle giriş yaparsın."}
          </p>
          {mobileDevices > 0 && (
            <p className="mt-2 text-sm font-medium text-green-800">
              ✓ Uygulamada {mobileDevices} telefonda bildirimler açık.
            </p>
          )}
          <StoreBadges app={viewer === "CUSTOMER" ? "musteri" : "firma"} size="sm" className="mt-3" />
        </section>
      </HideInApp>

      {publicKey && (
        <section aria-labelledby="anlik-bildirim" className="border-t border-zinc-200 pt-5">
          <h3 id="anlik-bildirim" className="font-medium text-zinc-900">
            Tarayıcıda bildirim al
          </h3>
          <p className="mt-1 text-sm text-zinc-600">
            Bilgisayarda çalışıyorsan bu tarayıcıya da bildirim gelsin. Uygulamayı kullanıyorsan gerek yok, bildirimler
            uygulamadan gelir.
            {deviceCount > 0 && ` Hesabında ${deviceCount} tarayıcıda açık.`}
          </p>
          <div className="mt-3">
            {impersonating ? (
              <p className="text-sm text-zinc-600">Yönetici görünümündeyken bu cihaz için bildirim açılamaz.</p>
            ) : push === "checking" ? (
              <p className="text-sm text-zinc-500">Kontrol ediliyor…</p>
            ) : push === "unsupported" ? (
              <p className="text-sm text-zinc-600">
                Bu tarayıcı bildirim desteklemiyor. Chrome, Edge, Firefox ya da Safari ile dene; telefonda uygulamayı indir.
              </p>
            ) : push === "ios-install" ? (
              <p className="text-sm text-zinc-600">
                iPhone&apos;da tarayıcı bildirim göndermez. Telefonda bildirim için yukarıdan uygulamayı indir.
              </p>
            ) : push === "denied" ? (
              <p className="text-sm text-amber-900">
                Bu site için bildirim izni kapalı. Tarayıcının ya da telefonun ayarlarından evdenevenakliyat.app için
                bildirimlere izin verip sayfayı yenile.
              </p>
            ) : push === "on" ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-green-800">✓ Açık</span>
                <Button type="button" size="sm" variant="secondary" onClick={test} disabled={pending}>
                  Deneme bildirimi gönder
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={disable} disabled={pending}>
                  Kapat
                </Button>
              </div>
            ) : (
              <Button type="button" size="sm" onClick={enable} disabled={pending}>
                {pending ? "Açılıyor…" : "Tarayıcı bildirimlerini aç"}
              </Button>
            )}
          </div>
          {notice && (
            <p
              role={notice.tone === "error" ? "alert" : "status"}
              className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
                notice.tone === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-900"
              }`}
            >
              {notice.text}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
