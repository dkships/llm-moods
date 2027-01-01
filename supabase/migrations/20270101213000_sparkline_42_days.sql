-- Let get_public_vibes_sparkline return up to 42 days (was 30).
--
-- The weekly sentence compares the last 7 full Pacific days with the 28 before
-- them, so it needs 35 days plus today, and 6 more so the label can be replayed for
-- the last 7 days. The front end asks for 42. Only the
-- upper limit changes: callers that ask for 30 or fewer get the same rows.
-- Same signature, so the existing grants stay. Safe to re-run.

CREATE OR REPLACE FUNCTION public.get_public_vibes_sparkline(days_back integer DEFAULT 10)
RETURNS TABLE (
  model_id uuid,
  period_start timestamptz,
  score integer,
  total_posts integer,
  eligible_posts integer,
  score_basis_status text,
  classification_coverage numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    vs.model_id,
    vs.period_start,
    vs.score,
    COALESCE(vs.total_posts, 0),
    COALESCE(vs.eligible_posts, 0),
    vs.score_basis_status,
    vs.classification_coverage
  FROM public.vibes_scores vs
  WHERE vs.period = 'daily'
    AND vs.period_start >= now() - (LEAST(GREATEST(COALESCE(days_back, 10), 1), 42) || ' days')::interval
  ORDER BY vs.period_start ASC;
$$;
