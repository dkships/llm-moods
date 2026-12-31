# Launch claims vs. complaints, 2026

The scripts behind [the article](https://llmvibes.ai/research/ai-launch-claims-vs-complaints-2026). They are the ones that ran, tidied only enough to work from this folder, so the style is terse. They ran on Python 3.13 with only the standard library.

The results are in `public/research/ai-launch-claims-vs-complaints-2026/`, including both graders' label for every comment and launch-post passage. The full posts and comments aren't in the repo because other people wrote them. `.gitignore` keeps them out if you collect them again.

## Steps

1. **Launch posts.** Save each post's HTML to `launch/<lab>_raw/` (rules in `launch/BRIEF.md`, URLs in the `*_ledger.jsonl` files). From `launch/`, run `anthropic_split.py`, `openai_build.py`, `google_work/split.py all` and `xai_split.py`, then `mark_edits.py`. Google puts some charts in images, so its script also needs `google_work/ocr.json`: `split.py urls` lists the images and `ocr.swift` (macOS) reads them.
2. **Comments.** From `hn/`, run `python3 pull.py year.json opus sonnet haiku fable gpt gemini grok astra claude chatgpt codex openai anthropic`, then `sample.py`, `sample2.py` and `sample3.py` in that order. The first draws up to 60 comments per window, the second raises that to 150, and the third corrects GPT-6 Astra's launch date.
3. **Grading.** `grade/claims.py` and `grade/prepare_full.py` write the batches. Claude Sonnet 5.6 subagents graded `grade/in/` into `grade/out/`, with no script or keywords allowed. Two files whose labels had slipped by a line were graded again into `grade/regrade/`, which overrides them. `runfull.sh` had GPT-6.3 Astra grade the same items through the Codex CLI. Both followed `TOPICS.md` and the two rubrics, and neither saw the other's labels.
4. **Results.** From `grade/`, `two.py` compares the graders, `facts.py` and `facts2.py` print the article's other figures, and `export2.py` writes the CSVs. `trust_sub.json` is Claude's sort of the trust complaints: L made up or misreported, I ignored instructions, Z cut corners, D got worse, O other.

`other-sites.sql` is the query for the X, Reddit, Bluesky and App Store counts. It needs access to this site's database.

## What will and won't repeat

With the original posts, comments and labels, these scripts rebuild the five CSVs from steps 1 to 4 byte for byte (checked 2026-12-31). A fresh run will come out a little different, because comments get deleted, posts get edited and the graders don't give the same answers twice.
