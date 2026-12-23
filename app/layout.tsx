import type { Metadata, Viewport } from "next";
import { Outfit, Urbanist, Cairo, Poppins, Montserrat } from "next/font/google";
import "./globals.css";
import { RouteProgressBar } from "@/components/layout/RouteProgressBar";
import { ScrollToTopOnNavigation } from "@/components/layout/ScrollToTopOnNavigation";
import { StorefrontChrome } from "@/components/layout/StorefrontChrome";
import { MetaPixel } from "@/components/analytics/MetaPixel";
import { SnapPixel } from "@/components/analytics/SnapPixel";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

const outfit = Outfit({
  variable: "--font-heading",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const urbanist = Urbanist({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const cairo = Cairo({
  variable: "--font-arabic",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Ramillette Perfumes Qatar | Luxury & Inspired Fragrances",
  description:
    "Shop Ramillette's own-brand and inspired luxury perfumes in Qatar. Oud, amber & designer-inspired scents with 2-hour express delivery in Doha.",
  keywords: [
    "Ramillette",
    "Perfumes Qatar",
    "Luxury Fragrances Doha",
    "Amber Code",
    "Arabian Oud",
    "Inspired Perfumes Qatar",
    "Souq Al Wakra perfumes",
  ],
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://ramillette.com"),
  manifest: "/site.webmanifest",
  icons: {
    icon: [
      { url: "/icon-96x96.png", sizes: "96x96", type: "image/png" },
      { url: "/icon-48x48.png", sizes: "48x48", type: "image/png" },
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon.ico", sizes: "48x48", type: "image/x-icon" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    title: "Ramillette Perfumes Qatar | Luxury & Inspired Fragrances",
    description:
      "Shop Ramillette's own-brand and inspired luxury perfumes in Qatar. Oud, amber & designer-inspired scents with 2-hour delivery in Doha.",
    url: process.env.NEXT_PUBLIC_SITE_URL || "https://ramillette.com",
    siteName: "Ramillette",
    locale: "en_QA",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Ramillette Perfumes Qatar | Luxury & Inspired Fragrances",
    description:
      "Shop Ramillette's own-brand and inspired luxury perfumes in Qatar. Oud, amber & designer-inspired scents with 2-hour delivery in Doha.",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      dir="ltr"
      suppressHydrationWarning
      className={`${outfit.variable} ${urbanist.variable} ${cairo.variable} ${poppins.variable} ${montserrat.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-white text-[#1c1c1c] overflow-x-hidden"
      >
        {/* Meta & Snap Pixel & Conversion Tracking */}
        <MetaPixel />
        <SnapPixel />

        {/* Luxury Top Navigation Progress Bar */}
        <RouteProgressBar />

        {/* Instant Scroll to Top on Page Changes */}
        <ScrollToTopOnNavigation />

        {/* Storefront Layout (Omits public header/footer on admin routes) */}
        <StorefrontChrome>{children}</StorefrontChrome>
      </body>
    </html>
  );
}
