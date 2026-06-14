import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";
import "@/env"; // Trigger env validation at first server render

export const metadata: Metadata = {
  title: {
    default: "SaaSKit — Multi-tenant SaaS Starter",
    template: "%s · SaaSKit",
  },
  description:
    "Production-grade SaaS starter with multi-tenancy, RBAC, and African payment gateways.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  icons: { icon: "/favicon.svg" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0e16" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
