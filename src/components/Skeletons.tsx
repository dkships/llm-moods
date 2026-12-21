export const Shimmer = ({ className = "" }: { className?: string }) => (
  <div className={`animate-pulse rounded-lg bg-secondary/35 ${className}`} />
);

// Matches ModelCard: name, score, scale, then two notes.
export const CardSkeleton = () => (
  <div className="glass rounded-lg p-5 sm:p-6">
    <div className="flex items-start justify-between gap-3">
      <div>
        <Shimmer className="h-[27px] w-28" />
        <Shimmer className="mt-0.5 h-5 w-20" />
      </div>
      <Shimmer className="h-11 w-14" />
    </div>
    <Shimmer className="mt-5 h-[52px] w-full" />
    <Shimmer className="mt-4 h-5 w-40" />
  </div>
);

// Matches a RumorCard row: name column, then the claim.
export const RumorCardSkeleton = () => (
  <div className="grid gap-x-12 gap-y-4 py-8 md:grid-cols-[minmax(0,4fr)_minmax(0,9fr)]">
    <div className="space-y-2">
      <Shimmer className="h-[27px] w-36" />
      <Shimmer className="h-5 w-28" />
    </div>
    <div className="space-y-2">
      <Shimmer className="h-[18px] w-full" />
      <Shimmer className="h-[18px] w-3/4" />
      <Shimmer className="h-11 w-48" />
    </div>
  </div>
);

// Matches a ChatterPost row: meta column, then two lines of text.
export const ChatterSkeleton = () => (
  <div className="py-4 md:grid md:grid-cols-[9.5rem_minmax(0,1fr)_1rem] md:gap-x-8 md:py-5" aria-hidden="true">
    <Shimmer className="h-5 w-24" />
    <div className="mt-1.5 max-w-[75ch] space-y-2 md:mt-0">
      <Shimmer className="h-[18px] w-full" />
      <Shimmer className="h-[18px] w-2/3" />
    </div>
  </div>
);

// The real panel is SectionHeader (title only, no meta line) + an h-64 chart +
// a row of FilterChips. Chips are h-11, not h-8: FilterChip enforces min-h-11
// for touch. An earlier version also carried a phantom subtitle Shimmer that
// had no counterpart in the loaded markup.
export const ChartSkeleton = () => (
  <div>
    <Shimmer className="mb-5 h-[27px] w-36" />
    <Shimmer className="h-64 w-full" />
    <div className="mt-4 flex gap-2">
      <Shimmer className="h-11 w-14" />
      <Shimmer className="h-11 w-14" />
      <Shimmer className="h-11 w-14" />
    </div>
  </div>
);

export const BarsSkeleton = ({ count = 4 }: { count?: number }) => (
  <div className="space-y-3">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="space-y-1">
        <div className="flex justify-between">
          <Shimmer className="h-3 w-24" />
          <Shimmer className="h-3 w-8" />
        </div>
        {/* h-1 matches BarList's real track height; h-2 made every row settle
            4px shorter the moment data arrived. */}
        <Shimmer className="h-1 w-full" />
      </div>
    ))}
  </div>
);

// StatusCard's loaded rows are tag + date + title (`py-3`), never bars — it
// previously borrowed BarsSkeleton, which is both the wrong shape and roughly
// half the height of a real event row.
export const StatusEventsSkeleton = ({ count = 3 }: { count?: number }) => (
  <div className="divide-y divide-border">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="space-y-1.5 py-3">
        <div className="flex items-center gap-2">
          <Shimmer className="h-[22px] w-14 rounded-full" />
          <Shimmer className="h-3 w-12" />
        </div>
        <Shimmer className="h-[22px] w-full" />
      </div>
    ))}
  </div>
);
