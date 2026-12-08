import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { APP_URL } from "@/lib/urls";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "StoreHub Rwanda — Build your online store", template: "%s | StoreHub Rwanda" },
  description: "Create a beautiful online store in minutes. Drag-and-drop builder, MTN Mobile Money payments, prices in RWF.",
  metadataBase: new URL(APP_URL),
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased`}>{children}</body>
    </html>
  );
}
