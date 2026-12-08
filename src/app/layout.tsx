import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PaySplit — Salary, allocated with intention",
  description: "Manage salary allocations, wallets, beneficiaries and split rules."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}