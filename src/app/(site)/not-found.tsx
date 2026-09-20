import { NotFoundPanel } from "@/components/not-found-panel";

/**
 * 404 for `notFound()` thrown by a public route — rendered inside the
 * `(site)` layout, so the masthead and footer stay around it.
 */
export default function SiteNotFound() {
  return <NotFoundPanel />;
}
