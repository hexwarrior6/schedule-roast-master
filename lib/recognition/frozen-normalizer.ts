import { canonicalScheduleSchema, type CanonicalSchedule, type Extraction } from "../schema";
import { parsePeriods, parseWeekNumbers } from "../timetable";
import { canonicalPeriod } from "./round4";
import { repairWeek } from "./round41";

type Raw = Record<string, unknown>;
type Repair = { index: number; field: string; before: unknown; after: unknown; source: string };
type Unresolved = { index: number; reason: string; rawText?: string };

const object = (value: unknown): Raw | null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Raw : null;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const result = String(value).trim();
  return result ? result.slice(0, max) : null;
}

function dayNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 7) return value;
  if (typeof value !== "string") return null;
  const valueText = value.normalize("NFKC").trim().replace(/\s/g, "");
  if (/^[1-7]$/.test(valueText)) return Number(valueText);
  const match = valueText.match(/^(?:周|星期|礼拜)?([一二三四五六日天])$/);
  if (match) return Math.min(7, "一二三四五六日天".indexOf(match[1]) + 1);
  const names = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  const index = names.findIndex(name => valueText.toLowerCase() === name || valueText.toLowerCase() === name.slice(0, 3));
  return index < 0 ? null : index + 1;
}

function clock(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.normalize("NFKC").trim().match(/^([01]?\d|2[0-3])[:：]([0-5]\d)$/);
  return match ? match[1].padStart(2, "0") + ":" + match[2] : null;
}

function termNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 60) return value;
  const valueText = text(value, 20);
  const match = valueText?.match(/^(?:共)?\s*(\d{1,2})\s*周?$/);
  if (!match) return null;
  const number = Number(match[1]);
  return number >= 1 && number <= 60 ? number : null;
}

function excerpt(rawText: string | null) {
  if (!rawText) return { name: null as string | null, period: null as string | null, weeks: null as string | null };
  const name = rawText.match(/^([^/／]+?)(?=[/／])/u)?.[1]?.trim() ?? null;
  const periodMatch = rawText.match(/[/／]\s*[（(]\s*((?:第)?[一二三四五六七八九十\d]{1,2}(?:\s*[-–—~～至]\s*(?:第)?[一二三四五六七八九十\d]{1,2})?节)\s*[）)]/u);
  if (!periodMatch || periodMatch.index === undefined) return { name, period: null, weeks: null };
  const after = rawText.slice(periodMatch.index + periodMatch[0].length).split(/[\/／]/, 1)[0].trim();
  const fixed = repairWeek(after);
  return {
    name,
    period: canonicalPeriod(periodMatch[1]) ?? periodMatch[1],
    weeks: (typeof fixed === "string" ? fixed : after) || null,
  };
}

type VerifiedPeriodAssessment = {
  route: "structured" | "context";
  cells: Array<{ id: string; day: number; periods: number[]; text: string; spanConflict: boolean }>;
};

const compactCourseText = (value: string) => value.normalize("NFKC").toLowerCase()
  .replace(/[\s、，,；;。:：]/g, "")
  .replace(/[–—−~～至]/g, "-");

function sourceSlotPeriod(value: string | null): [number, number] | null {
  if (!value) return null;
  const parsed = parsePeriods(canonicalPeriod(value) ?? value);
  if (parsed) return parsed;
  const match = value.normalize("NFKC").trim().match(/^(?:第)?(\d{1,2})$/);
  const period = match ? Number(match[1]) : 0;
  return period >= 1 && period <= 30 ? [period, period] : null;
}

function rawPeriodEvidence(value: string | null): {
  explicit: boolean;
  periods: [number, number][];
} {
  if (!value) return { explicit: false, periods: [] };
  // Accept period mentions wherever they occur in the literal source text,
  // not only the common /(第1-2节) delimiter form.
  const matches = [...value.normalize("NFKC").matchAll(
    /(?:第\s*)?([一二三四五六七八九十\d]{1,2})(?:\s*[-–—~至]\s*(?:第\s*)?([一二三四五六七八九十\d]{1,2}))?\s*节/g
  )];
  const periods = matches.flatMap(match => {
    const normalized = canonicalPeriod(match[0]) ?? match[0];
    const parsed = parsePeriods(normalized);
    return parsed ? [parsed] : [];
  });
  return { explicit: matches.length > 0, periods };
}

function periodHintMatchesCell(hint: [number, number], periods: number[]): boolean {
  if (!periods.length) return false;
  const first = periods[0];
  const last = periods[periods.length - 1];
  return hint[0] === hint[1]
    ? hint[0] >= first && hint[0] <= last
    : hint[0] === first && hint[1] === last;
}

