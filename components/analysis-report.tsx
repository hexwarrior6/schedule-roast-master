"use client";

import { useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Download, Flame, Sparkles } from "lucide-react";
import { toPng } from "html-to-image";
import { analyzeCourses } from "@/lib/analyzer";
import { scoreTimetable } from "@/lib/score";
import { dimensions, type Report } from "@/lib/schema";

const weekdayLetters = "一二三四五六日";

export default function AnalysisReport({
  report,
  demo,
  onReset,
}: {
  report: Report;
  demo: boolean;
  onReset: () => void;
}) {
  const poster = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const scored = report.schedule ? scoreTimetable(report.schedule) : null;
  const fallback = scored ? null : analyzeCourses(report.courses);
  const daily = scored?.daily ?? fallback!.days.map((day, index) => ({
    day: index + 1,
    label: day.day,
    count: day.count,
  }));
  const earlyCount = scored?.highlights.earlyCount ?? fallback!.earlyCount;
  const activeDays = scored?.highlights.activeDays ?? fallback!.activeDays;
  const score = report.score ?? 50;
  const level = score >= 85
    ? "摸鱼预备役"
    : score >= 70
      ? "尚可存活"
      : score >= 55
        ? "艰难但能活"
        : score >= 40
          ? "地狱开局"
          : "人类极限挑战";
  const busiest = daily.reduce(
    (best, day) => day.count > best.count ? day : best,
    daily[0]
  );
  const highlights = [...report.reviews]
    .sort((a, b) => (a.score ?? 50) - (b.score ?? 50))
    .slice(0, 4);

  async function save() {
    if (!poster.current) return;
    setSaving(true);
    setSaveError("");
    try {
      await document.fonts.ready;
      const url = await toPng(poster.current, {
        pixelRatio: 2,
        backgroundColor: "#f3f0ff",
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
    <section className="report roast-v2">
      <div className="report-toolbar">
        <button className="secondary-button" onClick={onReset}>
          <ArrowLeft size={17} /> 再测一张
        </button>
        <button className="primary-button compact" onClick={save} disabled={saving}>
          <Download size={17} /> {saving ? "正在制作…" : "保存分享海报"}
        </button>
      </div>
      {saveError && <p className="error" role="alert">{saveError}</p>}

      <div className="roast-poster" ref={poster}>
        <section className="roast-cover">
          <div className="roast-cover-glow roast-cover-glow-a" />
          <div className="roast-cover-glow roast-cover-glow-b" />
          <div className="roast-cover-top">
            <span><Flame size={15} /> SCHEDULE ROAST MASTER</span>
            {demo && <b>示例报告 · 虚构课表</b>}
          </div>

          <div className="roast-cover-main">
            <div className="roast-cover-copy">
              <span className="roast-eyebrow">本学期生存鉴定书</span>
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
              <span>早起暴击</span>
              <strong>{earlyCount}</strong>
              <small>次</small>
            </div>
            <div>
              <span>最忙的一天</span>
              <strong>{busiest.count ? busiest.label : "暂无"}</strong>
              <small>{busiest.count ? busiest.count + " 项安排" : "今天先放过你"}</small>
            </div>
            <div>
              <span>上课日</span>
              <strong>{activeDays}</strong>
              <small>天 / 7 天</small>
            </div>
          </div>

          <div className="roast-cover-bottom">
            <span>课表已阅，吐槽开始。</span>
            <span>认真你就输了。</span>
          </div>
        </section>

        <section className="roast-week-card">
          <div className="roast-section-heading">
            <div>
              <span className="roast-kicker">THE WEEK MAP</span>
              <h2><CalendarDays size={21} /> 一周气氛地图</h2>
            </div>
            <p>哪天是副本，哪天能喘口气，一眼看懂。</p>
          </div>
          <div className="roast-week-grid">
            {daily.map((day, index) => {
              const mood = day.count === 0
                ? "roast-mood-free"
                : day.count === 1
                  ? "roast-mood-light"
                  : day.count <= 3
                    ? "roast-mood-busy"
                    : "roast-mood-heavy";
              const caption = day.count === 0
                ? "摸鱼候选"
                : day.count === 1
                  ? "轻松局"
                  : day.count <= 3
                    ? "小有挑战"
                    : "高压副本";
              return (
                <article className={"roast-week-day " + mood} key={day.day}>
                  <span>{weekdayLetters[index]}</span>
                  <strong>{day.count}</strong>
                  <small>{caption}</small>
                  <div className="roast-day-dots">
                    {Array.from({ length: Math.min(day.count, 5) }, (_, dot) => (
                      <i key={dot} />
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="roast-notes-section">
          <div className="roast-section-heading">
            <div>
              <span className="roast-kicker">THE VERDICT</span>
              <h2>本期重点吐槽</h2>
            </div>
            <span className="roast-sticker">最狠的四刀</span>
          </div>
          <div className="roast-notes-grid">
            {highlights.map((review, index) => {
              const label = dimensions.find(([key]) => key === review.key)?.[1] ?? "课表观察";
              return (
                <article className={"roast-note roast-note-" + index} key={review.key}>
                  <div className="roast-note-top">
                    <span>NO. {String(index + 1).padStart(2, "0")}</span>
                    <span>ROAST</span>
                  </div>
                  <h3>{label}</h3>
                  <p>{review.comment}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="roast-survival-card">
          <div className="roast-survival-mark"><Sparkles size={24} /></div>
          <div className="roast-survival-content">
            <div>
              <span className="roast-kicker">SURVIVAL HACKS</span>
              <h2>苟住指南</h2>
            </div>
            <ol>
              {report.advice.map((item, index) => <li key={index}>{item}</li>)}
            </ol>
          </div>
        </section>

        <div className="roast-signature">
          <span>课表毒舌评价师</span>
          <span>你的课表，值得一个说法。</span>
        </div>
      </div>
    </section>
  );
}
