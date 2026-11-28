/* Runs only when the user presses Import on the school timetable page. */
(function () {
  'use strict';
  let finished=false;
  function finish(value){if(finished)return;finished=true;clearTimeout(deadline);completion(JSON.stringify(value));}
  const deadline=setTimeout(()=>finish({error:'读取超时，请打开学期课表并完成查询后重试。'}),8000);
  if(location.hostname!=='zfjw.lzzy.net'){finish({error:'请在学校教务系统的学期课表页面运行此快捷指令。'});return;}
  const compact=s=>String(s==null?'':s).replace(/\s+/g,' ').trim();
  const warnings=[];
  function descendants(win,depth=0) {
    const result=[win];
    if(depth>=3)return result;
    try { for(const frame of win.document.querySelectorAll('iframe,frame')) {
      try { if(frame.contentWindow.document)result.push(...descendants(frame.contentWindow,depth+1)); }catch(_){}
    }}catch(_){}
    return result;
  }
  function getValue(doc,id) { const el=doc.querySelector('#'+id+',select[name="'+id+'"],input[name="'+id+'"]');return el?el.value:''; }
  function getLabel(doc,id) { const el=doc.querySelector('#'+id+',select[name="'+id+'"]');return el&&el.selectedOptions?compact(el.selectedOptions[0]?.textContent):getValue(doc,id); }
  function sectionGroups(value) {
    const s=compact(value).replace(/[第节次\s()（）\[\]]/g,'').replace(/[~～－—至]/g,'-').replace(/[，、]/g,',');
    const parts=s.split(','), nums=[];
    for(const part of parts) {
      const m=part.match(/^(\d{1,2})(?:-(\d{1,2}))?$/);
      if(!m)throw Error('节次格式无法识别');
      const a=+m[1],b=+(m[2]||m[1]);
      if(a<1||b>24||b<a)throw Error('节次超出范围');
      for(let n=a;n<=b;n++)nums.push(n);
    }
    const values=[...new Set(nums)].sort((a,b)=>a-b), groups=[];
    for(const n of values) {
      const last=groups[groups.length-1];
      if(last&&last.end===n-1)last.end=n;else groups.push({start:n,end:n});
    }
    return groups;
  }
  function dayValue(value) {
    const s=compact(value);if(/^[1-7]$/.test(s))return +s;
    const m=s.match(/(?:星期|周)([一二三四五六日天])/);
    return m?('一二三四五六日'.indexOf(m[1]==='天'?'日':m[1])+1):0;
  }
  function readApi(data) {
    let rows=Array.isArray(data)?data:(data?.kbList||data?.data?.kbList||data?.data?.courses);
    if(!Array.isArray(rows)||!rows.length)return [];
    const courses=[];
    for(const row of rows) {
      if(!row||typeof row!=='object'){warnings.push('一条课程数据格式不完整，已跳过');continue;}
      const name=compact(row.kcmc||row.courseName||row.name);
      try {
        const day=dayValue(row.xqj||row.xqjmc||row.weekday||row.day);
        const weeks=compact(row.zcd||row.zcsm||row.weeksText||row.weeks);
        if(!name||!day||!weeks)throw Error('缺少课程名称、星期或周次');
        const sections=sectionGroups(row.jcs||row.jc||row.jcsm||row.sections||((row.start&&row.end)?row.start+'-'+row.end:''));
        for(const section of sections) courses.push({name,day,weeks,...section,location:compact(row.cdmc||row.jxcdmc||row.classroom||row.location),teacher:compact(row.xm||row.jsxm||row.teacher)});
      }catch(e){warnings.push((name||'未命名课程')+'：'+e.message);}
    }
    return courses;
  }
  function labeled(block,labels) {
    for(const el of block.querySelectorAll('[title],[data-original-title]')) {
      const title=compact(el.getAttribute('title')||el.getAttribute('data-original-title'));
      if(labels.some(label=>title.includes(label))) {
        const candidate=compact(el.textContent||el.nextElementSibling?.textContent);
        if(candidate&&!labels.includes(candidate))return candidate.replace(/^(?:教师|老师|周次|节次|上课地点|上课时间|教室)[:：]?\s*/,'');
      }
    }
    const text=block.innerText||block.textContent||'';
    for(const line of text.split(/\n/)) {
      for(const label of labels) { const prefix=label+'：';if(line.trim().startsWith(prefix))return line.trim().slice(prefix.length).trim(); }
    }
    return '';
  }
  function readDom(doc) {
    const courses=[];
    let blocks=[...doc.querySelectorAll('.timetable_con, .kbcontent, .kb-content, [data-course-name]')];
    // Avoid parsing nested wrappers twice.
    blocks=blocks.filter(b=>!blocks.some(other=>other!==b&&b.contains(other)));
    for(const block of blocks) {
      const lines=(block.innerText||block.textContent||'').split(/\n/).map(compact).filter(Boolean);
      const cell=block.closest('td'), id=cell?.id||'', match=id.match(/^(\d+)[-_](\d+)$/);
      const name=compact(block.dataset.courseName||block.querySelector('.title,.course-title,.kcmc')?.textContent||lines[0]);
      try {
        let day=dayValue(block.dataset.day||cell?.dataset.day||'');
        if(!day&&match&&+match[1]>=1&&+match[1]<=7)day=+match[1];
        if(!day&&cell) {
          const table=cell.closest('table');
          const header=table?.rows[0];
          if(header&&header.cells.length===8&&cell.parentElement.cells.length===8)day=cell.cellIndex;
        }
        let weeks=block.dataset.weeks||labeled(block,['周次']);
        if(!weeks)weeks=lines.find(line=>/^(?:第)?\d[\d\s,，、\-~～第周单双()（）]*周[\d\s,，、\-~～第周单双()（）]*$/.test(line))||'';
        let sections=block.dataset.sections||labeled(block,['节次']);
        if(!sections) {
          const all=lines.join(' '), m=all.match(/[（(]?第?(\d{1,2}(?:\s*[-,，、]\s*\d{1,2})*)节[）)]?/);
          if(m)sections=m[1];
        }
        if(!sections&&cell&&match) {
          const span=+(cell.getAttribute('rowspan')||1), siblings=cell.querySelectorAll('.timetable_con,.kbcontent,.kb-content');
          // A single block in an explicit section cell is unambiguous; stacked blocks need metadata/API.
          if(siblings.length<=1 && +match[2]>=1)sections=match[2]+'-'+(+match[2]+span-1);
        }
        if(!name||!day||!weeks||!sections)throw Error('无法确定星期、周次或节次，未自动猜测');
        const teacher=labeled(block,['教师','老师'])||compact(block.querySelector('.teacher,.jsxm')?.textContent);
        const location=labeled(block,['上课地点','教室','场地'])||compact(block.querySelector('.location,.cdmc')?.textContent)||lines.find(line=>/校区|教学楼|[A-Z]\d{3}/i.test(line))||'';
        for(const section of sectionGroups(sections))courses.push({name,teacher,location,day,weeks,...section});
      }catch(e){warnings.push((name||'某条课程')+'：'+e.message);}
    }
    return courses;
  }
  async function collect() {
    const windows=descendants(window);
    for(const win of windows) {
      const doc=win.document;
      const year=getValue(doc,'xnm'),term=getValue(doc,'xqm');
      const termLabel=year?(getLabel(doc,'xnm')+' 学年 · 第 '+getLabel(doc,'xqm')+' 学期'):'';
      const looksLikeTimetable=win.location.pathname.includes('/kbcx/')||doc.querySelector('.timetable_con,.kbcontent,#kbgrid_table_0,#kbgrid_table_1,[data-course-name]');
      if(!looksLikeTimetable)continue;
      let courses=[];
      // Read already-loaded course data, never credentials or the whole window object.
      for(const key of ['kbList','kbcxData','kbData']) {
        try { if(win[key])courses=readApi(win[key]); }catch(_){}
        if(courses.length)break;
      }
      let sourceKind='页面课表数据';
      if(!courses.length&&year&&term) {
        const index=win.location.pathname.indexOf('/kbcx/');
        const prefix=index>=0?win.location.pathname.slice(0,index):'';
        const url=prefix+'/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N2151';
        const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),4000);
        try {
          // This is the school's timetable QUERY endpoint, within the user's own logged-in session.
          const response=await win.fetch(url,{method:'POST',credentials:'same-origin',signal:controller.signal,
            headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','X-Requested-With':'XMLHttpRequest'},
            body:new URLSearchParams({xnm:year,xqm:term,kzlx:'ck',kblx:'1'}).toString()});
          if(response.ok)courses=readApi(await response.json());
          if(courses.length)sourceKind='教务课表查询';
        }catch(_){}finally{clearTimeout(timer);}
      }
      if(!courses.length){courses=readDom(doc);sourceKind='学期课表页面';}
      if(courses.length)return {courses,termLabel,warnings:[...new Set(warnings)],sourceKind};
    }
    return {error:warnings.length?'识别不完整：'+warnings.slice(0,3).join('；')+'。请进入学期课表并重新查询后再试。':'当前页面没有可识别的学期课表。请登录后进入“学生课表查询”，选择“学期课表”并点击查询，再通过 Safari 分享菜单运行“读取课表”。'};
  }
  collect().then(value=>{finish(value);}).catch(()=>{finish({error:'读取课表失败，请确认页面已加载完成，再试一次。'});});
})();