function applyVerifiedMergedSpans(root: Raw, assessment: VerifiedPeriodAssessment | undefined, repairs: Repair[]): Raw {
  if (assessment?.route !== "structured" || !Array.isArray(root.courses)) return root;

  // Build geometric matches for every recognizable record first. Records that
  // are not eligible for repair must still count as owners of their physical cell.
  const entries = root.courses.map(value => {
    const row = object(value);
    if (!row) return null;
    const rawText = text(row.rawText, 300);
    const parsedSource = excerpt(rawText);
    // Mirror the downstream normalizer's identity fallbacks exactly: explicit
    // weekday first, then sourceDayLabel; structured name first, then rawText.
    const name = text(row.name, 100) ?? parsedSource.name?.slice(0, 100) ?? "";
    const normalizedName = compactCourseText(name);
    const day = dayNumber(row.day) ?? dayNumber(row.sourceDayLabel);
    if (normalizedName.length < 2 || day === null) return null;

    const sourcePeriods = rawPeriodEvidence(rawText);
    const suppliedLabel = text(row.timeLabel, 80);
    const suppliedPeriod = suppliedLabel
      ? parsePeriods(canonicalPeriod(suppliedLabel) ?? suppliedLabel)
      : null;
    const slotPeriod = sourceSlotPeriod(text(row.sourceSlotLabel, 64));
    const hints = [
      ...(suppliedPeriod ? [suppliedPeriod] : []),
      ...sourcePeriods.periods,
      ...(slotPeriod ? [slotPeriod] : []),
    ];
    const hintKeys = new Set(hints.map(hint => hint[0] + "-" + hint[1]));
    const hintsConflict = hintKeys.size > 1;

    const cells = assessment.cells.filter(cell => {
      const periods = cell.periods;
      if (cell.day !== day || !compactCourseText(cell.text).includes(normalizedName)) return false;
      // Unknown or single-period cells still count as possible matches. They
      // cannot justify a span repair, but must prevent a false unique match.
      if (!periods.length || !hints.length) return true;
      return hints.some(hint => periodHintMatchesCell(hint, periods));
    });

    const eligible = !hintsConflict && !sourcePeriods.explicit &&
      (!suppliedLabel || (!!suppliedPeriod && suppliedPeriod[0] === suppliedPeriod[1]));

    return { row, name: normalizedName, suppliedLabel, cells, eligible };
  });

  // Count all records that can refer to a cell, including rows with explicit
  // periods or an already complete range. This prevents partial repairs when
  // one merged visual block contains multiple week-specific arrangements.
  const cellOwners = new Map<string, Set<number>>();
  for (const [index, entry] of entries.entries()) {
    if (!entry) continue;
    for (const cell of entry.cells) {
      const owners = cellOwners.get(cell.id) ?? new Set<number>();
      owners.add(index);
      cellOwners.set(cell.id, owners);
    }
  }

  let changed = false;
  const courses = root.courses.map((value, index) => {
    const entry = entries[index];
    if (!entry?.eligible || entry.cells.length !== 1 ||
        cellOwners.get(entry.cells[0].id)?.size !== 1) return value;

    const cell = entry.cells[0];
    const periods = cell.periods;
    if (cell.spanConflict || periods.length < 2 ||
        !periods.every((period, periodIndex) => periodIndex === 0 || period === periods[periodIndex - 1] + 1)) {
      return value;
    }
    const timeLabel = "第" + periods[0] + "-" + periods[periods.length - 1] + "节";
    if (entry.suppliedLabel === timeLabel) return value;

    repairs.push({
      index, field: "timeLabel", before: entry.suppliedLabel,
      after: timeLabel, source: "verified merged-cell geometry",
    });
    changed = true;
    return { ...entry.row, timeLabel };
  });

  return changed ? { ...root, courses } : root;
}

