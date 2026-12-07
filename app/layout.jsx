import './globals.css';
import './keyboard-layout.css';
import KeyboardAdaptiveLayout from '@/components/KeyboardAdaptiveLayout';
import KosProvider from '@/components/KosProvider';
import { Toaster } from '@/components/ui';

import { SITE_URL as SITE } from '@/lib/plan';
import { themeScript } from '@/lib/theme';
const TITLE = 'PRASARA — Kelola Bisnis Lebih Terarah. Kembangkan dengan Lebih Cerdas.';
const DESC = 'Adaptive Business System untuk mengelola bisnis dari HP: kos & properti sewa, toko retail & grosir, laundry & jasa, kuliner, dan usaha lain. Coba gratis 14 hari.';

// Judul, deskripsi & gambar pratinjau saat link dibagikan (WhatsApp, Facebook, Telegram, X)
export const metadata = {
  metadataBase: new URL(SITE),
  title: TITLE,
  description: DESC,
  applicationName: 'PRASARA',
  appleWebApp: { capable: true, title: 'PRASARA', statusBarStyle: 'default' },
};

export const viewport = { width: 'device-width', initialScale: 1, interactiveWidget: 'resizes-visual', themeColor: '#F7FAF8' };

export default function RootLayout({ children }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <KeyboardAdaptiveLayout />
        <KosProvider>{children}</KosProvider>
        <Toaster />
      </body>
    </html>
  );
}
