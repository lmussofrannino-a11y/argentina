import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const helveticaNeueExt = localFont({
  src: "../../public/fonts/HelveticaNeueLTPro53Extended.otf",
  variable: "--font-dni",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mi Argentina",
  description: "Registrate para obtener tu DNI digital",
  icons: {
    icon: [
      { url: "/icons/favicon-32.webp", sizes: "32x32", type: "image/webp" },
      { url: "/icons/icon-192.webp", sizes: "192x192", type: "image/webp" },
      { url: "/icons/icon-512.webp", sizes: "512x512", type: "image/webp" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Mi Argentina",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#362FC1",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" translate="no" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${helveticaNeueExt.variable} antialiased`}
        style={{ fontFamily: "var(--font-inter), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif" }}
      >
        {children}
        <Toaster />
        {/* Production PWA updates in the background; never reload an active session. */}
        {process.env.NODE_ENV === 'production' ? (
          <script dangerouslySetInnerHTML={{ __html: `
            if ('serviceWorker' in navigator) {
              window.addEventListener('load', async () => {
                try {
                  const registration = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
                  let checkedAt = 0;
                  const checkForUpdates = () => {
                    if (!navigator.onLine || Date.now() - checkedAt < 60000) return;
                    checkedAt = Date.now();
                    registration.update().catch(() => {});
                  };
                  checkForUpdates();
                  document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible') checkForUpdates();
                  });
                  window.addEventListener('online', checkForUpdates);
                } catch { /* No service worker (e.g. HTTP on a LAN); online app still works. */ }
              });
            }
          ` }} />
        ) : (
          <script dangerouslySetInnerHTML={{ __html: `
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.getRegistration('/sw.js').then((registration) => registration?.unregister()).catch(() => {});
            }
          ` }} />
        )}
        {/* Hide Next.js dev tools indicator for clean preview */}
        <style dangerouslySetInnerHTML={{ __html: `[data-nextjs-dialog-overlay], [data-nextjs-toast] { display: none !important; }` }} />
      </body>
    </html>
  );
}