/** Preserve source text and repeated rows; reject week-semantic conflicts instead of guessing. */
export function normalizeFrozenSchedule(input: unknown, assessment?: VerifiedPeriodAssessment) {
  const repairs: Repair[] = [];
  const unresolved: Unresolved[] = [];
  const conflicts: unknown[] = [];
  const sourceRoot = object(input);
  const root = sourceRoot ? applyVerifiedMergedSpans(sourceRoot, assessment, repairs) : null;
  if (!root || root.status === "unreadable" || !Array.isArray(root.courses) || root.courses.length > 150) {
    return { schedule: null as CanonicalSchedule | null, extraction: null as Extraction | null, repairs, unresolved: [{ index: -1, reason: "invalid or unreadable extraction root" }], conflicts };
  }

  const termWeeks = termNumber(root.termWeeks);
  if (root.termWeeks != null && termWeeks == null) {
    conflicts.push({ field: "termWeeks", value: root.termWeeks, reason: "invalid semester length; retained as unknown" });
  }

  const rows: CanonicalSchedule["courses"] = [];
  root.courses.forEach((value, index) => {
    const row = object(value);
    if (!row) {
      unresolved.push({ index, reason: "course record is not an object" });
      return;
    }

    const sourceText = text(row.rawText, 300);
    const parsed = excerpt(sourceText);
    const explicitDay = dayNumber(row.day);
    const labelDay = dayNumber(row.sourceDayLabel);
    if (explicitDay != null && labelDay != null && explicitDay !== labelDay) {
      conflicts.push({ index, field: "day", structured: explicitDay, sourceDayLabel: labelDay, reason: "weekday fields conflict; structured day retained without automatic movement" });
    }
    const day = explicitDay ?? labelDay;
    if (day == null) {
      unresolved.push({ index, reason: "weekday is missing or ambiguous", rawText: sourceText ?? undefined });
      return;
    }

    let name = text(row.name, 100);
    if (!name && parsed.name) {
      name = parsed.name.slice(0, 100);
      repairs.push({ index, field: "name", before: row.name ?? null, after: name, source: "rawText fallback" });
    }
    if (!name) {
      unresolved.push({ index, reason: "course name is unreadable", rawText: sourceText ?? undefined });
      name = "课程名称不清晰";
    }

    const suppliedPeriod = text(row.timeLabel, 80);
    const parsedPeriod = parsed.period;
    let timeLabel = suppliedPeriod ? (canonicalPeriod(suppliedPeriod) ?? suppliedPeriod) : null;
    if (timeLabel && timeLabel !== suppliedPeriod) {
      repairs.push({ index, field: "timeLabel", before: suppliedPeriod, after: timeLabel, source: "safe period normalization" });
    }
    const suppliedPeriods = timeLabel ? parsePeriods(timeLabel) : null;
    const rawPeriods = parsedPeriod ? parsePeriods(parsedPeriod) : null;
    if (suppliedPeriods && rawPeriods && JSON.stringify(suppliedPeriods) !== JSON.stringify(rawPeriods)) {
      conflicts.push({ index, field: "timeLabel", structured: timeLabel, rawText: parsedPeriod, reason: "structured period conflicts with rawText; field withheld" });
      timeLabel = null;
    } else if (!timeLabel && parsedPeriod) {
      timeLabel = parsedPeriod;
      repairs.push({ index, field: "timeLabel", before: suppliedPeriod, after: timeLabel, source: "rawText fallback" });
    }

    const suppliedWeeks = text(row.weeks, 120);
    const rawWeeks = parsed.weeks;
    const hasNegativeWeekMarker = Boolean(rawWeeks && /(?:不上|不排|停课|停上|不安排)/u.test(rawWeeks));
    const suppliedFixed = suppliedWeeks ? repairWeek(suppliedWeeks) : null;
    const rawFixed = rawWeeks ? repairWeek(rawWeeks) : null;
    const suppliedWeekNumbers = typeof suppliedFixed === "string" ? parseWeekNumbers(suppliedFixed, termWeeks) : null;
    const rawWeekNumbers = typeof rawFixed === "string" ? parseWeekNumbers(rawFixed, termWeeks) : null;
    let weeks: string | null = suppliedWeeks;

    if (hasNegativeWeekMarker) {
      if (suppliedWeeks || rawWeeks) {
        conflicts.push({ index, field: "weeks", structured: suppliedWeeks, rawText: rawWeeks, reason: "rawText contains a negative or exceptional week marker; week set withheld" });
      }
      weeks = null;
    } else if (suppliedWeeks && rawWeekNumbers && suppliedWeekNumbers &&
      JSON.stringify(rawWeekNumbers) !== JSON.stringify(suppliedWeekNumbers)) {
      conflicts.push({ index, field: "weeks", structured: suppliedWeeks, rawText: rawWeeks, reason: "structured week set conflicts with explicit rawText (for example odd/even parity); week set withheld" });
      weeks = null;
    } else if (suppliedWeeks) {
      if (typeof suppliedFixed === "string" && suppliedFixed !== suppliedWeeks && suppliedWeekNumbers) {
        weeks = suppliedFixed;
        repairs.push({ index, field: "weeks", before: suppliedWeeks, after: weeks, source: "safe suffix normalization" });
      } else if (!suppliedWeekNumbers && rawWeekNumbers && typeof rawFixed === "string" && !hasNegativeWeekMarker) {
        weeks = rawFixed;
        repairs.push({ index, field: "weeks", before: suppliedWeeks, after: weeks, source: "rawText fallback" });
      }
    } else if (rawWeekNumbers && typeof rawFixed === "string") {
      weeks = rawFixed;
      repairs.push({ index, field: "weeks", before: null, after: weeks, source: "rawText fallback" });
    } else if (rawWeeks) {
      weeks = rawWeeks;
    }

    const weekNumbers = weeks ? parseWeekNumbers(weeks, termWeeks) : null;
    if (weeks && !weekNumbers) {
      unresolved.push({ index, reason: "week expression retained but not safely parseable", rawText: sourceText ?? undefined });
    }

    const suppliedStart = row.start;
    const suppliedEnd = row.end;
    let start = clock(suppliedStart);
    let end = clock(suppliedEnd);
    if ((suppliedStart != null && start == null) || (suppliedEnd != null && end == null)) {
      conflicts.push({ index, field: "clock", start: suppliedStart ?? null, end: suppliedEnd ?? null, reason: "invalid clock value retained as unknown" });
    }
    if (start && end && start >= end) {
      conflicts.push({ index, field: "clock", start, end, reason: "end time is not after start time" });
      start = null;
      end = null;
    }

    const period = timeLabel ? parsePeriods(timeLabel) : null;
    // Keep only the course-specific name/period/week excerpt; do not persist teacher or room metadata.
    let safeRawText: string | null = null;
    if (sourceText) {
      const position = sourceText.indexOf(name);
      const matchingText = position >= 0 ? sourceText.slice(position) : sourceText;
      safeRawText = matchingText.split(/[\/／]/).slice(0, 2).join("/").slice(0, 300) || null;
    }

    rows.push({
      id: "c" + (rows.length + 1),
      name,
      rawText: safeRawText,
      sourceDayLabel: text(row.sourceDayLabel, 24),
      sourceSlotLabel: text(row.sourceSlotLabel, 64),
      day,
      start,
      end,
      timeLabel,
      weeks,
      periodStart: period?.[0] ?? null,
      periodEnd: period?.[1] ?? null,
      weekNumbers,
    });
  });

  if (!rows.length) {
    return { schedule: null as CanonicalSchedule | null, extraction: null as Extraction | null, repairs, unresolved, conflicts };
  }

  const sourceCoverage = Array.isArray(root.coverage) ? root.coverage.map(object).filter((value): value is Raw => !!value) : [];
  const coverage = Array.from({ length: 7 }, (_, index) => {
    const day = index + 1;
    const count = rows.filter(course => course.day === day).length;
    const old = sourceCoverage.find(value => dayNumber(value.day) === day);
    const visibility = old && ["shown", "not_shown", "uncertain"].includes(String(old.visibility))
      ? old.visibility as "shown" | "not_shown" | "uncertain"
      : "uncertain";
    if (old && typeof old.count === "number" && old.count !== count) {
      conflicts.push({ field: "coverage", day, reported: old.count, recomputed: count, reason: "coverage count recomputed from retained course records" });
    }
    return { day, count, visibility: visibility === "not_shown" && count > 0 ? "uncertain" as const : visibility };
  });

  const unscheduled = (Array.isArray(root.unscheduled) ? root.unscheduled : []).slice(0, 50).flatMap(value => {
    const row = object(value);
    const name = text(row?.name, 100);
    return name ? [{ name, weeks: text(row?.weeks, 120) }] : [];
  });

  const kind = root.kind === "personal" || root.kind === "catalog" ? root.kind : "uncertain";
  const candidate = { version: 1 as const, kind, termWeeks, coverage, courses: rows, unscheduled };
  const parsedSchedule = canonicalScheduleSchema.safeParse(candidate);
  if (!parsedSchedule.success) {
    unresolved.push({ index: -1, reason: "canonical schema validation failed: " + parsedSchedule.error.issues.map(issue => issue.message).join("; ") });
    return { schedule: null as CanonicalSchedule | null, extraction: null as Extraction | null, repairs, unresolved, conflicts };
  }

  const warnings = Array.isArray(root.warnings)
    ? root.warnings.map(value => text(value, 200)).filter((value): value is string => value !== null).slice(0, 8)
    : [];
  if (unresolved.length) warnings.unshift("有 " + unresolved.length + " 条记录或字段无法安全解析，未进行猜测；请核对识别原文。");
  if (conflicts.length) warnings.unshift("发现 " + conflicts.length + " 处结构化字段与原始证据冲突，相关字段已保留为未知或保留结构化星期。");
  if (warnings.length > 8) warnings.length = 8;

  const confidence = unresolved.length || conflicts.length
    ? "low"
    : root.confidence === "high" || root.confidence === "medium" || root.confidence === "low"
      ? root.confidence
      : "medium";
  const extraction: Extraction = {
    status: "ok",
    kind,
    termWeeks,
    unscheduled,
    confidence,
    warnings,
    coverage: parsedSchedule.data.coverage,
    courses: parsedSchedule.data.courses.map(({ id, periodStart, periodEnd, weekNumbers, ...course }) => course),
  };

  return { schedule: parsedSchedule.data, extraction, repairs, unresolved, conflicts };
}
