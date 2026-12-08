import { Skeleton } from "@/components/ui/skeleton";

// The editor's frame while the design and products load.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading the editor" className="flex h-screen flex-col bg-zinc-100">
      <div className="flex h-14 items-center gap-3 border-b border-zinc-200 bg-white px-4">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-8 w-44" />
        <Skeleton className="ml-6 hidden h-8 w-40 md:block" />
        <Skeleton className="mx-auto hidden h-8 w-56 md:block" />
        <Skeleton className="ml-auto h-8 w-24" />
        <Skeleton className="h-8 w-24" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-64 shrink-0 space-y-3 border-r border-zinc-200 bg-white p-3 md:block">
          <Skeleton className="h-8 w-full" />
          <div className="grid grid-cols-3 gap-2">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div>
        </div>
        <div className="flex-1 p-6">
          <div className="mx-auto max-w-4xl space-y-4 rounded-lg bg-white p-6 shadow-sm">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-56 w-full" />
            <div className="grid grid-cols-4 gap-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-[4/5]" />)}</div>
          </div>
        </div>
        <div className="hidden w-80 shrink-0 space-y-3 border-l border-zinc-200 bg-white p-4 lg:block">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-4/6" />
        </div>
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
