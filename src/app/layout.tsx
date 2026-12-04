import type { ReactNode } from "react";

export const metadata = {
  title: "Loxo Ops Dashboard",
  description: "Live Loxo role metrics and one-click pipeline actions.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
