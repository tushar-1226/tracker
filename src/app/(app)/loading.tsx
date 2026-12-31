/** Instant feedback while a page's data loads (matters most on phones & tablets). */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-8">
        <div className="h-4 w-36 rounded-full bg-subtle" />
        <div className="mt-3 h-10 w-56 rounded-2xl border-2 border-border/15 bg-surface/70 md:h-14 md:w-80" />
      </div>
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className={`h-36 rounded-2xl border-2 border-border/20 bg-surface/70 shadow-[3px_3px_0_0_var(--shadow-color)] ${i === 0 ? "col-span-2" : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
