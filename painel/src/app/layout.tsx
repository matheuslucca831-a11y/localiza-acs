import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';

import './globals.css';

export const metadata: Metadata = {
  title: 'Localiza ACS | Painel do coordenador',
  description: 'Localização dos tablets dos Agentes Comunitários de Saúde | FSPSS',
  robots: { index: false, follow: false },
  referrer: 'strict-origin-when-cross-origin',
};

export const viewport: Viewport = {
  themeColor: '#004aad',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
