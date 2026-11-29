import type { CanonicalSchedule, Report } from "./schema";
import { summarizeTimetable } from "./timetable";
import { qualityOf } from "./quality";

type Key = Report["reviews"][number]["key"];
type Metric = { score: number; fact: string };
const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const dayName = (day: number) => "周" + "一二三四五六日"[day - 1];

/** Entertainment-first rubric: incomplete optional details receive a neutral estimate. */
export function scoreTimetable(schedule: CanonicalSchedule) {
  const summary = summarizeTimetable(schedule);
  const quality = qualityOf(schedule);
  const courses = schedule.courses;
  const total = Math.max(1, courses.length);
  const distinctCourseNames = new Set(courses.map(course => course.name)).size;
  const weeklyPeakForDay = (day: number) => Math.max(
    0,
    ...summary.weekly.map(week => week.days.find(item => item.day === day)?.occurrences ?? 0)
  );
  const unknownWeekCountForDay = (day: number) =>
    courses.filter(course => course.day === day && course.weekNumbers === null).length;
  const daily = Array.from({ length: 7 }, (_, index) => {
    const day = index + 1;
    // Known week ranges are expanded into actual per-week occurrences.
    // Unknown-week rows remain a separate estimate; do not assume they overlap
    // with every known course on that weekday.
    const count = Math.max(weeklyPeakForDay(day), unknownWeekCountForDay(day));
    return { day, label: dayName(day), count };
  });
  const activeDays = daily.filter(day => day.count > 0);
  const busiest = daily.reduce((best, day) => day.count > best.count ? day : best, daily[0]);
  const maxDaily = busiest.count;
  const averageDaily = activeDays.length
    ? activeDays.reduce((sum, day) => sum + day.count, 0) / activeDays.length
    : 0;

  // If exact clock time is absent, period 1–2 is treated as the 8 AM block.
  const earlyCourses = courses.filter(course =>
    course.start !== null
      ? course.start < "09:00"
      : course.periodStart !== null && course.periodStart <= 2
  );
  const earlyCount = earlyCourses.length;
  const irregularCount = courses.filter(course => {
    const weeks = course.weekNumbers;
    return weeks !== null && (
      weeks.length === 1 ||
      weeks.some((week, index) => index > 0 && week !== weeks[index - 1] + 1)
    );
  }).length;

  const activeWeeks = summary.weekly.filter(week => week.knownOccurrences > 0);
  const peakWeeklyCount = activeWeeks.length ? Math.max(...activeWeeks.map(week => week.knownOccurrences)) : 0;
  const lightWeeklyCount = activeWeeks.length ? Math.min(...activeWeeks.map(week => week.knownOccurrences)) : 0;
  const peakWeeks = activeWeeks.filter(week => week.knownOccurrences === peakWeeklyCount).map(week => week.week);
  const weeklyRuns = activeWeeks.flatMap(week => week.days.map(day => day.longestKnownConsecutivePeriods));
  const individualRuns = courses.map(course =>
    course.periodStart !== null && course.periodEnd !== null
      ? course.periodEnd - course.periodStart + 1
      : 0
  );
  const longestRun = Math.max(0, ...weeklyRuns, ...individualRuns);

  const occupiedByDay = new Map<number, Set<number>>();
  for (const course of courses) {
    if (course.periodStart === null || course.periodEnd === null) continue;
    const periods = occupiedByDay.get(course.day) ?? new Set<number>();
    for (let period = course.periodStart; period <= course.periodEnd; period++) periods.add(period);
    occupiedByDay.set(course.day, periods);
  }
  const maxPeriods = Math.max(0, ...[...occupiedByDay.values()].map(periods => periods.size));
  const knownWeekendPeak = Math.max(
    0,
    ...summary.weekly.map(week =>
      week.days.filter(day => day.day >= 6).reduce((sum, day) => sum + day.occurrences, 0)
    )
  );
  const unknownWeekendCount = courses.filter(course => course.day >= 6 && course.weekNumbers === null).length;
  const weekendCount = Math.max(knownWeekendPeak, unknownWeekendCount);
  const weekendWeeks = activeWeeks.filter(week => week.days.some(day => day.day >= 6 && day.occurrences > 0)).map(week => week.week);

  const weeksScore = clamp(100 - 60 * irregularCount / total);
  const earlyScore = clamp(100 - 80 * earlyCount / total);
  const distributionScore = clamp(100 - 10 * Math.max(0, maxDaily - averageDaily) - 6 * Math.max(0, maxDaily - 2));
  const enduranceScore = longestRun
    ? clamp(100 - 10 * longestRun - 4 * Math.max(0, maxDaily - 2))
    : clamp(92 - 8 * Math.max(0, maxDaily - 2));
  const memoryScore = clamp(100 - 4 * distinctCourseNames - 2 * Math.max(0, courses.length - distinctCourseNames));
  const workloadScore = activeWeeks.length >= 2
    ? clamp(100 - 70 * (peakWeeklyCount - lightWeeklyCount) / Math.max(1, peakWeeklyCount))
    : clamp(92 - 10 * Math.max(0, maxDaily - 2));
  const socialScore = clamp(100 - 18 * weekendCount);
  const happinessScore = clamp((weeksScore + earlyScore + distributionScore + enduranceScore + memoryScore + workloadScore + socialScore) / 7);

  const metrics: Record<Key, Metric> = {
    weeks: {
      score: weeksScore,
      fact: irregularCount
        ? "有 " + irregularCount + " 条安排玩起了单周、双周或不连续周次，教务系统在偷偷开隐藏关卡。"
        : "周次安排暂时没整太多花活，至少没有在单双周上搞突然袭击。",
    },
    early: {
      score: earlyScore,
      fact: earlyCount
        ? "早起暴击共 " + earlyCount + " 次；没有钟表时间的第 1–2 节也按早八算，闹钟已经收到通知。"
        : "目前没看到明显的早起暴击，闹钟暂时可以缓刑。",
    },
    distribution: {
      score: distributionScore,
      fact: maxDaily
        ? busiest.label + "最挤，有 " + maxDaily + " 条课程安排，建议列为本周主线任务日。"
        : "排课分布暂时比较佛系，像是给生活留了点喘息空间。",
    },
    endurance: {
      score: enduranceScore,
      fact: longestRun
        ? "最长连续节次约 " + longestRun + " 节，耐力条记得提前充电。"
        : "暂时没看到明显连堂，真正的考验可能是最忙那天的赶场速度。",
    },
    memory: {
      score: memoryScore,
      fact: "一共 " + distinctCourseNames + " 门不同课程、" + courses.length + " 条排课安排，脑内缓存即将迎来压力测试。",
    },
    workload: {
      score: workloadScore,
      fact: activeWeeks.length >= 2
        ? "不同周次的排课量在 " + lightWeeklyCount + " 到 " + peakWeeklyCount + " 条之间，学期节奏像随机播放。"
        : "最忙的一天有 " + maxDaily + " 条安排，建议给日程表留一点缓冲区。",
    },
    social: {
      score: socialScore,
      fact: weekendCount
        ? "周末也出现了 " + weekendCount + " 条课程安排，私人时间需要申请安保。"
        : "暂时没看到周末课程，先把这块自由时间锁起来。",
    },
    happiness: {
      score: happinessScore,
      fact: "本学期生存指数 " + happinessScore + " 分，分数越高越能从容苟住。",
    },
  };

  const earlyDays = [...new Set(earlyCourses.map(course => course.day))].sort((a, b) => a - b).map(dayName);
  const advice = [
    ...(earlyCount ? ["早八前一晚别开新副本，先把睡眠存档。"] : []),
    ...(maxDaily ? ["把 " + busiest.label + " 当成本周主线任务日，别再往里面塞支线。"] : []),
    ...(weekendCount ? ["周末课程提前安排，给自己的私人时间加一道防火墙。"] : []),
    "空档不是待办事项，给自己留一点合法摸鱼时间。",
  ].slice(0, 4);
  const reportSummary = [
    earlyCount ? "早起暴击 " + earlyCount + " 次，闹钟已经提前进入全职状态。" : "早起暴击暂时不多，闹钟今天先不用加班。",
    maxDaily ? busiest.label + " 是本学期最挤的一天，建议做好赶场和补血准备。" : "",
    weekendCount ? "周末也有课程来蹭时间，你的私人生活需要一点安保。" : "周末看起来还有机会留给自己。",
  ].filter(Boolean).join(" ");

  const shownEmpty = schedule.coverage.filter(day => day.visibility === "shown" && day.count === 0).map(day => dayName(day.day));
  const unknownDays = schedule.coverage.filter(day => day.visibility !== "shown").map(day => dayName(day.day));

  return {
    score: happinessScore, metrics, summary: reportSummary,
    tags: [
      earlyCount ? "早八追杀令" : "闹钟友好型",
      longestRun >= 4 ? "连堂耐力赛" : "节次拼图",
      weekendCount ? "周末也上班" : "周末保护协会",
      happinessScore < 50 ? "生存挑战" : "尚能苟住",
    ],
    advice, partial: !summary.complete, quality, peakWeeks, maxRun: longestRun,
    maxPeriods, weekendWeeks, shownEmpty, unknownDays,
    daily,
    highlights: {
      courseCount: courses.length, distinctCourseNames, activeDays: activeDays.length,
      earlyCount, earlyDays, busiestDay: maxDaily ? busiest.label : null,
      busiestDayCount: maxDaily, weekendCount, irregularCount, longestRun,
      peakWeeklyCount, lightWeeklyCount,
    },
  };
}
