import "./globals.css";

export const metadata = { title: "Meet Florian – console de test" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
