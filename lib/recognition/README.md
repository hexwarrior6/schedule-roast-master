# Recognition Core

This directory contains shared recognition logic and schemas used by the production pipeline. Some modules retain their historical round numbers because later frozen production components still depend on their tested normalization helpers.

## Production dependency path

- `app/api/analyze/route.ts` calls `frozen-v22.ts` and `frozen-normalizer.ts`.
- `frozen-v22.ts` uses the reliability assessment from `round51.ts` and the shared OCR/layout/topology schemas.
- `frozen-normalizer.ts` uses `canonicalPeriod` from `round4.ts` and `repairWeek` from `round41.ts`.
- `round41.ts` depends on the conservative evidence and layout helpers in `round2.ts`, `round3.ts`, and `round4.ts`.
- `round2-types.ts`, `round4-types.ts`, `round5-types.ts`, and `round51-types.ts` contain types or schemas shared with the frozen production flow.

These modules are intentionally kept here. Do not delete or relocate them based only on their round-number filenames.

## Research-only code

The standalone Round 5 topology normalizer and Round 5.2 B0/B1/B2 comparison implementations, their tests, and their experiment-only result types are archived under `research/recognition-lab/`. They are not imported by the production analysis route.

Tests for shared production modules remain next to the modules they protect.
