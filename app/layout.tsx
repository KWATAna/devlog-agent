import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@/frontend/_app/styles/globals.css';

export const metadata: Metadata = {
  title: 'DevLog',
  description: 'A workspace for development tasks.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
