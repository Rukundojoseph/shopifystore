// Storefront pages: neutral placeholder (the store's own colours aren't known yet).
export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="min-h-screen bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <div className="sh-skeleton h-6 w-32 rounded" />
        <div className="hidden gap-6 md:flex">{[0, 1, 2].map((i) => <div key={i} className="sh-skeleton h-4 w-14 rounded" />)}</div>
        <div className="sh-skeleton h-6 w-6 rounded-full" />
      </div>
      <div className="sh-skeleton mx-auto h-72 max-w-6xl" />
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4 px-6 py-10 md:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i}>
            <div className="sh-skeleton aspect-[4/5] rounded" />
            <div className="sh-skeleton mt-3 h-4 w-3/4 rounded" />
            <div className="sh-skeleton mt-2 h-4 w-1/3 rounded" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
