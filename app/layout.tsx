import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@/frontend/_app/styles/globals.css';
import { QueryProvider } from '@/frontend/_app/providers/query-provider';

export const metadata: Metadata = {
  title: 'DevLog',
  description: 'A workspace for development tasks.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-w-0 bg-background font-sans text-sm leading-[1.45] text-foreground"><QueryProvider>{children}</QueryProvider></body>
    </html>
  );
}
