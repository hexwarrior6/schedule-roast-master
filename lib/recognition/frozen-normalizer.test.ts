import { describe, expect, it } from "vitest";
import { normalizeFrozenSchedule } from "./frozen-normalizer";

function root(courses: unknown[]) {
  return {
    status: "ok",
    kind: "personal",
    termWeeks: 16,
    confidence: "medium",
    warnings: [],
    unscheduled: [],
    coverage: Array.from({ length: 7 }, (_, index) => ({
      day: index + 1,
      visibility: "uncertain",
      count: courses.filter(value =>
        value !== null && typeof value === "object" &&
        (value as { day?: unknown }).day === index + 1
      ).length,
    })),
    courses,
  };
}

describe("frozen lossless normalizer", () => {
  it("preserves an explicit period written as plain source text", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "高等数学",
      day: 1,
      timeLabel: "第1节",
      weeks: "1-16周",
      rawText: "高等数学 第1节",
    }]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [1, 2], text: "高等数学", spanConflict: false }],
    });
    expect(result.schedule?.courses[0].timeLabel).toBe("第1节");
    expect(result.repairs).toHaveLength(0);
  });

  it("counts already-complete and explicit-period records as cell owners", () => {
    const result = normalizeFrozenSchedule(root([
      {
        name: "高等数学",
        day: 1,
        timeLabel: "第1节",
        weeks: "1-8周",
        rawText: "高等数学",
      },
      {
        name: "高等数学",
        day: 1,
        timeLabel: "第1-2节",
        weeks: "9-16周",
        rawText: "高等数学 第1-2节",
      },
    ]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [1, 2], text: "高等数学", spanConflict: false }],
    });

    expect(result.schedule?.courses).toHaveLength(2);
    expect(result.schedule?.courses[0].timeLabel).toBe("第1节");
    expect(result.schedule?.courses[1].timeLabel).toBe("第1-2节");
    expect(result.repairs).toHaveLength(0);
  });

  it("uses a unique verified merged cell to restore the full period span", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "妇产科学",
      day: 1,
      timeLabel: "第1节",
      sourceSlotLabel: "第1节",
      weeks: "1-16周",
      rawText: "妇产科学",
    }]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [1, 2], text: "妇产科学", spanConflict: false }],
    });
    expect(result.schedule?.courses).toHaveLength(1);
    expect(result.schedule?.courses[0].timeLabel).toBe("第1-2节");
    expect(result.schedule?.courses[0].periodStart).toBe(1);
    expect(result.schedule?.courses[0].periodEnd).toBe(2);
    expect(result.repairs.some(repair => repair.source === "verified merged-cell geometry")).toBe(true);
  });

  it("does not overwrite an explicit raw-text period or ambiguous geometry", () => {
    const explicit = normalizeFrozenSchedule(root([{
      name: "妇产科学", day: 1, timeLabel: "第1节", weeks: "1-16周",
      rawText: "妇产科学/(第1节)1-16周",
    }]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [1, 2], text: "妇产科学", spanConflict: false }],
    });
    expect(explicit.schedule?.courses[0].timeLabel).toBe("第1节");

    const ambiguous = normalizeFrozenSchedule(root([{
      name: "妇产科学", day: 1, timeLabel: "第1节", weeks: "1-16周", rawText: "妇产科学",
    }]), {
      route: "structured",
      cells: [
        { id: "G1", day: 1, periods: [1, 2], text: "妇产科学", spanConflict: false },
        { id: "G2", day: 1, periods: [1, 2], text: "妇产科学", spanConflict: false },
      ],
    });
    expect(ambiguous.schedule?.courses[0].timeLabel).toBe("第1节");
  });

  it("counts single-period cells when checking match ambiguity", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "高等数学",
      day: 1,
      timeLabel: null,
      weeks: "1-16周",
      rawText: "高等数学",
    }]), {
      route: "structured",
      cells: [
        { id: "G1", day: 1, periods: [1], text: "高等数学", spanConflict: false },
        { id: "G2", day: 1, periods: [3, 4], text: "高等数学", spanConflict: false },
      ],
    });
    expect(result.schedule?.courses[0].timeLabel).toBeNull();
    expect(result.repairs).toHaveLength(0);
  });

  it("does not infer a merged span from a unique single-period cell", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "高等数学",
      day: 1,
      timeLabel: null,
      weeks: "1-16周",
      rawText: "高等数学",
    }]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [1], text: "高等数学", spanConflict: false }],
    });
    expect(result.schedule?.courses[0].timeLabel).toBeNull();
    expect(result.repairs).toHaveLength(0);
  });

  it("does not repair when structured and source-slot period hints conflict", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "高等数学",
      day: 1,
      timeLabel: "第1节",
      sourceSlotLabel: "第3节",
      weeks: "1-16周",
      rawText: "高等数学",
    }]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [3, 4], text: "高等数学", spanConflict: false }],
    });
    expect(result.schedule?.courses[0].timeLabel).toBe("第1节");
    expect(result.repairs).toHaveLength(0);
  });

  it("counts sourceDayLabel fallback records as cell owners", () => {
    const result = normalizeFrozenSchedule(root([
      {
        name: "高等数学",
        day: 1,
        timeLabel: "第1节",
        weeks: "1-8周",
        rawText: "高等数学",
      },
      {
        name: "高等数学",
        day: null,
        sourceDayLabel: "周一",
        timeLabel: "第1-2节",
        weeks: "9-16周",
        rawText: "高等数学",
      },
    ]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [1, 2], text: "高等数学", spanConflict: false }],
    });

    expect(result.schedule?.courses).toHaveLength(2);
    expect(result.schedule?.courses[0].day).toBe(1);
    expect(result.schedule?.courses[0].timeLabel).toBe("第1节");
    expect(result.schedule?.courses[1].day).toBe(1);
    expect(result.schedule?.courses[1].timeLabel).toBe("第1-2节");
    expect(result.repairs).toHaveLength(0);
  });

  it("counts rawText name fallback records as cell owners", () => {
    const result = normalizeFrozenSchedule(root([
      {
        name: "高等数学",
        day: 1,
        timeLabel: "第1节",
        weeks: "1-8周",
        rawText: "高等数学",
      },
      {
        name: null,
        day: 1,
        timeLabel: "第1-2节",
        weeks: "9-16周",
        rawText: "高等数学/(第1-2节)9-16周",
      },
    ]), {
      route: "structured",
      cells: [{ id: "G1", day: 1, periods: [1, 2], text: "高等数学", spanConflict: false }],
    });

    expect(result.schedule?.courses).toHaveLength(2);
    expect(result.schedule?.courses[0].timeLabel).toBe("第1节");
    expect(result.schedule?.courses[1].name).toBe("高等数学");
    expect(result.schedule?.courses[1].timeLabel).toBe("第1-2节");
    expect(result.repairs).toEqual([
      expect.objectContaining({
        index: 1,
        field: "name",
        after: "高等数学",
        source: "rawText fallback",
      }),
    ]);
    expect(result.repairs.some(repair => repair.source === "verified merged-cell geometry")).toBe(false);
  });

  it("withholds parity conflicts rather than treating them as all weeks", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "概率论",
      day: 1,
      timeLabel: "第1-2节",
      weeks: "1-16周",
      rawText: "概率论/(第1-2节)1-16周(单周)/教学楼A101/张老师",
    }]));
    expect(result.schedule?.courses[0].weeks).toBeNull();
    expect(result.schedule?.courses[0].weekNumbers).toBeNull();
    expect(result.conflicts.some(value => (value as { field?: string }).field === "weeks")).toBe(true);
  });

  it("keeps a correctly represented odd-week expression", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "概率论",
      day: 1,
      timeLabel: "第1-2节",
      weeks: "1-16周(单周)",
      rawText: "概率论/(第1-2节)1-16周(单周)/教学楼A101/张老师",
    }]));
    expect(result.schedule?.courses[0].weekNumbers).toEqual([1, 3, 5, 7, 9, 11, 13, 15]);
    expect(result.schedule?.courses[0].rawText).toBe("概率论/(第1-2节)1-16周(单周)");
    expect(result.schedule?.courses[0].rawText).not.toContain("张老师");
    expect(result.conflicts).toHaveLength(0);
  });

  it("does not convert a negative week marker into a normal week range", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "课程甲",
      day: 2,
      timeLabel: "第3-4节",
      weeks: "1-15周",
      rawText: "课程甲/(第3-4节)1-15周不上/教学楼B203/王老师",
    }]));
    expect(result.schedule?.courses[0].weeks).toBeNull();
    expect(result.schedule?.courses[0].weekNumbers).toBeNull();
    expect(result.conflicts.some(value => (value as { field?: string }).field === "weeks")).toBe(true);
  });

  it("recovers missing fields only from explicit raw text", () => {
    const result = normalizeFrozenSchedule(root([{
      name: "课程乙_02",
      day: 3,
      timeLabel: null,
      weeks: null,
      rawText: "课程乙_02/(3-4节)1-3周,5-12周/教学楼A101/老师",
    }]));
    expect(result.schedule?.courses[0].name).toBe("课程乙_02");
    expect(result.schedule?.courses[0].timeLabel).toBe("第3-4节");
    expect(result.schedule?.courses[0].weeks).toBe("1-3周,5-12周");
  });

  it("preserves duplicate records and does not infer missing weekdays", () => {
    const row = { name: "重复课程", day: 1, timeLabel: "第1-2节", weeks: "1-8周", rawText: null };
    const result = normalizeFrozenSchedule(root([row, row, {
      name: "未定位实践",
      day: null,
      timeLabel: null,
      weeks: "14-16周",
      rawText: "未定位实践/14-16周",
    }]));
    expect(result.schedule?.courses).toHaveLength(2);
    expect(result.unresolved).toHaveLength(1);
    expect(result.extraction?.warnings.some(value => value.includes("未进行猜测"))).toBe(true);
  });
});
