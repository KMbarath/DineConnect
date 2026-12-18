import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Providers } from "@/components/shared/providers";

export const metadata: Metadata = {
  title: "DineConnect — Table-side ordering",
  description: "Scan, browse, order and pay directly from your restaurant table.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F7F3EC" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body><Providers>{children}</Providers></body></html>
  );
}
