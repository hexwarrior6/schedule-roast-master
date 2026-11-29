"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlarmClock, ArrowLeft, Battery, Brain, CalendarDays, Coffee,
  Download, Flame, Gauge, Layers, Sparkles, Timer, Zap, ShieldAlert,
  HeartPulse, type LucideIcon,
} from "lucide-react";
import { toPng } from "html-to-image";
import { scoreTimetable } from "@/lib/score";
import { buildTimetable } from "@/lib/timetable";
import { buildWeeklyHeatmap } from "@/lib/weekly-heatmap";
import type { Extraction, Report } from "@/lib/schema";

const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const cardTones = ["red", "purple", "violet", "amber"] as const;

const reviewMeta: Record<
  Report["reviews"][number]["key"],
  { icon: LucideIcon; kicker: string }
> = {
  weeks: { icon: Layers, kicker: "WEEKLY CHAOS" },
  early: { icon: AlarmClock, kicker: "WAKE-UP CALL" },
  distribution: { icon: CalendarDays, kicker: "DAILY PRESSURE" },
  endurance: { icon: Battery, kicker: "ENDURANCE TEST" },
  memory: { icon: Brain, kicker: "BRAIN STORAGE" },
  workload: { icon: Gauge, kicker: "WORKLOAD LOOP" },
  social: { icon: Coffee, kicker: "WEEKEND RAID" },
  happiness: { icon: HeartPulse, kicker: "SURVIVAL METER" },
};

function courseTone(name: string) {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return Math.abs(hash) % 5;
}

function severity(score: number) {
  if (score <= 35) return "重灾区";
  if (score <= 55) return "高危现场";
  if (score <= 75) return "尚可挣扎";
  return "暂时安全";
}

