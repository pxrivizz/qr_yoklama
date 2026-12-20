"use client";

import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { MaterialIcon } from "@/components/ui/icons";

type PermissionKind = "location" | "camera";
type BrowserFamily = "google-app" | "safari-ios" | "chrome-android" | "chrome" | "edge" | "firefox" | "other";

type Guide = {
  label: string;
  steps: string[];
};

function detectBrowser(): BrowserFamily {
  const userAgent = navigator.userAgent;
  const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent);

  if (/\bGSA\/|GoogleApp/i.test(userAgent)) return "google-app";
  if (isAppleMobile && /Safari/i.test(userAgent) && !/CriOS|FxiOS|EdgiOS/i.test(userAgent)) return "safari-ios";
  if (/Android/i.test(userAgent) && /Chrome|CriOS/i.test(userAgent)) return "chrome-android";
  if (/EdgA?|EdgiOS/i.test(userAgent)) return "edge";
  if (/Firefox|FxiOS/i.test(userAgent)) return "firefox";
  if (/Chrome|Chromium|CriOS/i.test(userAgent)) return "chrome";
  return "other";
}

function subscribeToBrowser() {
  return () => undefined;
}

function guideFor(browser: BrowserFamily, permissionName: string): Guide {
  const permission = permissionName.toLocaleLowerCase("tr-TR");

  switch (browser) {
    case "google-app":
      return {
        label: "Google Uygulaması / Google Lens",
        steps: [
          "Google uygulaması içi tarayıcıda izin listesinde yalnızca Mikrofon görünebilir; sağ üstteki üç nokta menüsünden Chrome'da aç (veya Tarayıcıda aç) seçeneğine dokunun.",
          `Google uygulaması içinde devam edecekseniz telefonun Ayarlar > Uygulamalar > Google > İzinler bölümünden ${permissionName} iznini açın.`,
          "Ardından sayfayı yenileyip tekrar deneyin.",
        ],
      };
    case "safari-ios":
      return {
        label: "iPhone / iPad Safari",
        steps: [
          "DersDevam açıkken adres çubuğunun solundaki Sayfa Menüsü simgesine dokunun. Bu simge sürüme göre üç çizgi veya aA olarak görünebilir.",
          "Web Sitesi Ayarları'nı açın.",
          `${permissionName} seçeneğini İzin Ver yapın, ardından bu sayfaya dönün.`,
        ],
      };
    case "chrome-android":
      return {
        label: "Android Chrome",
        steps: [
          `Adres çubuğunun solundaki ayar simgesinde ${permissionName} görünmüyorsa sağ üstteki üç nokta > Ayarlar > Site ayarları > ${permissionName} bölümünü açın.`,
          `Engellenen siteler içinde dersdevam.com.tr varsa seçip ${permission} iznini verin.`,
          `Telefonun Ayarlar > Uygulamalar > Chrome > İzinler bölümünde de ${permissionName} izninin açık olduğunu kontrol edin.`,
        ],
      };
    case "chrome":
      return {
        label: "Masaüstü Chrome",
        steps: [
          "Adres çubuğunun solundaki site bilgisi simgesini seçin.",
          "Site ayarları'nı açın.",
          `${permissionName} için İzin ver'i seçip sayfayı yenileyin.`,
        ],
      };
    case "edge":
      return {
        label: "Microsoft Edge",
        steps: [
          "Adres çubuğunun solundaki site bilgisi simgesini seçin.",
          "Bu site için izinler'i açın.",
          `${permissionName} için İzin ver'i seçip sayfayı yenileyin.`,
        ],
      };
    case "firefox":
      return {
        label: "Firefox",
        steps: [
          "Sağ üstteki menüden Ayarlar'ı açın.",
          `Gizlilik ve Güvenlik > İzinler bölümünde ${permissionName} yanındaki Ayarlar'ı seçin.`,
          `dersdevam.com.tr için Engelle seçimini kaldırın veya İzin ver'i seçin.`,
        ],
      };
    default:
      return {
        label: "Tarayıcı ayarları",
        steps: [
          "Adres çubuğunun yanındaki site bilgisi veya ayar simgesini açın.",
          `${permissionName} iznini bulun ve İzin ver'i seçin.`,
          "Bu sayfaya dönüp tekrar deneyin.",
        ],
      };
  }
}

const alternativeBrowsers: Exclude<BrowserFamily, "other">[] = [
  "google-app",
  "safari-ios",
  "chrome-android",
  "chrome",
  "edge",
  "firefox",
];

export function LocationPermissionHelp({
  kind = "location",
  onRetry,
  showRetry = true,
}: {
  kind?: PermissionKind;
  onRetry: () => void;
  showRetry?: boolean;
}) {
  const browser = useSyncExternalStore(subscribeToBrowser, detectBrowser, (): BrowserFamily => "other");
  const permissionName = kind === "location" ? "Konum" : "Kamera";
  const icon = kind === "location" ? "location_off" : "videocam_off";
  const guide = guideFor(browser, permissionName);

  return (
    <section
      className="w-full rounded-2xl border border-warning-line bg-warning-container p-4 text-left text-sm text-on-warning-container"
      aria-labelledby="location-permission-help-title"
    >
      <div className="flex gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-warning-line text-warning" aria-hidden="true">
          <MaterialIcon name={icon} className="text-xl" />
        </span>
        <div className="min-w-0">
          <h2 id="location-permission-help-title" className="font-semibold leading-5">
            {permissionName} izni kapalı
          </h2>
          <p className="mt-1 leading-5 text-on-warning-container/80">
            Yoklamaya devam etmek için DersDevam&apos;a {permissionName.toLocaleLowerCase("tr-TR")} izni verin.
          </p>
        </div>
      </div>

      <div className="mt-4 border-t border-warning-line pt-3">
        <p className="text-xs font-semibold text-on-warning-container">{guide.label} için</p>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-5 text-on-warning-container/85">
          {guide.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </div>

      <details className="mt-3 border-t border-warning-line pt-3 text-xs text-on-warning-container/85">
        <summary className="cursor-pointer font-semibold text-on-warning-container">Başka bir tarayıcı kullanıyorum</summary>
        <div className="mt-3 space-y-3">
          {alternativeBrowsers.filter((alternative) => alternative !== browser).map((alternative) => {
            const alternativeGuide = guideFor(alternative, permissionName);
            return (
              <div key={alternative}>
                <p className="font-semibold text-on-warning-container">{alternativeGuide.label}</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5 leading-5">
                  {alternativeGuide.steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
              </div>
            );
          })}
        </div>
      </details>

      {showRetry && (
        <Button type="button" variant="secondary" className="mt-4 w-full border-warning-line bg-white hover:bg-warning-container" onClick={onRetry}>
          İzni kontrol ettim, tekrar dene
        </Button>
      )}
    </section>
  );
}
