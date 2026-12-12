# Speed up the AI Document Organizer pipeline

Implementation target: `D:\AI Temp Worktree` (FastAPI backend + React/Vite frontend).
No feature, safety check, or setting is removed by this plan.

## Context

Today the pipeline is strictly serial with hard barriers between stages:
scan all → extract all (1 file at a time, 2 full-file hashes) → classify batches
1 at a time → plan → approval → move 1 file at a time (re-hash per file) → undo.

Measured costs in the current code:
- `app/extractors.py`: PDF reads up to 5 pages of text and OCRs 2 pages at 2x scale;
  docx/xlsx/csv read up to 50,000 chars, then truncate to the 1,200-char excerpt.
- `app/jobs.py::_extract`: `fingerprint()` (full SHA-256) before and after extraction.
- `app/file_operations.py::_apply_one`: `fingerprint()` again per file at Apply.
- `app/planner.py`: batches awaited in a `for` loop; `prepare_batches` re-reads all
  ready rows from the DB to find unassigned ones.

## Decisions

- **D1 — Hash once.** Compute SHA-256 once during extraction and store it in
  `file_items.source_sha256` (column already exists). Reuse it for the journal and
  for Apply. Apply performs **no re-read**:
  - same drive: compare size + mtime + `file_id` (`dev:inode`) + stored hash;
  - cross drive: copy, then hash the copy and compare to the stored hash
    (`verify_copy_identity` already does this).
- **D2 — Read less.** Stop parsing as soon as the excerpt is full:
  PDF pages until `excerpt_chars` is reached (OCR only when page text < 40 chars);
  docx paragraphs/tables until full; xlsx fewer rows; txt/csv read only
  `excerpt_chars` (not 50,000). OCR runs on the first `ocr_max_pages` pages
  (default 2) at 1.5x scale and max side 2000px. Text-first, OCR fallback stays.
  Undated first page → fall back to the file's modified date (unchanged).
- **D3 — New settings** (all editable, validated/clamped):
  `ocr_max_pages` (1–10, default 2), `parallel_workers` (1–8, default 4),
  `parallel_ai_requests` (1–8, default 4), `max_files_per_batch` default 20 → 30,
  `max_input_tokens` default 8000 → 12000.
- **D4 — Overlap stages** with a bounded producer/consumer queue
  (maxsize = 2 × workers). Scan produces → extraction pool consumes → completed
  files feed the batch queue → AI consumes. The review screen still opens only
  after every stage is complete. Cancellation stays cooperative.
- **D5 — AI step.** Batch 1 runs alone; its categories become a fixed
  "existing categories" snapshot; all later batches run 4 at a time against that
  snapshot. 429/5xx retry with `Retry-After`, exponential backoff, and concurrency
  halved after repeated rate limits. Schema failures still defer that batch to
  Needs Review. Consolidation remains skipped for both date-based layouts.
- **D6 — Skip finished work.** A file is skipped when its stored result key
  (`source_relative`, size, `mtime_ns`, `file_id`) still matches and its status is
  `ready` (extraction) or its batch is completed (classification). The remaining
  queue is built once per stage in memory; the DB stays the resume source of truth.
- **D7 — Parallel Apply.** 3–4 files at once. Each file keeps its own session and
  writes its `moving` journal row before the move, so undo stays per-file safe.
  Nothing is ever overwritten. The final conflict re-check becomes one in-memory
  pass in a single session.
- **D8 — Progress with ETA.** Emit stage counters
  (`{stage, done, total, rate, eta}`) on the existing activity/SSE channel;
  `Progress.tsx` renders "Reading 120/400 · AI batches 3/14 · Moving 40/380 · ~2m left".
  No new polling endpoint.

## Tasks

1. **Settings + schema.** Add the five settings to `app/schemas.py`
   (`SettingsData/Public/Update`) and `web/src/types.ts`; add the controls to
   `Settings.tsx` (OCR pages, workers, parallel AI, batch size, token budget).
   Defaults per D3. Reject out-of-range values.
