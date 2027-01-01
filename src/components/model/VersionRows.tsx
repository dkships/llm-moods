import { Shimmer } from "@/components/Skeletons";
import { getModelLaunches } from "@/data/vendor-events";
import { useVersionSentiment } from "@/hooks/useVibesData";
import { shortDay } from "@/lib/score-trend";
import { versionText } from "@/lib/vibe-copy";

const LIMITED_MODELS = new Set(getModelLaunches().filter(({ access }) => access === "limited").map(({ model }) => model));

const ROW_CLASS = "flex flex-wrap items-baseline justify-between gap-x-6 py-3";
const SKELETON_ROWS = 3;

const Heading = () => (
  <>
    <h2 className="text-section text-foreground">What people say by version</h2>
    <p className="mt-1 text-meta text-text-tertiary">Only counts posts that name one version, from the last 28 days.</p>
  </>
);

/** What people say about each recent release. Nothing at all while the database has no versions. */
const VersionRows = ({ slug }: { slug: string }) => {
  const { data: versions, isLoading } = useVersionSentiment(slug);

  if (isLoading) {
    return (
      <section>
        <Heading />
        <div className="mt-2 divide-y divide-border" aria-hidden="true">
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <div key={i} className={ROW_CLASS}>
              <div>
                <Shimmer className="h-[25px] w-36" />
                <Shimmer className="mt-0.5 h-[18px] w-28" />
              </div>
              <Shimmer className="h-[25px] w-64" />
            </div>
          ))}
        </div>
      </section>
    );
  }
  if (!versions?.length) {
    return null;
  }

  return (
    <section>
      <Heading />
      <ul className="mt-2 divide-y divide-border">
        {versions.map((version) => (
          <li key={version.label} className={ROW_CLASS}>
            <div>
              <h3 className="text-body font-medium text-foreground">{version.label}</h3>
              <p className="text-meta text-text-tertiary">
                {LIMITED_MODELS.has(version.label) ? "Limited access since" : "Released"} {shortDay(version.releasedOn)}
              </p>
            </div>
            <p className="text-balance text-body text-text-secondary">{versionText(version)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default VersionRows;
