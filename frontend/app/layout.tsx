import "./globals.css";
import type { ReactNode } from "react";
import AuthGate from "./components/AuthGate";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AuthGate>{children}</AuthGate>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.documentElement.dataset.theme=localStorage.getItem('theme')||'light'}catch(e){}`,
          }}
        />
      </body>
    </html>
  );
}
