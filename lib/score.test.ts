import {describe,it,expect} from "vitest";
import {scoreTimetable} from "./score";
import {buildTimetable,summarizeTimetable} from "./timetable";
import type {Course,Extraction} from "./schema";
const c=(name:string,day:number,timeLabel:string,weeks:string|null):Course=>({name,day,timeLabel,weeks,start:null,end:null});
function fixture(courses:Course[]):Extraction{return {status:"ok",kind:"personal",confidence:"medium",termWeeks:19,warnings:[],courses,coverage:Array.from({length:7},(_,i)=>({day:i+1,visibility:"shown",count:courses.filter(c=>c.day===i+1).length}))};}
describe("娱乐性评分与事实摘要",()=>{
  it("不把周日一次课程说成每周上课，并区分最长连续与占用节次",()=>{
    const s=buildTimetable(fixture([c("A",4,"第1-4节","第6周"),c("B",4,"第6-8节","第6周"),c("C",4,"第10-12节","第6周"),c("D",7,"第10-11节","第9周")]));
    const r=scoreTimetable(s);
    expect(r.weekendWeeks).toEqual([9]);
    expect(r.maxRun).toBe(4);
    expect(r.maxPeriods).toBe(10);
    expect(r.metrics.early.score).toEqual(expect.any(Number));
  });

  it("按同一周内并发安排计算最忙日，不累计不同周的课程记录",()=>{
    const monday=Array.from({length:6},(_,i)=>c("周一课程"+(i+1),1,"第1节","第"+(i+1)+"周"));
    const tuesday=[c("周二课程A",2,"第1节","1-19周"),c("周二课程B",2,"第2节","1-19周")];
    const r=scoreTimetable(buildTimetable(fixture([...monday,...tuesday])));
    expect(r.daily.find(d=>d.day===1)?.count).toBe(1);
    expect(r.daily.find(d=>d.day===2)?.count).toBe(2);
    expect(r.highlights.busiestDay).toBe("周二");
    expect(r.highlights.busiestDayCount).toBe(2);
  });
  it("周次未知时才用当天记录数作为负载估算",()=>{
    const r=scoreTimetable(buildTimetable(fixture([
      c("周一未知课程A",1,"第1节",null),
      c("周一未知课程B",1,"第2节",null),
      c("周二未知课程",2,"第1节",null),
    ])));
    expect(r.daily.find(d=>d.day===1)?.count).toBe(2);
    expect(r.daily.find(d=>d.day===2)?.count).toBe(1);
  });
  it("缺失周末覆盖时仍给出娱乐性估算",()=>{
    const x=fixture([c("A",1,"第1-2节",null)]);
    x.coverage[6].visibility="not_shown";
    const r=scoreTimetable(buildTimetable(x));
    expect(r.partial).toBe(true);
    expect(r.metrics.social.score).toEqual(expect.any(Number));
    expect(r.metrics.weeks.score).toEqual(expect.any(Number));
    expect(r.summary).not.toMatch(/周次未明|数据不全|无法判断/);
  });
  it("第16周实践安排不伪造节次，并阻止确认无课",()=>{
    const x=fixture([c("A",1,"第1-2节","1-15周")]);x.unscheduled=[{name:"实践课",weeks:"第16周"}];
    const w=summarizeTimetable(buildTimetable(x)).weekly[15];
    expect(w.unscheduledCount).toBe(1);
    expect(w.knownOccupiedPeriods).toBe(0);
    expect(w.days.every(d=>!d.confirmedNoClass)).toBe(true);
  });
});
