import { PageSkeleton } from "@/components/ui/skeleton";

// Shown instantly while a dashboard page loads; the sidebar stays in place.
export default function Loading() {
  return <PageSkeleton />;
}
