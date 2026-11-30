/** Shown inside the shop layout while a dynamic page (product, shop, checkout) renders on the server. */
export default function Loading() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse px-4 py-6" aria-busy="true" aria-label="Loading">
      <div className="h-6 w-48 rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-[3/4] rounded-xl bg-zinc-200 dark:bg-zinc-800" />)}
      </div>
    </div>
  );
}
