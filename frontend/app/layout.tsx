import "./globals.css";
import type { ReactNode } from "react";
import AuthGate from "./components/AuthGate";

export const metadata = {
  title: "UpdatePilot",
  description: "Software Inventory & Patch Management",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.theme=localStorage.getItem('theme')||'light'}catch(e){}`,
          }}
        />
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}