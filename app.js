'use strict';
const S=window.Schedule, $=id=>document.getElementById(id);
const esc=value=>String(value==null?'':value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const days=['周一','周二','周三','周四','周五','周六','周日'];
let state=S.initialState(), tab='schedule', week=1, editingId=null, periodDraft=null, pendingImport=null;
let semesterAfter=null, periodsAfter=null, toastTimer=null, modalType='', readError='';
try {
  const raw=window.App?App.readState():localStorage.getItem('light-timetable-state');
  if(raw) {
    const loaded=JSON.parse(raw);
    if(loaded.version!==1||!Array.isArray(loaded.courses)||!Array.isArray(loaded.periods)) throw Error('数据格式无法识别');
    S.validatePeriods(loaded.periods);
    state={...state,...loaded,courses:loaded.courses.map(S.normalizeCourse)};
  }
} catch(e) { readError='本地数据读取失败，请保留应用并反馈：'+e.message; }
function currentWeek() { return state.semesterStart?S.weekAt(state.semesterStart):1; }
function clampWeek(n) { return Math.max(1,Math.min(state.totalWeeks,n)); }
week=clampWeek(currentWeek());
function persist(next=state) {
  const value=JSON.stringify(next);
  if(window.App) { if(!App.writeState(value)) throw Error('手机存储写入失败，请检查剩余空间'); }
  else localStorage.setItem('light-timetable-state',value);
  state=next;
}
function notify(message) {
  $('toast').textContent=message;$('toast').style.display='block';clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').style.display='none',3200);
}
function icon(name) {
  const paths={schedule:'<rect x="4" y="4" width="16" height="17" rx="3"/><path d="M8 2v4m8-4v4M4 10h16m-11 4h1m4 0h1m-6 3h1m4 0h1"/>',
    import:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    settings:'<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="white"/><circle cx="15" cy="12" r="2" fill="white"/><circle cx="8" cy="18" r="2" fill="white"/>'};
  return '<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[name]+'</svg>';
}
function nav() { return '<nav class="nav" aria-label="主导航">'+[['schedule','课表'],['import','导入'],['settings','设置']].map(([key,label])=>`<button data-act="tab" data-tab="${key}" class="${tab===key?'active':''}" ${tab===key?'aria-current="page"':''}>${icon(key)}<span>${label}</span></button>`).join('')+'</nav>'; }
function renderHeader(title,subtitle,button='') {
  return `<header class="topbar"><div><div class="eyebrow">LIGHT TIMETABLE</div><h1>${title}</h1><p class="subtitle">${esc(subtitle)}</p></div>${button}</header>`;
}
function render() {
  let body='';
  if(tab==='schedule') body=renderSchedule();
  if(tab==='import') body=renderImportPage();
  if(tab==='settings') body=renderSettings();
  $('app').innerHTML='<div class="page">'+body+'</div>'+nav();
  if(readError) notify(readError);
}
function renderSchedule() {
  const count=S.activeCourses(state.courses,week,state.semesterStart).length;
  const start=state.semesterStart || S.mondayOf(S.todayISO());
  const first=S.dateFor(start,week,1), last=S.dateFor(start,week,7), isCurrent=state.semesterStart&&week===currentWeek();
  const partialFirstWeek=week===1&&state.semesterStart&&first<state.semesterStart;
  const rangeStart=partialFirstWeek?state.semesterStart:first;
  const subtitle=state.semesterStart?state.semesterName+' · 离线可查看':'从一张学期课表开始';
  let html=renderHeader('轻课表',subtitle,'<button class="icon-button" data-act="add" aria-label="添加课程">＋</button>');
  html+=`<section class="week-card"><button class="icon-button" data-act="prev" aria-label="上一周" ${week<=1?'disabled':''}>‹</button><div class="week-middle"><div class="week-label"><button class="week-jump" data-act="weeks"><span class="week-title">第 ${week} 周</span></button>${isCurrent?'<span class="pill">本周</span>':''}</div><p class="week-caption">${state.semesterStart?rangeStart.slice(5).replace('-','.')+' — '+last.slice(5).replace('-','.')+' · '+count+' 门课':'首次导入后确认学期起始日期'}</p></div><button class="icon-button" data-act="next" aria-label="下一周" ${week>=state.totalWeeks?'disabled':''}>›</button></section>`;
  if(!state.courses.length) {
    return html+`<section class="empty-card"><div class="empty-symbol">▦</div><h2>每一周，都清清楚楚</h2><p>登录学校教务系统，打开学期课表。<br>轻点导入，就能随时离线查看本周课程。</p><button class="primary full" data-act="tab" data-tab="import">导入我的课表</button><button class="small-link" data-act="add">也可以先手动添加一门课</button></section>`;
  }
  if(partialFirstWeek)html+='<p class="empty-note">'+(+start.slice(5,7))+' 月 '+(+start.slice(8))+' 日开学 · 灰色日期为开学前</p>';
  html+='<section class="schedule-wrap" aria-label="每周课程表"><div class="day-head"><div class="head-month">'+parseInt(rangeStart.slice(5,7))+'月</div>';
  for(let day=1;day<=7;day++) {
    const iso=S.dateFor(start,week,day);
    const beforeTerm=state.semesterStart&&iso<state.semesterStart;
    html+=`<div class="day ${beforeTerm?'before-term':iso===S.todayISO()?'today':''}" ${beforeTerm?'aria-label="'+days[day-1]+'，开学前"':''}><span class="day-date">${+iso.slice(5,7)}.${+iso.slice(8)}</span><span class="day-name">${days[day-1]}</span></div>`;
  }
  html+='</div>';
  const rows=[], positions=[], groupSegments=[];let previousGroup='';
  state.periods.forEach((p,i)=>{
    if(p.group!==previousGroup) { rows.push({type:'group',group:p.group});groupSegments.push({start:i+1,end:i+1});previousGroup=p.group; }
    else groupSegments[groupSegments.length-1].end=i+1;
    rows.push({type:'period',period:p,index:i});positions[i+1]=rows.length;
  });
  html+=`<div class="schedule-grid" id="schedule-grid" style="grid-template-rows:${rows.map(r=>r.type==='group'?'29px':'82px').join(' ')}">`;
  rows.forEach((r,index)=>{
    const row=index+1;
    if(r.type==='group') html+=`<div class="group-strip" style="grid-row:${row}">${r.group}</div>`;
    else {
      html+=`<div class="time-label" style="grid-row:${row};grid-column:1"><b>${r.index+1}</b><span>${r.period.start}</span><span>${r.period.end}</span></div>`;
      for(let col=2;col<=8;col++) html+=`<div class="grid-space ${state.semesterStart&&S.dateFor(start,week,col-1)<start?'before-term':''}" style="grid-row:${row};grid-column:${col}"></div>`;
    }
  });
  for(let day=1;day<=7;day++) for(const cluster of S.clusters(state.courses,week,day,state.semesterStart)) {
    for(const group of groupSegments) {
      const a=Math.max(cluster.start,group.start), b=Math.min(cluster.end,group.end);
      if(a>b) continue;
      const c=cluster.courses[0], conflict=cluster.courses.length>1;
      html+=`<button class="course ${conflict?'conflict':'p'+(parseInt(S.hash(c.name),36)%6)} ${a===b?'single':''}" style="grid-column:${day+1};grid-row:${positions[a]} / ${positions[b]+1}" data-act="${conflict?'conflict':'detail'}" data-id="${esc(c.id)}" data-day="${day}" data-start="${cluster.start}" aria-label="${esc(days[day-1]+' '+c.start+'至'+c.end+'节 '+cluster.courses.map(x=>x.name).join('、'))}">${conflict?`<span class="conflict-count">${cluster.courses.length} 门重叠</span>`:''}<span class="course-name">${esc(conflict?cluster.courses.map(x=>x.name).join(' / '):c.name)}</span><span class="course-room">${conflict?'点按查看全部':esc(c.location||'地点待补充')}</span></button>`;
    }
  }
  html+='</div></section>';
  html+='<p class="empty-note">'+(count?'点击课程查看详情 · 左右滑动切换周次':'这一周暂时没有课程')+'</p>';
  return html;
}
function renderImportPage() {
  return renderHeader('导入课表','柳州职业技术大学 · 教务系统')+`<div class="content"><section class="card"><span class="pill">由你完成登录</span><h2 style="margin-top:17px">学期课表，变成每一周</h2><div class="steps"><div class="step"><div><b>登录学校教务系统</b><p>自行输入账号、密码，完成滑动或短信验证。</p></div></div><div class="step"><div><b>打开学期课表</b><p>进入学生课表查询，选好学年、学期，并切换为“学期课表”。</p></div></div><div class="step"><div><b>点击右上角“导入”</b><p>核对识别结果，确认开学日期，保存到手机。</p></div></div></div><button class="primary full" data-act="open-school">打开教务系统</button><p class="url">${S.SCHOOL_URL}</p></section><section class="card"><h3>导入一次，离线也能看</h3><p>周次、单双周和节次会保留。学校调课后，再到这里重新导入。</p><p>登录信息仅留在本机教务网页中。课表保存在此设备，卸载应用会删除本地数据。</p>${state.lastImportedAt?`<p>上次导入：${esc(new Date(state.lastImportedAt).toLocaleString())}</p>`:''}</section></div>`;
}
function renderSettings() {
  return renderHeader('设置','把课表调成你习惯的样子')+`<div class="content"><div class="section-title">课表与作息</div><section class="card" style="padding:2px 18px"><button class="setting-button" data-act="semester"><div><b>学期与周次</b><span>${state.semesterStart?esc(state.semesterStart)+' 起 · '+state.totalWeeks+' 周':'设置开学日期'}</span></div><i>›</i></button><button class="setting-button" data-act="periods"><div><b>作息时间</b><span>每天 ${state.periods.length} 节 · 上下课时间、课间与分组</span></div><i>›</i></button><button class="setting-button" data-act="manage"><div><b>管理全部课程</b><span>${state.courses.length} 条上课安排 · 添加、修改与删除</span></div><i>›</i></button></section>${state.backup?'<div class="section-title">导入备份</div><section class="card"><h3>恢复上次导入前的课表</h3><p>会恢复当时的课程、学期和作息设置，并替换当前内容。</p><button class="secondary full" data-act="restore">查看恢复选项</button></section>':''}<section class="card"><h3>轻课表 <small>0.1.2 试用版</small></h3><p class="usage-notice">仅供查阅课表，非商用</p><p>先把每一周的课程安排好。所有修改保存到本机，查看课表无需联网。</p></section><section class="card contact-card"><h3>如果有修改建议，请联系我</h3><p>欢迎通过微信提出你的建议。</p><button class="contact-qr" data-act="contact" aria-label="放大微信联系二维码"><img src="wechat-contact.jpg" alt="微信联系二维码" width="685" height="682"></button><button class="small-link" data-act="contact">点击放大二维码</button><p>可截图后，在微信“扫一扫”中从相册识别。</p></section></div>`;
}
function sheet(title,body,footer='',type='') {
  modalType=type;
  $('modal-root').innerHTML=`<div class="modal-mask"><section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="sheet-head"><h2>${title}</h2><button class="close" data-act="close" aria-label="关闭">×</button></header><div class="sheet-body">${body}</div>${footer?'<footer class="sheet-footer">'+footer+'</footer>':''}</section></div>`;
  document.body.style.overflow='hidden';
}
function closeSheet(){ $('modal-root').innerHTML='';document.body.style.overflow='';modalType=''; }
function field(label,id,value,type='text',extra='') { return `<label class="form-field"><span>${label}</span><input id="${id}" type="${type}" value="${esc(value)}" ${extra}></label>`; }
function selectField(label,id,options,current) { return `<label class="form-field"><span>${label}</span><select id="${id}">${options.map(([value,name])=>`<option value="${esc(value)}" ${String(current)===String(value)?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`; }
function showError(message){ const el=$('form-error');if(el){el.textContent=message;el.scrollIntoView({block:'nearest'});}else notify(message); }
function openWeeks(){
  sheet('选择周次',`<p class="help">${esc(state.semesterName)} · 共 ${state.totalWeeks} 周</p><div class="week-picker">${Array.from({length:state.totalWeeks},(_,i)=>`<button data-act="pick-week" data-week="${i+1}" class="${week===i+1?'selected':''}">${i+1}</button>`).join('')}</div>`,'<button class="primary" data-act="current-week">回到本周</button>','weeks');
}
function openSemester(after=null) {
  semesterAfter=after;
  sheet('学期与周次',`<div id="form-error" class="error"></div>${field('学期名称','semester-name',state.semesterName)}${field('第 1 周开始日期（开学日期）','semester-start',state.semesterStart,'date')}<p class="help">可以选择星期几中的任意一天。例如 9 月 3 日周四开学，9 月 3–6 日算第 1 周，9 月 7 日周一进入第 2 周。开学前不显示课程。</p>${field('学期总周数','semester-count',state.totalWeeks,'number','min="1" max="60"')}`,'<button class="primary" data-act="save-semester">保存设置</button>','semester');
}
function readSemester(prefix='semester') {
  const name=$(prefix+'-name').value.trim()||'我的学期', start=$(prefix+'-start').value, count=+$(prefix+'-count').value;
  S.dayNumber(start);
  if(!Number.isInteger(count)||count<1||count>60) throw Error('总周数应在 1–60 之间');
  return {semesterName:name,semesterStart:start,totalWeeks:count};
}
function openCourse(id=null) {
  if(!state.semesterStart){openSemester(()=>openCourse(id));return;}
  editingId=id;
  const c=state.courses.find(x=>x.id===id)||{name:'',location:'',teacher:'',day:1,start:1,end:2,weeks:Array.from({length:state.totalWeeks},(_,i)=>i+1)};
  const options=state.periods.map((p,i)=>[i+1,'第 '+(i+1)+' 节 · '+p.start]);
  sheet(id?'修改课程':'添加课程',`<div id="form-error" class="error"></div>${field('课程名称','course-name',c.name,'text','maxlength="200"')}${field('上课地点','course-location',c.location)}${field('任课老师（选填）','course-teacher',c.teacher)}${selectField('星期','course-day',days.map((d,i)=>[i+1,d]),c.day)}<div class="row">${selectField('开始节次','course-start',options,c.start)}${selectField('结束节次','course-end',options,c.end)}</div>${field('上课周次','course-weeks',S.formatWeeks(c.weeks))}<div class="chip-row"><button data-act="fill-weeks" data-mode="all">每周</button><button data-act="fill-weeks" data-mode="odd">单周</button><button data-act="fill-weeks" data-mode="even">双周</button><button data-act="fill-weeks" data-mode="this">仅第 ${week} 周</button></div><p class="help">支持 1-16、1-15(单)、2-4,7-12 等写法。临时调课可只选择某一周；原课程也需移除该周。</p>`,'<button class="primary" data-act="save-course">保存课程</button>','course');
}
function openDetail(id) {
  const c=state.courses.find(x=>x.id===id);if(!c)return;
  editingId=id;
  const first=state.periods[c.start-1],last=state.periods[c.end-1];
  sheet('课程详情',`<h2 class="detail-name">${esc(c.name)}</h2><dl class="detail-grid"><dt>地点</dt><dd>${esc(c.location||'未填写')}</dd><dt>老师</dt><dd>${esc(c.teacher||'未填写')}</dd><dt>时间</dt><dd>${days[c.day-1]} · 第 ${c.start}${c.end===c.start?'':'–'+c.end} 节<br><small>${first?first.start:''} — ${last?last.end:''}</small></dd><dt>周次</dt><dd>${esc(S.formatWeeks(c.weeks))} 周</dd><dt>来源</dt><dd>${c.source==='import'?'教务系统导入':'手动添加或修改'}</dd></dl>`,'<button class="danger" data-act="delete-course">删除</button><button class="primary" data-act="edit-course">修改课程</button>','detail');
}
function courseList(courses) { return courses.map(c=>`<button class="course-item" data-act="detail" data-id="${esc(c.id)}"><b>${esc(c.name)}</b><small>${days[c.day-1]} · 第 ${c.start}–${c.end} 节 · ${esc(c.location||'地点待补充')}<br>${esc(S.formatWeeks(c.weeks))} 周</small></button>`).join(''); }
function openManage(){sheet('全部课程',state.courses.length?courseList([...state.courses].sort((a,b)=>a.day-b.day||a.start-b.start)):'<p class="help">还没有课程，可以先添加一门。</p>','<button class="primary" data-act="add">添加课程</button>','manage');}
function openPeriods(after=null) {
  periodsAfter=after;periodDraft=state.periods.map(p=>({...p}));renderPeriods();
}
function renderPeriods() {
  sheet('作息时间',`<div id="form-error" class="error"></div><div class="count-bar"><div><strong>${periodDraft.length}</strong> <small>节 / 天</small></div><div class="counter"><button data-act="remove-period" aria-label="减少一节">−</button><button data-act="add-period" aria-label="增加一节">＋</button></div></div><p class="help">各节时间和时段均可修改。修改课间间隔，会将后面所有节次一起顺延；之后可单独调整下午、晚上的时间。</p>${periodDraft.map((p,i)=>`<section class="period-card"><div class="period-top"><b>第 ${i+1} 节</b><select data-period="${i}" data-prop="group" aria-label="第${i+1}节时段">${['上午','下午','晚上'].map(g=>`<option ${p.group===g?'selected':''}>${g}</option>`).join('')}</select></div><div class="period-time"><input type="time" data-period="${i}" data-prop="start" value="${p.start}" aria-label="第${i+1}节上课时间"><span>—</span><input type="time" data-period="${i}" data-prop="end" value="${p.end}" aria-label="第${i+1}节下课时间"></div>${i<periodDraft.length-1?`<label class="gap-row">下课后间隔 <input type="number" data-gap="${i}" min="0" max="600" value="${S.minutes(periodDraft[i+1].start)-S.minutes(p.end)}" aria-label="第${i+1}节下课间隔">分钟</label>`:''}</section>`).join('')}<button class="small-link" data-act="reset-periods">恢复学校默认 12 节作息</button>`,'<button class="primary" data-act="save-periods">保存作息</button>','periods');
}
window.receiveImport=function(value) {
  try {
    const raw=typeof value==='string'?JSON.parse(value):value;
    if(raw.error) throw Error(raw.error);
    const rejected=[];
    const parsed=(raw.courses||[]).flatMap(c=>{try{return [S.normalizeCourse({...c,source:'import'})];}catch(e){rejected.push((c.name||'未命名课程')+'：'+e.message);return [];}});
    if(!parsed.length) throw Error('没有识别到可用课程。请确认已进入“学期课表”，并点击查询。');
    pendingImport={...raw,courses:S.mergeSessions(parsed),warnings:[...(raw.warnings||[]),...rejected]};
    tab='schedule';render();openImportReview();
  } catch(e) { notify(e.message); }
};
function openImportReview() {
  if(!pendingImport)return;
  const maxWeek=Math.max(...pendingImport.courses.flatMap(c=>c.weeks));
  const maxPeriod=Math.max(...pendingImport.courses.map(c=>c.end));
  let html=`<div id="form-error" class="error"></div><div class="sticky-note">识别到 ${pendingImport.courses.length} 条上课安排，覆盖第 ${Math.min(...pendingImport.courses.flatMap(c=>c.weeks))}–${maxWeek} 周。</div>`;
  if(pendingImport.warnings.length) html+=`<div class="notice">${pendingImport.warnings.length} 项需要核对：<br>${pendingImport.warnings.slice(0,8).map(esc).join('<br>')}</div>`;
  if(maxPeriod>state.periods.length) html+=`<div class="notice">课表包含第 ${maxPeriod} 节，当前作息只有 ${state.periods.length} 节。请先增加节数。<button class="small-link" data-act="import-periods">调整作息</button></div>`;
  html+=field('学期名称','import-name',pendingImport.termLabel||state.semesterName)+field('第 1 周开始日期（开学日期）','import-start',state.semesterStart,'date')+'<p class="help">请选择实际开学日期，可以是任意星期几。开学当天算第 1 周，从下一个周一进入第 2 周；首周开学前不显示课程。</p>'+field('学期总周数','import-count',Math.max(state.totalWeeks,maxWeek),'number','min="1" max="60"');
  if(state.courses.length) html+='<label class="checkbox-row"><input type="checkbox" id="keep-manual" checked>保留手动添加和修改的课程</label><p class="help">本次导入更新原教务课程；导入前的完整课表会自动备份一次，可在设置中恢复。</p>';
  html+='<details class="import-details"><summary>查看识别到的 '+pendingImport.courses.length+' 条课程</summary>'+pendingImport.courses.map(c=>`<div class="course-item"><b>${esc(c.name)}</b><small>${days[c.day-1]} · 第 ${c.start}–${c.end} 节 · ${esc(c.location)}<br>${esc(S.formatWeeks(c.weeks))} 周${c.teacher?' · '+esc(c.teacher):''}</small></div>`).join('')+'</details>';
  sheet('确认导入',html,`<button class="primary" data-act="confirm-import" ${maxPeriod>state.periods.length?'disabled':''}>确认并生成周课表</button>`,'review');
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-act]');if(!button||button.disabled)return;
  const act=button.dataset.act;
  try {
    if(act==='tab'){tab=button.dataset.tab;render();window.scrollTo(0,0);}
    else if(act==='close')closeSheet();
    else if(act==='prev'||act==='next'){week=clampWeek(week+(act==='prev'?-1:1));render();}
    else if(act==='weeks')openWeeks();
    else if(act==='pick-week'){week=+button.dataset.week;closeSheet();render();}
    else if(act==='current-week'){week=clampWeek(currentWeek());closeSheet();render();if(currentWeek()<1||currentWeek()>state.totalWeeks)notify('当前日期不在本学期范围内');}
    else if(act==='open-school'){if(window.App)App.openImporter();else notify('请在安卓 App 中打开教务系统');}
    else if(act==='semester')openSemester();
    else if(act==='contact')sheet('微信联系','<div class="contact-card"><img class="contact-qr-large" src="wechat-contact.jpg" alt="微信联系二维码"><p class="help">可截图后，在微信“扫一扫”中从相册识别。</p></div>','','contact');
    else if(act==='save-semester'){
      const values=readSemester();
      if(state.courses.some(c=>c.weeks.some(n=>n>values.totalWeeks)))throw Error('部分课程的周次超过总周数，请先调整课程或增加总周数');
      persist({...state,...values});week=clampWeek(currentWeek());closeSheet();render();notify('学期设置已保存');
      const after=semesterAfter;semesterAfter=null;if(after)after();
    }
    else if(act==='add')openCourse();
    else if(act==='detail')openDetail(button.dataset.id);
    else if(act==='edit-course')openCourse(editingId);
    else if(act==='fill-weeks'){
      const mode=button.dataset.mode;let values=Array.from({length:state.totalWeeks},(_,i)=>i+1);
      if(mode==='odd')values=values.filter(n=>n%2===1);if(mode==='even')values=values.filter(n=>n%2===0);if(mode==='this')values=[week];
      $('course-weeks').value=values.length?S.formatWeeks(values):'';
    }
    else if(act==='save-course'){
      const existing=state.courses.find(c=>c.id===editingId);
      const c=S.normalizeCourse({id:editingId||'m-'+Date.now().toString(36),name:$('course-name').value,location:$('course-location').value,teacher:$('course-teacher').value,day:+$('course-day').value,start:+$('course-start').value,end:+$('course-end').value,weeks:$('course-weeks').value,source:'manual',originKey:existing?(existing.originKey||S.sessionKey(existing)):''});
      if(c.weeks.some(n=>n>state.totalWeeks))throw Error('课程周次超出本学期总周数');
      if(c.end>state.periods.length)throw Error('请先在作息设置中增加节数');
      persist({...state,courses:[...state.courses.filter(x=>x.id!==editingId),c]});closeSheet();render();notify('课程已保存');
    }
    else if(act==='delete-course'){
      const c=state.courses.find(x=>x.id===editingId);
      sheet('删除课程',`<p class="help">确定删除“${esc(c.name)}”的这条上课安排？所有所选周次都会删除。</p>`,'<button class="secondary" data-act="cancel-delete">返回</button><button class="danger" data-act="confirm-delete">确定删除</button>','delete');
    }
    else if(act==='cancel-delete')openDetail(editingId);
    else if(act==='confirm-delete'){persist({...state,courses:state.courses.filter(x=>x.id!==editingId)});closeSheet();render();notify('课程已删除');}
    else if(act==='manage')openManage();
    else if(act==='conflict'){
      const c=S.clusters(state.courses,week,+button.dataset.day,state.semesterStart).find(c=>c.start===+button.dataset.start);
      sheet('重叠的课程','<p class="help">这些课程在当前周的节次重叠，请逐项核对。</p>'+courseList(c.courses),'','conflict');
    }
    else if(act==='periods')openPeriods();
    else if(act==='import-periods')openPeriods(()=>openImportReview());
    else if(act==='add-period'){
      if(periodDraft.length>=24)throw Error('每天最多设置 24 节课');
      const last=periodDraft[periodDraft.length-1],start=S.minutes(last.end)+5;
      periodDraft.push({start:S.clock(start),end:S.clock(start+40),group:last.group});renderPeriods();
      document.querySelector('.sheet-body').scrollTop=99999;
    }
    else if(act==='remove-period'){
      if(periodDraft.length<=1)throw Error('每天至少保留 1 节课');
      if(state.courses.some(c=>c.end>=periodDraft.length))throw Error('最后一节仍有课程，请先调整对应课程');
      periodDraft.pop();renderPeriods();
    }
    else if(act==='reset-periods'){periodDraft=S.defaultPeriods();renderPeriods();notify('已填入默认作息，点击保存后生效');}
    else if(act==='save-periods'){
      S.validatePeriods(periodDraft);
      if(state.courses.some(c=>c.end>periodDraft.length))throw Error('当前节数无法容纳已有课程');
      persist({...state,periods:periodDraft.map(p=>({...p}))});closeSheet();render();notify('作息时间已保存');
      const after=periodsAfter;periodsAfter=null;if(after)after();
    }
    else if(act==='confirm-import'){
      const values=readSemester('import');
      if(pendingImport.courses.some(c=>c.weeks.some(n=>n>values.totalWeeks)))throw Error('总周数小于导入课程的上课周次');
      const keep=$('keep-manual')?$('keep-manual').checked:true;
      const manual=keep?state.courses.filter(c=>c.source==='manual'):[];
      if(manual.some(c=>c.weeks.some(n=>n>values.totalWeeks)))throw Error('保留的手动课程超出新学期周数，请调整总周数');
      const keys=new Set(manual.map(c=>c.originKey||S.sessionKey(c)));
      const imported=pendingImport.courses.filter(c=>!keys.has(S.sessionKey(c)));
      persist({...state,...values,courses:[...manual,...imported],lastImportedAt:new Date().toISOString(),backup:{...state,backup:null}});
      pendingImport=null;week=clampWeek(currentWeek());tab='schedule';closeSheet();render();window.scrollTo(0,0);notify('已生成周课表，断网也能查看');
    }
    else if(act==='restore')sheet('恢复上次课表','<p class="help">恢复到最近一次导入之前的课程、作息和学期设置。导入之后所做的修改将被替换。</p>','<button class="secondary" data-act="close">取消</button><button class="danger" data-act="confirm-restore">恢复课表</button>','restore');
    else if(act==='confirm-restore'){const restored=state.backup;if(!restored)throw Error('没有可恢复的备份');persist({...restored,backup:null});week=clampWeek(currentWeek());closeSheet();render();notify('上次课表已恢复');}
  }catch(e){showError(e.message);}
});
document.addEventListener('change',event=>{
  const el=event.target;
  try {
    if(el.dataset.period!==undefined){periodDraft[+el.dataset.period][el.dataset.prop]=el.value;const y=document.querySelector('.sheet-body').scrollTop;renderPeriods();document.querySelector('.sheet-body').scrollTop=y;}
    if(el.dataset.gap!==undefined){periodDraft=S.changeGap(periodDraft,+el.dataset.gap,+el.value);const y=document.querySelector('.sheet-body').scrollTop;renderPeriods();document.querySelector('.sheet-body').scrollTop=y;}
  }catch(e){showError(e.message);}
});
let touchStart=null;
document.addEventListener('touchstart',e=>{if(tab==='schedule'&&!modalType&&e.target.closest('.schedule-wrap'))touchStart={x:e.touches[0].clientX,y:e.touches[0].clientY};else touchStart=null;},{passive:true});
document.addEventListener('touchend',e=>{if(!touchStart)return;const dx=e.changedTouches[0].clientX-touchStart.x,dy=e.changedTouches[0].clientY-touchStart.y;touchStart=null;if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*2){week=clampWeek(week+(dx<0?1:-1));render();}},{passive:true});
window.handleBack=function(){if(modalType){closeSheet();return true;}if(tab!=='schedule'){tab='schedule';render();return true;}return false;};
render();
