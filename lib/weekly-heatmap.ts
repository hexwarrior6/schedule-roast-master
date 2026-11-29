import type { CanonicalSchedule } from "./schema";

type PlotCourse = CanonicalSchedule["courses"][number];
type PlotRow = { key: string; label: string; start: number; end: number };
type PlotCell = {
  day: number;
  rowKey: string;
  courses: PlotCourse[];
  courseCount: number;
  peakConcurrent: number;
};
export type WeeklyHeatmap = {
  mode: "period" | "time" | "empty";
  rows: PlotRow[];
  cells: PlotCell[];
  unplaced: PlotCourse[];
  maxConcurrent: number;
};

function clockMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function activeInWeek(course: PlotCourse, week: number) {
  // Unknown week ranges remain visible as possible arrangements instead of disappearing.
  return course.weekNumbers === null || course.weekNumbers.includes(week);
}

function peakClockConcurrency(courses: PlotCourse[], row: PlotRow) {
  const events: Array<{ time: number; delta: number }> = [];
  for (const course of courses) {
    if (!course.start || !course.end) continue;
    const start = Math.max(clockMinutes(course.start), row.start);
    const end = Math.min(clockMinutes(course.end), row.end);
    if (start >= end) continue;
    events.push({ time: start, delta: 1 }, { time: end, delta: -1 });
  }
  // Half-open intervals: process endings before starts at the same minute.
  events.sort((a, b) => a.time - b.time || a.delta - b.delta);
  let active = 0;
  let peak = 0;
  for (const event of events) {
    active += event.delta;
    peak = Math.max(peak, active);
  }
  return peak;
}

export function buildWeeklyHeatmap(schedule: CanonicalSchedule): WeeklyHeatmap {
  const courses = schedule.courses;
  const periodCourses = courses.filter(
    course => course.periodStart !== null && course.periodEnd !== null
  );
  const clockCourses = courses.filter(course => course.start !== null && course.end !== null);

  const mode: WeeklyHeatmap["mode"] = periodCourses.length
    ? "period"
    : clockCourses.length
      ? "time"
      : "empty";

  let rows: PlotRow[] = [];
  let placed: PlotCourse[] = [];
  let unplaced: PlotCourse[] = [];

  if (mode === "period") {
    const first = Math.min(...periodCourses.map(course => course.periodStart!));
    const last = Math.max(...periodCourses.map(course => course.periodEnd!));
    rows = Array.from({ length: last - first + 1 }, (_, index) => {
      const period = first + index;
      return { key: "period-" + period, label: String(period).padStart(2, "0"), start: period, end: period };
    });
    placed = periodCourses;
    unplaced = courses.filter(course => course.periodStart === null || course.periodEnd === null);
  } else if (mode === "time") {
    const first = Math.floor(Math.min(...clockCourses.map(course => clockMinutes(course.start!))) / 60) * 60;
    const last = Math.ceil(Math.max(...clockCourses.map(course => clockMinutes(course.end!))) / 60) * 60;
    const safeLast = Math.max(first + 60, last);
    rows = Array.from({ length: Math.min(24, (safeLast - first) / 60) }, (_, index) => {
      const start = first + index * 60;
      const hour = String(Math.floor(start / 60)).padStart(2, "0");
      return { key: "time-" + start, label: hour + ":00", start, end: start + 60 };
    });
    placed = clockCourses;
    unplaced = courses.filter(course => course.start === null || course.end === null);
  } else {
    unplaced = courses;
  }

  const knownWeeks = [...new Set(placed.flatMap(course => course.weekNumbers ?? []))];
  const weeks = schedule.termWeeks
    ? Array.from({ length: schedule.termWeeks }, (_, index) => index + 1)
    : knownWeeks.length
      ? knownWeeks
      : [0];

  const cells: PlotCell[] = [];
  for (const row of rows) {
    for (let day = 1; day <= 7; day++) {
      const matching = placed.filter(course => {
        if (course.day !== day) return false;
        if (mode === "period") {
          return course.periodStart! <= row.start && course.periodEnd! >= row.start;
        }
        return clockMinutes(course.start!) < row.end && clockMinutes(course.end!) > row.start;
      });
      const peakConcurrent = Math.max(
        0,
        ...weeks.map(week => {
          const activeThisWeek = matching.filter(course => activeInWeek(course, week));
          return mode === "time"
            ? peakClockConcurrency(activeThisWeek, row)
            : activeThisWeek.length;
        })
      );
      cells.push({
        day,
        rowKey: row.key,
        courses: matching,
        courseCount: matching.length,
        peakConcurrent,
      });
    }
  }

  return {
    mode,
    rows,
    cells,
    unplaced,
    maxConcurrent: Math.max(0, ...cells.map(cell => cell.peakConcurrent)),
  };
}