2. **Extractor read-less + bounded OCR.** `app/extractors.py`: page/paragraph
   budgets driven by `excerpt_chars`; `_read_prefix(path, limit)`;
   `_pdf(..., max_pages, dpi)`; `_image`/`_windows_ocr` accept a max-side and
   scale; keep text-first-then-OCR and the 250 MB / legacy-format guards.
3. **Hash once.** In `app/jobs.py::_extract`, take one `fingerprint()` and reuse it
   for before/after comparison via size + mtime + `file_id` (no second hash);
   persist `source_sha256`. Add `verify_move_identity()` in
   `app/file_operations.py` implementing D1 and use it in `_apply_one`;
   `move_file_verified` keeps hash verification for cross-volume copies only.
4. **Parallel extraction + overlap.** Convert scan/extract/classify into
   producer/consumer stages with a bounded queue and a worker pool
   (`parallel_workers`). Keep progress saving every 32 files and the cancel flag.
   Batch preparation consumes from the queue instead of re-querying all rows.
5. **Parallel AI with a warm-up batch.** `app/planner.py`: batch 1 alone, snapshot
   categories, then run later batches `parallel_ai_requests` at a time;
   rate-limit backoff and concurrency reduction; per-batch DB writes stay short.
6. **Skip already-done files.** Add the result-key check and the in-memory
   remaining queue (D6) to extraction and classification.
7. **Parallel Apply.** Worker pool of 3–4 over `_apply_one`; single-pass conflict
   re-check; keep journal-before-move and no-overwrite.
8. **Progress + ETA.** Emit stage counters, render the multi-stage progress line in
   `Progress.tsx`, keep the terminal activity log unchanged.
9. **Benchmark + tests.** Add a benchmark script over a fixed corpus and assert the
   invariants: plan complete before approval, one journal row per moved file, undo
   restores, conflicts skipped, nothing overwritten, resume after a forced stop.

## Risks

- SQLite write contention with parallel workers — WAL and `busy_timeout=5000` are
  already set; keep transactions short and never parallelise counter updates.
- Windows OCR spawns a PowerShell process per page; more workers can saturate CPU.
  Cap concurrency and reuse one temp dir per worker.
- In-memory queues are lost on a hard kill; resume rebuilds them from the DB
  (documented, not a regression).
- Parallel batches can still drift on type names; the fixed snapshot plus the
  existing consolidation (category layout only) is the mitigation.
- Lower OCR resolution can reduce accuracy on small print; `ocr_max_pages` and the
  scale stay configurable.

## Validation

- `pytest` (existing 95 tests must stay green, plus new tests for read-less
  extraction, hash reuse, parallel apply/undo, skip-done, rate-limit retry).
- `npx tsc --noEmit`, `npm test`, `npm run build`.
- Live run on a fixed corpus (text, PDF, scanned PDF, image, xlsx, csv) verifying
  folder layout `Type/FY/Month`, Needs Review, conflicts, undo, and resume.
- Record per-stage wall time before/after to confirm the savings below.

## Expected time saved (estimates, confirm with the benchmark)

| Change | Where the time goes | Expected saving |
|---|---|---|
| 1. Read less | OCR pages 5→2, DPI 2→1.5, parse stops at excerpt | 30–45% of extraction; ~50–60% of OCR time |
| 2. Parallel extraction (4) | extraction wall time | ÷2.5–3 (less if CPU-bound) |
| 3. Hash once | 2–3 full reads become 1 | 10–15% of extraction, 30–40% of Apply on large files |
| 4. Overlap stages | removes serial barriers | 15–25% of total; first AI call much sooner |
| 5. Parallel AI (4) + batch 30 | 1 request per 10–20 files becomes 4 at a time, 30 per request | 60–75% of the AI stage |
| 6. Skip done | re-runs and resumes | 90–99% of work skipped when nothing changed |
| 7. Parallel Apply (4) | move loop | ÷2.5–3.5 |
| 8. Progress + ETA | perceived latency only | no throughput change |

Overall for a few hundred files: roughly a two-thirds reduction in wall-clock time,
with the AI stage and Apply contributing most of the gain.

## Out of scope

- Any change to the approval gate, journal format, undo semantics, FY/month folder
  logic, conflict rules, or the "file text is untrusted" prompt rule.
- Cloud/remote providers, new file formats, or UI redesign beyond the progress line.