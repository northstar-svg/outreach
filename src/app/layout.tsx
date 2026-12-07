import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Loxo Ops Dashboard",
  description: "Live Loxo role metrics and one-click pipeline actions.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">{children}</div>
      </body>
    </html>
  );
}
