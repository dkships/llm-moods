export const Shimmer = ({ className = "" }: { className?: string }) => (
  <div className={`animate-pulse rounded-lg bg-secondary/35 ${className}`} />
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

// Matches a ChatterPost row: label and source, then its text (two lines from
// `md`, where the label has its own column, three below it).
export const ChatterSkeleton = () => (
  <div className="py-4 md:grid md:grid-cols-[17rem_minmax(0,1fr)] md:items-start md:gap-x-8" aria-hidden="true">
    <div>
      <Shimmer className="h-[18px] w-48" />
      <Shimmer className="mt-0.5 h-5 w-32" />
    </div>
    <div className="mt-1.5 max-w-[75ch] md:mt-0">
      <Shimmer className="h-[22px] w-full" />
      <Shimmer className="mt-[7px] h-[22px] w-full md:w-2/3" />
      <Shimmer className="mt-[7px] h-[18px] w-2/3 md:hidden" />
    </div>
  </div>
);
