import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Escalas",
  description: "Escalas de voluntários para ministérios",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <header className="top">
          <strong>Escalas</strong>
          <nav>
            <Link href="/events">Cultos e eventos</Link>
            <Link href="/volunteers">Voluntários</Link>
            <Link href="/ministries">Ministérios</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
