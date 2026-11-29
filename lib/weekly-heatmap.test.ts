import { describe, expect, it } from "vitest";
import type { CanonicalSchedule } from "./schema";
import { buildWeeklyHeatmap } from "./weekly-heatmap";

type PlotCourse = CanonicalSchedule["courses"][number];
const course = (
  id: string,
  name: string,
  day: number,
  periodStart: number | null,
  periodEnd: number | null,
  weekNumbers: number[] | null,
  start: string | null = null,
  end: string | null = null
): PlotCourse => ({
  id, name, day, periodStart, periodEnd, weekNumbers,
  start, end, timeLabel: null, weeks: null,
});

function schedule(courses: PlotCourse[], termWeeks: number | null = 4): CanonicalSchedule {
  return {
    version: 1,
    kind: "personal",
    termWeeks,
    coverage: Array.from({ length: 7 }, (_, index) => ({
      day: index + 1,
      visibility: "shown",
      count: courses.filter(item => item.day === index + 1).length,
    })),
    courses,
    unscheduled: [],
  };
}

describe("weekly heatmap", () => {
  it("shows one merged course in every covered period without duplicating the course record", () => {
    const scheduleWithMergedCourse = schedule([
      course("monday-obgyn", "妇产科学", 1, 1, 2, [1, 2, 3, 4]),
    ]);
    const model = buildWeeklyHeatmap(scheduleWithMergedCourse);
    const first = model.cells.find(cell => cell.day === 1 && cell.rowKey === "period-1");
    const second = model.cells.find(cell => cell.day === 1 && cell.rowKey === "period-2");
    expect(scheduleWithMergedCourse.courses).toHaveLength(1);
    expect(first?.courses.map(item => item.name)).toEqual(["妇产科学"]);
    expect(second?.courses.map(item => item.name)).toEqual(["妇产科学"]);
    expect(first?.courseCount).toBe(1);
    expect(second?.courseCount).toBe(1);
  });

  it("shows course points while heat intensity counts same-week overlap only", () => {
    const model = buildWeeklyHeatmap(schedule([
      course("a", "单周课", 1, 1, 1, [1]),
      course("b", "双周课", 1, 1, 1, [2]),
      course("c", "每周课", 1, 1, 1, [1, 2, 3, 4]),
      course("d", "周二课程", 2, 2, 3, [1, 2, 3, 4]),
    ]));
    const monday = model.cells.find(cell => cell.day === 1 && cell.rowKey === "period-1");
    const tuesday = model.cells.find(cell => cell.day === 2 && cell.rowKey === "period-2");
    expect(model.mode).toBe("period");
    expect(monday?.courseCount).toBe(3);
    expect(monday?.peakConcurrent).toBe(2);
    expect(tuesday?.courseCount).toBe(1);
    expect(tuesday?.peakConcurrent).toBe(1);
  });

  it("keeps clock-only courses on a time axis when period labels are absent", () => {
    const model = buildWeeklyHeatmap(schedule([
      course("a", "早课", 1, null, null, [1, 2], "08:30", "10:00"),
      course("b", "上午课", 2, null, null, [1, 2], "09:00", "11:00"),
    ]));
    expect(model.mode).toBe("time");
    expect(model.rows.map(row => row.label)).toEqual(["08:00", "09:00", "10:00"]);
    expect(model.cells.find(cell => cell.day === 1 && cell.rowKey === "time-480")?.courseCount).toBe(1);
    expect(model.cells.find(cell => cell.day === 1 && cell.rowKey === "time-540")?.courseCount).toBe(1);
    expect(model.cells.find(cell => cell.day === 2 && cell.rowKey === "time-600")?.courseCount).toBe(1);
  });


  it("calculates true clock-time overlap within an hourly heat bucket", () => {
    const sequential = buildWeeklyHeatmap(schedule([
      course("a", "第一门", 1, null, null, [1], "09:00", "09:20"),
      course("b", "第二门", 1, null, null, [1], "09:30", "09:50"),
    ]));
    const overlapping = buildWeeklyHeatmap(schedule([
      course("a", "第一门", 1, null, null, [1], "09:00", "09:40"),
      course("b", "第二门", 1, null, null, [1], "09:30", "09:50"),
    ]));
    const touching = buildWeeklyHeatmap(schedule([
      course("a", "第一门", 1, null, null, [1], "09:00", "09:30"),
      course("b", "第二门", 1, null, null, [1], "09:30", "10:00"),
    ]));
    const cell = (model: typeof sequential) =>
      model.cells.find(item => item.day === 1 && item.rowKey === "time-540");
    expect(cell(sequential)?.courseCount).toBe(2);
    expect(cell(sequential)?.peakConcurrent).toBe(1);
    expect(cell(overlapping)?.peakConcurrent).toBe(2);
    expect(cell(touching)?.peakConcurrent).toBe(1);
  });

  it("lists courses without a usable position separately instead of inventing one", () => {
    const model = buildWeeklyHeatmap(schedule([
      course("a", "有节次", 1, 1, 2, [1, 2]),
      course("b", "时间待定位", 2, null, null, null),
    ]));
    expect(model.mode).toBe("period");
    expect(model.unplaced.map(item => item.name)).toEqual(["时间待定位"]);
  });

  it("returns a useful empty model when no course has a usable time or period", () => {
    const model = buildWeeklyHeatmap(schedule([
      course("a", "待安排课程", 3, null, null, null),
    ]));
    expect(model.mode).toBe("empty");
    expect(model.rows).toHaveLength(0);
    expect(model.unplaced).toHaveLength(1);
  });
});
