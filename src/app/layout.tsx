import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'SMART DINE AI', description: 'One platform. Every restaurant. Complete control.' };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="en"><body>{children}</body></html>;
}
