# Recognition Lab Archive

This directory preserves the source code from the OCR and timetable-recognition experiments. It is an archive, not an active Next.js route tree.

The production application is kept separate under `app/`. The archived pages and API handlers below are no longer exposed as public application routes and are not included in the Next.js route manifest.

## Contents

- `pages/`: historical browser-based experiment interfaces, grouped by round.
- `api/`: preview-only API handlers corresponding to those interfaces. They retain their production-environment guards.
- `algorithms/`: experimental Round 5 and Round 5.2 post-processing implementations.
- `types/`: experiment-specific result types that are not part of the production contract.
- `tests/`: regression tests for the archived algorithms.
- `shared/lab.module.css`: shared styles for the historical experiment pages.

The Python OCR implementation used by production is not archived here. It lives in `ocr_engine/` and is called by the Vercel Python Function at `api/ocr.py`.

## Restoring an experiment locally

To temporarily restore an experiment as a Next.js route, copy its page into the matching `app/` route directory and its API handler into the matching `app/api/` route directory. Keep the shared stylesheet and archived algorithms/types in place; their imports already point to this archive.

For example, Round 5.2 can be restored by copying:

- `pages/round-5-2/page.tsx` to `app/recognition-lab-52/page.tsx`
- `api/round-5-2/route.ts` to `app/api/recognition-lab-52/route.ts`

The historical API handlers intentionally reject requests in the Vercel production environment. Use a local or Preview deployment and configure the access code and model environment variables as required.

Do not move these pages back into `app/` as part of ordinary product development. Keep production routes and research tooling separate.
