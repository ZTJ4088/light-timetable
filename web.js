'use strict';
// Web-only integration. The Android assets and signing files are unchanged.
let offlineReady=false, offlineProblem='', installPrompt=null;
let siteRegistration=null, updateStatus='', applyingUpdate=false;
function updatePanel(){return `<p class="help" data-update-status>${esc(updateStatus||'联网打开会自动下载新版本，课表和作息继续保留。')}</p><button class="secondary full" data-web="check-update">检查更新</button><button class="primary full" data-web="apply-update" ${siteRegistration?.waiting?'':'hidden'}>更新并重新打开</button>`;}
function refreshUpdate(){
  document.querySelectorAll('[data-update-status]').forEach(el=>el.textContent=updateStatus||'联网打开会自动下载新版本，课表和作息继续保留。');
  document.querySelectorAll('[data-web="apply-update"]').forEach(el=>{el.hidden=!siteRegistration?.waiting;el.disabled=applyingUpdate;});
}
function watchUpdate(registration){
  function ready(){if(registration.waiting){updateStatus='新版本已准备好，点下面的按钮更新。已保存的课表不会删除。';refreshUpdate();}}
  function watch(worker){worker?.addEventListener('statechange',()=>{if(worker.state==='installed')ready();});}
  ready();watch(registration.installing);
  registration.addEventListener('updatefound',()=>watch(registration.installing));
}
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const offlineText=()=>offlineReady?'离线资源已就绪，可以断网查看课表':offlineProblem||'正在准备离线资源，请保持联网';
const offlineNote=()=>'<p class="offline-note" data-offline-status>'+esc(offlineText())+'</p>';
const originalSchedule=renderSchedule;
renderSchedule=function(){
  let html=originalSchedule().replace(' · 离线可查看',' · 保存在此设备').replace('登录学校教务系统，打开学期课表。<br>轻点导入，就能随时离线查看本周课程。','将教务系统导出的学期课表 PDF 导入，<br>核对后生成每周课程，随时离线查看。');
  const banner=standalone()?offlineNote():`<div class="web-banner"><div><p>添加到主屏幕<br><small>从桌面打开，像 App 一样使用</small></p><button data-web="install">添加方法</button></div>${offlineNote()}</div>`;
  return html.replace('</header>','</header>'+banner);
};
renderImportPage=function(){
  return renderHeader('导入课表','柳州职业技术大学 · 学期课表 PDF')+`<div class="content">
    <section class="card"><h2>导入学期课表 PDF</h2>
      <p>登录教务系统，打开学期课表，用“打印 / 导出”保存为 PDF，再回到这里选择文件。</p>
      <a class="secondary full" href="${S.SCHOOL_URL}" target="_blank" rel="noopener noreferrer">打开教务系统</a>
      <label class="primary full pdf-picker" for="pdf-file" tabindex="0" role="button">选择 PDF 课表</label>
      <input id="pdf-file" class="file-input" type="file" accept="application/pdf,.pdf" aria-label="选择 PDF 课表">
      <p id="pdf-status" class="help" role="status" aria-live="polite">支持学校导出的文字版课表 PDF，文件不超过 8 MB。</p>
    </section>
    <section class="card"><h3>核对后，生成每周课表</h3><p>保留分段周次、单双周和节次。学校调课后，重新导出 PDF 并导入。</p><p>PDF 只在这台设备上解析，不上传服务器。识别失败不会改动已保存的课程。</p><p>建议从主屏幕的轻课表导入和查看，固定使用同一入口。清除网站数据会丢失本地课表。</p>${offlineNote()}${state.lastImportedAt?'<p>上次导入：'+esc(new Date(state.lastImportedAt).toLocaleString())+'</p>':''}</section>
  </div>`;
};
const originalSettings=renderSettings;
renderSettings=function(){
  return originalSettings().replace('0.1.2 试用版','1.2.1 免费网页版').replace('查看课表无需联网。','离线资源准备完成后，查看课表无需联网。')
    .replace('<section class="card contact-card">',`<section class="card"><h3>主屏幕与离线使用</h3><button class="secondary full" data-web="install">查看添加方法</button>${offlineNote()}<p>课表仅保存在此设备。请勿清除轻课表的网站数据；Safari 与主屏幕入口的数据可能相互独立，请固定使用同一入口。</p><button class="small-link" data-web="retry-offline">重新检查离线资源</button></section><section class="card"><h3>版本与更新</h3>${updatePanel()}</section><section class="card contact-card">`);
};
function installGuide(){
  sheet('添加到手机主屏幕',`<p class="help">这是免费网页版，无需购买苹果开发者会员或安装证书。</p><ol class="guide-list"><li>用 <b>Safari</b> 打开轻课表网址。</li><li>点击浏览器的<b>分享</b>按钮，再选择<b>添加到主屏幕</b>。如果有“作为网页 App 打开”，保持开启。</li><li>在主屏幕找到“轻课表”，打开后保持联网，等待“离线资源已就绪”。</li><li>在主屏幕的轻课表里导入或添加课程。以后从这个图标打开即可。</li></ol><p class="help">如果分享菜单没有该选项，请查看“编辑操作”。安卓浏览器也可以使用本网页版。</p>${offlineNote()}`,
    installPrompt?'<button class="primary" data-web="install-now">添加到主屏幕</button>':'<button class="primary" data-act="close">知道了</button>','web-install');
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-web]');if(!button||button.disabled)return;
  try{
    const action=button.dataset.web;
    if(action==='install')installGuide();
    else if(action==='install-now'&&installPrompt){await installPrompt.prompt();installPrompt=null;closeSheet();}
    else if(action==='retry-offline')await prepareOffline();
    else if(action==='check-update'){
      button.disabled=true;updateStatus='正在检查更新…';refreshUpdate();
      try{
        if(!navigator.onLine)throw Error('请联网后检查更新');
        if(!siteRegistration)await prepareOffline();
        if(!siteRegistration)throw Error('更新服务尚未就绪，请重新打开后重试');
        await siteRegistration.update();
        updateStatus=siteRegistration.waiting?'新版本已准备好，可以更新。':siteRegistration.installing?'正在下载新版本，请稍候…':'当前没有待安装的更新。';
      }catch(e){updateStatus='检查更新失败：'+e.message;}
      finally{button.disabled=false;refreshUpdate();}
    }
    else if(action==='apply-update'&&siteRegistration?.waiting){
      applyingUpdate=true;updateStatus='正在更新，已保存的课表会保留…';refreshUpdate();
      siteRegistration.waiting.postMessage({type:'APPLY_UPDATE'});
    }
  }catch(e){notify(e.message);}
});
document.addEventListener('change',async event=>{
  if(event.target.id!=='pdf-file')return;
  const file=event.target.files&&event.target.files[0];
  if(!file)return;
  const status=$('pdf-status');
  const picker=document.querySelector('.pdf-picker');
  event.target.disabled=true;if(picker)picker.setAttribute('aria-disabled','true');
  status.textContent='正在读取 PDF…';
  try{
    if(!window.LightPdfImport)throw Error('PDF 导入工具没有加载，请刷新页面后重试');
    if(file.size>8*1024*1024)throw Error('PDF 太大，请只导出课表页');
    const buffer=await file.arrayBuffer();
    const value=await window.LightPdfImport.parse(buffer);
    if(value.error)throw Error(value.error);
    if(!value.courses||!value.courses.length)throw Error('PDF 里没有读到课程');
    status.textContent='识别到 '+value.courses.length+' 条上课安排，正在打开核对页…';
    if(!status.isConnected)return;
    window.receiveImport(value);
  }catch(e){
    if(status.isConnected)status.textContent=e.message;
  }finally{
    event.target.value='';event.target.disabled=false;if(picker)picker.removeAttribute('aria-disabled');
  }
});
document.addEventListener('keydown',event=>{if(event.target.matches('.pdf-picker')&&(event.key==='Enter'||event.key===' ')){event.preventDefault();const input=$('pdf-file');if(input&&!input.disabled)input.click();}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applyingUpdate)location.reload();});
function refreshOffline(){document.querySelectorAll('[data-offline-status]').forEach(el=>el.textContent=offlineText());}
async function prepareOffline(){
  offlineProblem='';refreshOffline();
  if(!('serviceWorker' in navigator)||!window.isSecureContext){offlineProblem='当前入口无法准备离线资源，请通过 HTTPS 网址打开';refreshOffline();return;}
  try{
    const registration=await navigator.serviceWorker.register('sw.js',{scope:'./',updateViaCache:'none'});
    if(siteRegistration!==registration){siteRegistration=registration;watchUpdate(registration);}
    const ready=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('离线资源仍未就绪，请保持联网后重试')),20000))]);
    const worker=ready.active;
    if(worker){const channel=new MessageChannel();channel.port1.onmessage=e=>{if(e.data?.type==='OFFLINE_READY'){offlineReady=e.data.ready===true;offlineProblem=offlineReady?'':'离线资源不完整，请联网后重试';refreshOffline();channel.port1.close();}};worker.postMessage({type:'CHECK_OFFLINE'},[channel.port2]);}
  }catch{offlineProblem=offlineReady?'':'离线资源未就绪，请保持联网后点“重新检查离线资源”';refreshOffline();}
}
render();
prepareOffline();
