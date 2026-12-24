import type { ReactNode } from 'react';

export default function AdminLayout({ children }: { children: ReactNode }) {
  // The root layout's AdminShell owns all admin navigation and page framing.
  return children;
}
