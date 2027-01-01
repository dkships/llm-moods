import type { JobReading, LevelBand } from "@/lib/rankings";
import { GLIDE_STILL } from "./glide";
import { bandStyle, lanePercent, type LaneScale } from "./table-scale";

interface ScoreLaneProps {
  scale: LaneScale;
  bands: LevelBand[];
  reading: JobReading | undefined;
  isLevel: boolean;
  className: string;
}

/** The strips behind a column that hold every model too close to call. */
export const LevelStrips = ({ scale, bands }: Pick<ScoreLaneProps, "scale" | "bands">) => (
  <>
    {bands.map((band) => (
      <span
        key={band.high}
        className="absolute inset-y-0 bg-secondary"
        style={bandStyle(band, scale)}
        {...{ [GLIDE_STILL]: "" }}
      />
    ))}
  </>
);

/**
 * One score on its column's own scale: a bar for the margin of error and a tick
 * for the score. The number is printed beside it, so this is decoration. The
 * parent sets --mid, the height of the marks.
 */
const ScoreLane = ({ scale, bands, reading, isLevel, className }: ScoreLaneProps) => {
  const at = (score: number) => lanePercent(scale, score);
  return (
    <span className={`relative block min-h-5 self-stretch ${className}`} aria-hidden="true">
      {/* On wide screens one strip runs behind all the rows instead. */}
      <span className="min-[1200px]:hidden">
        <LevelStrips scale={scale} bands={bands} />
      </span>
      {reading && reading.lo !== null && reading.hi !== null && (
        <span
          className={`absolute top-[var(--mid)] h-1.5 -translate-y-1/2 rounded-full ${isLevel ? "bg-foreground/40" : "bg-usual"}`}
          style={{ left: `${at(reading.lo)}%`, width: `${at(reading.hi) - at(reading.lo)}%` }}
        />
      )}
      {reading && (
        <span
          className={`absolute top-[var(--mid)] w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full ${isLevel ? "h-[18px] bg-foreground" : "h-3.5 bg-muted-foreground"}`}
          style={{ left: `${at(reading.score)}%` }}
        />
      )}
    </span>
  );
};

export default ScoreLane;
