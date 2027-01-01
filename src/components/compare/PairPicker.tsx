import { ChevronDown } from "lucide-react";
import { TRACKED_MODELS } from "@/data/tracked-models";
import type { ModelSlug } from "@/data/vendor-events";
import type { Pair, Side } from "@/lib/compare";

interface ModelSelectProps {
  label: string;
  value: ModelSlug;
  onPick: (slug: ModelSlug) => void;
}

// A native select, so a phone shows its own list. Its box fits the chosen name
// where the browser supports field-sizing, and the longest name elsewhere.
const ModelSelect = ({ label, value, onPick }: ModelSelectProps) => (
  <span className="relative inline-flex items-center">
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onPick(event.target.value as ModelSlug)}
      className="min-h-12 cursor-pointer appearance-none rounded-none border-0 border-b-2 border-usual bg-transparent pb-0.5 pr-[30px] text-page text-foreground transition-colors [field-sizing:content] hover:border-foreground focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {TRACKED_MODELS.map(({ slug, name }) => (
        <option key={slug} value={slug} className="bg-card text-body tracking-normal">{name}</option>
      ))}
    </select>
    <ChevronDown className="pointer-events-none absolute right-1 top-1/2 h-4 w-4 -translate-y-1/2" strokeWidth={2.5} aria-hidden="true" />
  </span>
);

interface PairPickerProps {
  pair: Pair;
  onPick: (side: Side, slug: ModelSlug) => void;
}

/** "Claude and ChatGPT", where both names are menus. */
const PairPicker = ({ pair, onPick }: PairPickerProps) => (
  <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
    <ModelSelect label="First model" value={pair.a} onPick={(slug) => onPick("a", slug)} />
    {/* "and" stays with the second name when the line wraps. */}
    <span className="inline-flex items-baseline gap-3.5">
      <span className="text-page text-text-tertiary" aria-hidden="true"><span className="font-normal">and</span></span>
      <ModelSelect label="Second model" value={pair.b} onPick={(slug) => onPick("b", slug)} />
    </span>
  </div>
);

export default PairPicker;