export default function AnalysisReport({
  report,
  onReset,
}: {
  report: Report;
  onReset: () => void;
}) {
  const poster = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => setPortalReady(true), []);
  const [saveError, setSaveError] = useState("");

  const fallbackExtraction: Extraction = {
    status: "ok",
    kind: report.kind ?? "personal",
    confidence: report.confidence,
    warnings: report.warnings,
    courses: report.courses,
    coverage: report.coverage ?? Array.from({ length: 7 }, (_, index) => ({
      day: index + 1,
      visibility: "uncertain" as const,
      count: report.courses.filter(course => course.day === index + 1).length,
    })),
  };
  const schedule = report.schedule ?? buildTimetable(fallbackExtraction);
  const stats = scoreTimetable(schedule);
  const heatmap = buildWeeklyHeatmap(schedule);
  const cells = new Map(heatmap.cells.map(cell => [cell.day + ":" + cell.rowKey, cell]));
  const score = report.score ?? stats.score;
  const level = score >= 85
    ? "摸鱼预备役"
    : score >= 70
      ? "尚可存活"
      : score >= 55
        ? "艰难但能活"
        : score >= 40
          ? "地狱开局"
          : "人类极限挑战";
  const busiest = stats.daily.reduce(
    (best, day) => day.count > best.count ? day : best,
    stats.daily[0]
  );
  const maxDaily = Math.max(1, ...stats.daily.map(day => day.count));
  const highlights = [...report.reviews]
    .sort((a, b) => (a.score ?? 50) - (b.score ?? 50))
    .slice(0, 4);
  const mapFootnoteBase =
    "点位按可见课表安排展示；单周、双周课程会在同一坐标叠加，不代表同一周同时上课。";
  const unplacedDetails = heatmap.unplaced.map(course => {
    const day = weekdays[course.day - 1] ?? "星期未知";
    const slot = course.timeLabel ||
      (course.start && course.end ? course.start + "–" + course.end :
        course.periodStart !== null && course.periodEnd !== null
          ? course.periodStart + "–" + course.periodEnd + " 节"
          : "时间未识别");
    const weeks = course.weekNumbers?.length
      ? "，第 " + course.weekNumbers.join("、") + " 周"
      : "";
    return day + " " + course.name + "（" + slot + weeks + "）";
  }).join("；");
  const mapFootnote = heatmap.unplaced.length
    ? mapFootnoteBase + " 未落位课程：" + unplacedDetails
    : mapFootnoteBase;

  async function save() {
    if (!poster.current) return;
    setSaving(true);
    setSaveError("");
    try {
      await document.fonts.ready;
      const url = await toPng(poster.current, {
        pixelRatio: 2,
        backgroundColor: "#fff",
        cacheBust: true,
      });
      const link = document.createElement("a");
      link.href = url;
      link.download = "schedule-roast.png";
      link.click();
    } catch {
      setSaveError("海报生成失败，可以直接截图保存。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="report roast-v3">
      <div className="report-toolbar roast-toolbar report-toolbar-inline">
        <button className="secondary-button" onClick={onReset}>
          <ArrowLeft size={17} /> 再测一张
        </button>
        <button className="primary-button compact" onClick={save} disabled={saving}>
          <Download size={17} /> {saving ? "正在制作…" : "保存分享海报"}
        </button>
      </div>
      {portalReady && createPortal(
        <div className="site-report report-toolbar-portal-root">
          <div className="report-toolbar roast-toolbar report-toolbar-portal">
            <button className="secondary-button" onClick={onReset}>
              <ArrowLeft size={17} /> 再测一张
            </button>
            <button className="primary-button compact" onClick={save} disabled={saving}>
              <Download size={17} /> {saving ? "正在制作…" : "保存分享海报"}
            </button>
          </div>
        </div>,
        document.body
      )}
      {saveError && <p className="error" role="alert">{saveError}</p>}

      <div className="roast-poster roast-poster-v3" ref={poster}>
        <section className="roast-cover roast-cover-v3">
          <div className="roast-cover-glow roast-cover-glow-a" />
          <div className="roast-cover-glow roast-cover-glow-b" />
          <div className="roast-cover-top">
            <span><Flame size={15} /> SCHEDULE ROAST MASTER</span>
          </div>

          <div className="roast-cover-main">
            <div className="roast-cover-copy">
              <span className="roast-eyebrow">本学期生存鉴定书 / VOL. 02</span>
              <div className="roast-level">{level}</div>
              <h1>{report.title}</h1>
              <p>{report.summary}</p>
              <div className="roast-tags">
                {report.tags.map((tag, index) => <span key={index}># {tag}</span>)}
              </div>
            </div>
            <div className="roast-score-wrap">
              <div
                className="roast-score-orbit"
                style={{
                  background: "conic-gradient(#ffbd75 " + score + "%, rgba(255,255,255,.16) 0)",
                }}
              >
                <div>
                  <strong>{score}</strong>
                  <span>生存指数</span>
                </div>
              </div>
              <small>分数越高，越能苟住</small>
            </div>
          </div>

          <div className="roast-stats">
            <div>
              <span><AlarmClock size={13} /> 早起暴击</span>
              <strong>{stats.highlights.earlyCount}</strong>
              <small>次</small>
            </div>
            <div>
              <span><Flame size={13} /> 最忙的一天</span>
              <strong>{busiest.count ? busiest.label : "暂无"}</strong>
              <small>{busiest.count ? busiest.count + " 项安排" : "今天先放过你"}</small>
            </div>
            <div>
              <span><CalendarDays size={13} /> 上课日</span>
              <strong>{stats.highlights.activeDays}</strong>
              <small>天 / 7 天</small>
            </div>
          </div>

          <div className="roast-cover-bottom">
            <span>课表已阅，吐槽开始。</span>
            <span>认真你就输了。</span>
          </div>
        </section>

        <section className="roast-map-section">
          <div className="roast-v3-heading">
            <div>
              <span className="roast-kicker">THE WEEKLY RADAR / 01</span>
              <h2><CalendarDays size={21} /> 本周作战地图</h2>
              <p>每个点都是一门课，颜色越亮，同一时段越挤。</p>
            </div>
            <span className="roast-map-stamp"><Zap size={14} /> LIVE SCHEDULE</span>
          </div>

          <div className="roast-map-legend">
            <span><i className="legend-dot" /> 课程点位</span>
            <span><i className="legend-heat" /> 同时段热度</span>
            <span>{heatmap.mode === "time" ? "纵轴：钟表时间" : "纵轴：节次"}</span>
          </div>
          <div className="roast-map-grid" role="img" aria-label="一周课程热力分布图">
            <div className="roast-map-corner" />
            {weekdays.map((day, index) => (
              <div className="roast-map-day" key={day}>
                <span>{day}</span>
                <small>{String(index + 1).padStart(2, "0")}</small>
              </div>
            ))}
            {heatmap.rows.map(row => (
              <div className="roast-map-row" key={row.key}>
                <span className="roast-map-row-label">
                  {heatmap.mode === "time" ? row.label.slice(0, 2) : row.label}
                </span>
                {weekdays.map((day, index) => {
                  const cell = cells.get((index + 1) + ":" + row.key);
                  const heat = Math.min(4, cell?.peakConcurrent ?? 0);
                  const names = cell?.courses.map(course => course.name).join("、") ?? "";
                  const title = names
                    ? day + " " + row.label + "：" + names + "；最多同时 " + (cell?.peakConcurrent ?? 0) + " 门"
                    : day + " " + row.label + "：暂无课程";
                  return (
                    <div
                      className={"roast-map-cell heat-" + heat}
                      key={day}
                      title={title}
                      aria-label={title}
                    >
                      <span className="roast-map-points roast-map-points-full" aria-hidden="true">
                        {cell?.courses.slice(0, 3).map(course => (
                          <i
                            key={course.id}
                            className={"roast-map-point point-" + courseTone(course.name)}
                          />
                        ))}
                        {(cell?.courses.length ?? 0) > 3 && (
                          <small>+{(cell?.courses.length ?? 0) - 3}</small>
                        )}
                      </span>
                      <span className="roast-map-points roast-map-points-compact" aria-hidden="true">
                        {cell?.courses[0] && (
                          <i className={"roast-map-point point-" + courseTone(cell.courses[0].name)} />
                        )}
                        {(cell?.courses.length ?? 0) > 1 && (
                          <small>+{(cell?.courses.length ?? 0) - 1}</small>
                        )}
                      </span>
                      {heat > 0 && <b>{heat}</b>}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="roast-map-scale">
            <span>空档</span>
            {[0, 1, 2, 3, 4].map(level => <i className={"heat-" + level} key={level} />)}
            <span>火力全开</span>
          </div>
          <p className="roast-map-footnote">{mapFootnote}</p>
        </section>

        <section className="roast-load-section">
          <div className="roast-v3-heading">
            <div>
              <span className="roast-kicker">DAILY PRESSURE / 02</span>
              <h2><Flame size={21} /> 每日火力值</h2>
              <p>按同一天实际可能出现的课程峰值计算。</p>
            </div>
            <span className="roast-load-total">{stats.highlights.courseCount}<small>条安排</small></span>
          </div>
          <div className="roast-load-grid">
            {stats.daily.map(day => {
              const height = day.count === 0 ? 4 : Math.max(12, day.count / maxDaily * 100);
              const mood = day.count === 0 ? "休息区" : day.count === 1 ? "轻量局" : day.count <= 3 ? "小副本" : "高压区";
              return (
                <div className="roast-load-day" key={day.day}>
                  <span>{day.label}</span>
                  <div className="roast-load-track">
                    <div style={{ height: height + "%" }} />
                  </div>
                  <strong>{day.count}</strong>
                  <small>{mood}</small>
                </div>
              );
            })}
          </div>
          <div className="roast-load-caption">
            <span><ShieldAlert size={14} /> 最忙：{busiest.label} · {busiest.count} 项</span>
            <span><Timer size={14} /> 空档也算正经安排</span>
          </div>
        </section>

        <section className="roast-notes-section roast-notes-v3">
          <div className="roast-v3-heading">
            <div>
              <span className="roast-kicker">THE ROAST BOARD / 03</span>
              <h2><Flame size={21} /> 本期重点吐槽</h2>
              <p>从八个维度里，挑出最值得开火的四个。</p>
            </div>
            <span className="roast-sticker">TOP 04 / ROASTED</span>
          </div>
          <div className="roast-notes-grid roast-notes-grid-v3">
            {highlights.map((review, index) => {
              const meta = reviewMeta[review.key];
              const Icon = meta.icon;
              const value = review.score ?? 50;
              const title = review.key === "weeks" ? "单双周迷宫" :
                review.key === "early" ? "闹钟友好度" :
                review.key === "distribution" ? "一周排布美学" :
                review.key === "endurance" ? "连堂续航力" :
                review.key === "memory" ? "脑内缓存负担" :
                review.key === "workload" ? "学期节奏" :
                review.key === "social" ? "周末自由度" : "本学期生存指数";
              return (
                <article className={"roast-note-v3 tone-" + cardTones[index]} key={review.key}>
                  <div className="roast-note-v3-top">
                    <span className="roast-note-icon"><Icon size={20} /></span>
                    <span className="roast-note-number">CASE / {String(index + 1).padStart(2, "0")}</span>
                    <b>{severity(value)}</b>
                  </div>
                  <div className="roast-note-kicker">{meta.kicker}</div>
                  <h3>{title}</h3>
                  <p>{review.comment}</p>
                  <div className="roast-note-score">
                    <div><span>生存友好度</span><strong>{value}<small> / 100</small></strong></div>
                    <div className="roast-note-track"><i style={{ width: value + "%" }} /></div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="roast-survival-card roast-survival-v3">
          <div className="roast-survival-mark"><Sparkles size={24} /></div>
          <div className="roast-survival-content">
            <div>
              <span className="roast-kicker">SURVIVAL HACKS / 04</span>
              <h2>苟住指南</h2>
            </div>
            <ol>
              {report.advice.map((item, index) => (
                <li key={index}><span>{String(index + 1).padStart(2, "0")}</span>{item}</li>
              ))}
            </ol>
          </div>
        </section>

        <div className="roast-signature">
          <span>课表毒舌评价师 · SCHEDULE ROAST MASTER</span>
          <span>你的课表，值得一个说法。</span>
        </div>
      </div>
    </section>
  );
}
