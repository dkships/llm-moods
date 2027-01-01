import PageHeader from "@/components/PageHeader";
import PriceSection from "@/components/rankings/PriceSection";
import RankingTable from "@/components/rankings/RankingTable";
import ScoreSources from "@/components/rankings/ScoreSources";
import { usePickedJob } from "@/components/rankings/use-picked-job";
import { RANKINGS_META } from "@/data/page-meta";
import useHead from "@/hooks/useHead";
import { useRankings } from "@/hooks/useRankings";
import { formatDate } from "@/lib/format-date";
import { leadSentence, type Rankings as RankingData } from "@/lib/rankings";

function newestDate({ dates }: RankingData): string {
  return Object.values(dates).sort().pop() ?? "";
}

const BREADCRUMBS = {
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: [
    { "@type": "ListItem", position: 1, name: "Home", item: "https://llmvibes.ai/" },
    { "@type": "ListItem", position: 2, name: "Top models", item: "https://llmvibes.ai/rankings" },
  ],
};

const Rankings = () => {
  useHead({ ...RANKINGS_META, url: "/rankings", ogImage: "/rankings/og.png", jsonLd: BREADCRUMBS });
  const rankings = useRankings();
  const { by, job, pick } = usePickedJob();
  const updated = newestDate(rankings);

  return (
    <>
      <section className="container pt-[clamp(1.75rem,5vw,4rem)]">
        <PageHeader title="Top models" />
        <p className="mt-3 max-w-[54ch] text-pretty text-lead text-text-secondary">{leadSentence(rankings)}</p>
        <p className="mt-3 text-meta text-text-tertiary">
          {updated && `Updated ${formatDate(updated, "short")}. `}Pick a job to rank by it.
        </p>
      </section>
      <RankingTable rankings={rankings} by={by} onPick={pick} />
      <PriceSection rankings={rankings} job={job} onPick={pick} />
      <ScoreSources dates={rankings.dates} />
    </>
  );
};

export default Rankings;
