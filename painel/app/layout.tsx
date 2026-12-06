import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Localiza ACS — Painel",
  description: "Localização dos tablets dos Agentes Comunitários de Saúde",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
