import "./globals.css";
import { Geist, Geist_Mono } from "next/font/google";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata = {
  title: "Wardal Inventory",
  description: "Sistem Manajemen Inventaris Gudang",
  icons: {
    icon: [
      { url: "/images/wardal-icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/images/wardal-icon.svg",
    apple: "/images/wardal-icon.svg",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
