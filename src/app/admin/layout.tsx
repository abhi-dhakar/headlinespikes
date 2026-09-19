import type { Metadata } from "next";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: {
    default: "Admin — HeadlineSpikes",
    template: "%s — Admin · HeadlineSpikes",
  },
  robots: { index: false, follow: false },
};

/**
 * Root admin layout. The panel chrome (sidebar/header) lives in the
 * `(panel)` route group so `/admin/login` renders standalone.
 * Toaster (sonner) is mounted here for mutation feedback everywhere.
 */
export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <Toaster richColors position="top-right" closeButton />
    </>
  );
}
