'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export default function PublicFooterBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname === '/admin' || pathname?.startsWith('/admin/') ? null : children;
}
