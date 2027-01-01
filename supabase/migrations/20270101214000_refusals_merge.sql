-- Count "censorship" as "refusals", so the public lists show one complaint.
--
-- The classifier splits the same complaint in two: "refusals", and "censorship"
-- for a refusal by a safety filter. Readers can't tell them apart, and the split
-- hid how big the complaint is. Together they are 25.5% of Claude's negative
-- posts since 2026-12-21. The label, "Refuses or blocks requests", lives in
-- src/shared/public-taxonomy.ts.
--
-- Stored posts keep their own value; only this read-side mapping changes. It
-- feeds get_complaint_breakdown and get_trending_complaints, which group by its
-- result, so both add the two counts. New posts are stored as "refusals" once
-- the edge functions are redeployed with the same change. Safe to re-run.

CREATE OR REPLACE FUNCTION public.normalize_public_complaint_category(p_category text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_category IS NULL THEN NULL
    WHEN p_category = 'reliability' THEN 'api_reliability'
    WHEN p_category = 'censorship' THEN 'refusals'
    WHEN p_category IN (
      'lazy_responses', 'hallucinations', 'refusals', 'coding_quality', 'speed',
      'general_drop', 'pricing_value', 'context_window',
      'api_reliability', 'multimodal_quality', 'reasoning'
    ) THEN p_category
    ELSE NULL
  END
$$;
