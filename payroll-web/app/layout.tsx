import type { Metadata } from "next";
import "./globals.css";
import "./payroll.css";
import "./payroll-details.css";
import "./theme.css";

export const metadata: Metadata = {
  title: "Payroll Workspace",
  description: "Employee records, manual attendance, holidays and muster reports.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

// Applies the saved light / dark choice before the first paint (no flash); components/theme-toggle.tsx changes it.
const THEME_SCRIPT = "try{if(localStorage.getItem('pw-theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
