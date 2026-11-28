(function (root, factory) {
  const value = factory();
  if (typeof module === 'object' && module.exports) module.exports = value;
  else root.Schedule = value;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const SCHOOL_URL = 'http://zfjw.lzzy.net/sso/jziotlogin';
  const DAY = 86400000;
  const defaultPeriods = () => [
    ['08:20','09:00','上午'],['09:05','09:45','上午'],['10:05','10:45','上午'],
    ['10:50','11:30','上午'],['11:35','12:15','上午'],['14:30','15:10','下午'],
    ['15:15','15:55','下午'],['16:15','16:55','下午'],['17:00','17:40','下午'],
    ['19:30','20:10','晚上'],['20:15','20:55','晚上'],['21:00','21:40','晚上']
  ].map(([start,end,group]) => ({start,end,group}));
  function parseWeeks(text) {
    if (Array.isArray(text)) {
      if (!text.length || text.some(n => !Number.isInteger(n) || n < 1 || n > 60)) throw Error('周次必须在 1–60 之间');
      return [...new Set(text)].sort((a,b) => a-b);
    }
    const value = String(text || '').replace(/（/g,'(').replace(/）/g,')')
      .replace(/[~～—－至]/g,'-').replace(/[，、；;]/g,',').replace(/[第周\s]/g,'');
    if (!value) throw Error('请填写上课周次');
    const result = new Set();
    for (const part of value.split(',')) {
      const m = part.match(/^(\d+)(?:-(\d+))?(?:\(([单双])\)|([单双]))?$/);
      if (!m) throw Error('周次格式不正确，例如 1-16、1-15(单)、2-4,7-12');
      const start = +m[1], end = +(m[2] || m[1]), parity = m[3] || m[4];
      if (start < 1 || end > 60 || end < start) throw Error('周次必须在 1–60 之间，起始周不能大于结束周');
      for (let n=start;n<=end;n++) if (!parity || (parity === '单' ? n%2===1 : n%2===0)) result.add(n);
    }
    if (!result.size) throw Error('这个周次范围没有符合条件的周');
    return [...result].sort((a,b)=>a-b);
  }
  function formatWeeks(weeks) {
    const a = parseWeeks(weeks), out = [];
    for (let i=0;i<a.length;i++) {
      const first=a[i];
      while (i+1<a.length && a[i+1]===a[i]+1) i++;
      out.push(first===a[i] ? String(first) : first+'-'+a[i]);
    }
    return out.join(',');
  }
  function dayNumber(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) throw Error('请选择有效日期');
    const n=Date.parse(iso+'T00:00:00Z');
    if (!Number.isFinite(n) || new Date(n).toISOString().slice(0,10)!==iso) throw Error('日期无效');
    return n / DAY;
  }
  function todayISO() {
    const d=new Date();
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  }
  function addDays(iso,n) { return new Date((dayNumber(iso)+n)*DAY).toISOString().slice(0,10); }
  function mondayOf(iso) { return addDays(iso,-((new Date(dayNumber(iso)*DAY).getUTCDay()+6)%7)); }
  function weekAt(start, date=todayISO()) {
    const n=dayNumber(date), week=Math.floor((n-dayNumber(mondayOf(start)))/7)+1;
    return n<dayNumber(start)?Math.min(0,week):week;
  }
  function dateFor(start,week,day) { return addDays(mondayOf(start),(week-1)*7+day-1); }
  function minutes(time) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) throw Error('请输入有效时间');
    return +time.slice(0,2)*60 + +time.slice(3,5);
  }
  function clock(n) {
    if (!Number.isInteger(n) || n<0 || n>=1440) throw Error('课程时间不能跨到第二天');
    return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
  }
  function validatePeriods(periods) {
    if (!periods.length || periods.length>24) throw Error('每天可设置 1–24 节课');
    let end=-1;
    for (let i=0;i<periods.length;i++) {
      const p=periods[i], s=minutes(p.start), e=minutes(p.end);
      if (e<=s) throw Error('第 '+(i+1)+' 节的下课时间必须晚于上课时间');
      if (s<end) throw Error('第 '+(i+1)+' 节与前一节时间重叠');
      if (!['上午','下午','晚上'].includes(p.group)) throw Error('请设置课程时段');
      end=e;
    }
    return true;
  }
  function changeGap(periods,index,gap) {
    if (!Number.isInteger(gap) || gap<0 || gap>600) throw Error('课间间隔应在 0–600 分钟之间');
    const result=periods.map(p=>({...p}));
    if (index>=result.length-1) return result;
    const delta=minutes(result[index].end)+gap-minutes(result[index+1].start);
    for (let i=index+1;i<result.length;i++) {
      result[i].start=clock(minutes(result[i].start)+delta);
      result[i].end=clock(minutes(result[i].end)+delta);
    }
    validatePeriods(result);
    return result;
  }
  function hash(value) {
    let n=2166136261;
    for (const ch of value) n=Math.imul(n ^ ch.charCodeAt(0),16777619);
    return (n>>>0).toString(36);
  }
  function sessionKey(c) { return [c.name,c.teacher,c.location,c.day,c.start,c.end].join('|'); }
  function normalizeCourse(raw) {
    const c={...raw,name:String(raw.name || '').trim(),teacher:String(raw.teacher || '').trim(),
      location:String(raw.location || '').trim(),day:+raw.day,start:+raw.start,end:+raw.end,weeks:parseWeeks(raw.weeks)};
    if (!c.name || c.name.length>200) throw Error('请填写课程名称，最多 200 字');
    if (!Number.isInteger(c.day)||c.day<1||c.day>7) throw Error('请选择星期一至星期日');
    if (!Number.isInteger(c.start)||!Number.isInteger(c.end)||c.start<1||c.end<c.start||c.end>24) throw Error('课程节次应在 1–24 之间');
    c.source=c.source==='import'?'import':'manual';
    c.id=String(c.id || 'c-'+hash(sessionKey(c)+'|'+c.weeks.join(',')));
    return c;
  }
  function mergeSessions(courses) {
    const map=new Map();
    for (const value of courses) {
      const c=normalizeCourse(value), key=sessionKey(c);
      if (map.has(key)) map.get(key).weeks=parseWeeks([...map.get(key).weeks,...c.weeks]);
      else map.set(key,{...c});
    }
    return [...map.values()].map(c=>({...c,id:'i-'+hash(sessionKey(c))}));
  }
  function activeCourses(courses,week,start='') {
    return courses.filter(c=>c.weeks.includes(week)&&(!start||dateFor(start,week,c.day)>=start));
  }
  function clusters(courses,week,day,start='') {
    const sorted=activeCourses(courses,week,start).filter(c=>c.day===day).sort((a,b)=>a.start-b.start||a.end-b.end);
    const result=[];
    for (const c of sorted) {
      const previous=result[result.length-1];
      if (previous && c.start<=previous.end) { previous.courses.push(c); previous.end=Math.max(previous.end,c.end); }
      else result.push({start:c.start,end:c.end,courses:[c]});
    }
    return result;
  }
  const initialState=()=>({version:1,semesterName:'我的学期',semesterStart:'',totalWeeks:20,periods:defaultPeriods(),courses:[],lastImportedAt:''});
  return {SCHOOL_URL,defaultPeriods,parseWeeks,formatWeeks,todayISO,dayNumber,addDays,mondayOf,weekAt,dateFor,minutes,clock,
    validatePeriods,changeGap,hash,sessionKey,normalizeCourse,mergeSessions,activeCourses,clusters,initialState};
});
