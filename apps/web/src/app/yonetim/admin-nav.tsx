"use client";

import { SideNav } from "@/components/panel/side-nav";
import { BuildingIcon, CalculatorIcon, ChartIcon, ClipboardIcon, DocumentIcon, FlagIcon, GridIcon, MapPinIcon, PlateIcon, ScaleIcon, SearchIcon, ShieldCheckIcon, SlidersIcon, SmartphoneIcon, StarIcon, TagIcon, UsersIcon, WalletIcon } from "@/components/ui/icons";

export function AdminNav({
  pendingCompanies,
  pendingDocuments,
  pendingVehicles,
  pendingNameChanges,
  pendingTransfers,
  openReports,
  openDisputes,
}: {
  pendingCompanies: number;
  pendingDocuments: number;
  pendingVehicles: number;
  pendingNameChanges: number;
  pendingTransfers: number;
  openReports: number;
  openDisputes: number;
}) {
  return (
    <SideNav
      label="Yönetim"
      collapsible={{ storageKey: "yonetim-menu-kapali" }}
      sections={[
        {
          items: [
            { href: "/yonetim", label: "Pano", icon: GridIcon, exact: true },
            { href: "/yonetim/istatistikler", label: "İstatistikler", icon: ChartIcon },
          ],
        },
        {
          title: "Firmalar",
          items: [
            {
              href: "/yonetim/firmalar",
              label: "Firmalar",
              icon: BuildingIcon,
              badge: { count: pendingCompanies, label: "onay bekleyen firma" },
            },
            {
              href: "/yonetim/belgeler",
              label: "Belgeler",
              icon: ShieldCheckIcon,
              badge: { count: pendingDocuments, label: "onay bekleyen belge" },
            },
            {
              href: "/yonetim/araclar",
              label: "Araçlar",
              icon: PlateIcon,
              badge: { count: pendingVehicles, label: "onay bekleyen araç" },
            },
            {
              href: "/yonetim/ad-degisiklikleri",
              label: "Ad değişiklikleri",
              icon: TagIcon,
              badge: { count: pendingNameChanges, label: "onay bekleyen ad değişikliği" },
            },
          ],
        },
        {
          title: "Müşteriler ve talepler",
          items: [
            { href: "/yonetim/talepler", label: "Talepler", icon: ClipboardIcon },
            { href: "/yonetim/teklif-ayarlari", label: "Teklif ayarları", icon: SlidersIcon },
            { href: "/yonetim/kullanicilar", label: "Kullanıcılar", icon: UsersIcon },
            { href: "/yonetim/degerlendirmeler", label: "Değerlendirmeler", icon: StarIcon },
          ],
        },
        {
          title: "Destek",
          items: [
            {
              href: "/yonetim/itirazlar",
              label: "İtirazlar",
              icon: ScaleIcon,
              badge: { count: openDisputes, label: "bekleyen itiraz" },
            },
            {
              href: "/yonetim/sikayetler",
              label: "Şikayetler",
              icon: FlagIcon,
              badge: { count: openReports, label: "açık şikayet" },
            },
          ],
        },
        {
          title: "Finans",
          items: [
            {
              href: "/yonetim/krediler",
              label: "Krediler",
              icon: WalletIcon,
              badge: { count: pendingTransfers, label: "onay bekleyen havale" },
            },
            { href: "/yonetim/fiyat-hesaplama", label: "Fiyat hesaplayıcı", icon: CalculatorIcon },
          ],
        },
        {
          title: "İçerik ve SEO",
          items: [
            { href: "/yonetim/blog", label: "Blog", icon: DocumentIcon },
            { href: "/yonetim/sayfalar", label: "Bölge sayfaları", icon: MapPinIcon },
            { href: "/yonetim/arama-motorlari", label: "Arama motorları", icon: SearchIcon },
          ],
        },
        {
          title: "Uygulama",
          items: [{ href: "/yonetim/mobil-surum", label: "Mobil uygulama sürümü", icon: SmartphoneIcon }],
        },
      ]}
    />
  );
}
