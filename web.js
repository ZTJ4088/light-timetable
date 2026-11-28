'use strict';
// Web-only integration. The Android assets and signing files are unchanged.
let offlineReady=false, offlineProblem='', installPrompt=null;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const offlineText=()=>offlineReady?'离线资源已就绪，可以断网查看课表':offlineProblem||'正在准备离线资源，请保持联网';
const offlineNote=()=>'<p class="offline-note" data-offline-status>'+esc(offlineText())+'</p>';
const originalSchedule=renderSchedule;
renderSchedule=function(){
  let html=originalSchedule().replace(' · 离线可查看',' · 保存在此设备').replace('轻点导入，就能随时离线查看本周课程。','读取课表后粘贴确认，保存本周课程。');
  const banner=standalone()?offlineNote():`<div class="web-banner"><div><p>添加到主屏幕<br><small>从桌面打开，像 App 一样使用</small></p><button data-web="install">添加方法</button></div>${offlineNote()}</div>`;
  return html.replace('</header>','</header>'+banner);
};
renderImportPage=function(){
  return renderHeader('导入课表','在这台手机上完成，无需安卓中转')+`<div class="content">
    <section class="card"><span class="pill">首次设置一次</span><h2 style="margin-top:16px">登录后，带回你的课表</h2>
      <div class="steps">
        <div class="step"><div><b>准备“读取课表”快捷指令</b><p>首次按下面的说明设置，以后可以重复使用。</p></div></div>
        <div class="step"><div><b>在 Safari 打开学期课表</b><p>自行登录、完成验证码。进入学生课表查询，选择学年、学期和“学期课表”，点击查询。</p></div></div>
        <div class="step"><div><b>分享，读取，再回来粘贴</b><p>在 Safari 的分享菜单运行“读取课表”。回到主屏幕上的轻课表，粘贴结果并核对。</p></div></div>
      </div>
      <button class="secondary full" data-web="setup">首次设置导入工具</button>
      <a class="primary full" href="${S.SCHOOL_URL}" target="_blank" rel="noopener noreferrer">打开学校教务系统</a>
      <p class="help">若在 App 内浏览器打开，请转到 Safari 后使用快捷指令。</p>
    </section>
    <section class="card"><h3>粘贴读取结果</h3><p>运行快捷指令后，结果会复制到剪贴板。允许粘贴，或在输入框内长按粘贴。</p>
      <label class="form-field"><span>课表内容</span><textarea id="web-import-text" placeholder="在这里粘贴读取结果" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea></label>
      <div id="web-import-error" class="error" role="alert"></div>
      <div class="button-row"><button class="secondary" data-web="paste">从剪贴板粘贴</button><button class="primary" data-web="review">识别并核对</button></div>
    </section>
    <section class="card"><h3>确认后保存到这台手机</h3><p>保留分段周次、单双周和节次。学校调课后，重新读取并导入。</p><p>轻课表不收集教务账号、密码和验证码。课表保存在当前浏览器或主屏幕 App 的本地空间，清除网站数据会丢失课表。</p><p>建议先添加到主屏幕，再从主屏幕打开并导入，以后都从同一入口使用。</p>${offlineNote()}${state.lastImportedAt?'<p>上次导入：'+esc(new Date(state.lastImportedAt).toLocaleString())+'</p>':''}</section>
  </div>`;
};
const originalSettings=renderSettings;
renderSettings=function(){
  return originalSettings().replace('0.1.2 试用版','1.0 免费网页版').replace('查看课表无需联网。','离线资源准备完成后，查看课表无需联网。')
    .replace('<section class="card contact-card">',`<section class="card"><h3>主屏幕与离线使用</h3><button class="secondary full" data-web="install">查看添加方法</button>${offlineNote()}<p>课表仅保存在此设备。请勿清除轻课表的网站数据；Safari 与主屏幕入口的数据可能相互独立，请固定使用同一入口。</p><button class="small-link" data-web="retry-offline">重新检查离线资源</button></section><section class="card contact-card">`);
};
function installGuide(){
  sheet('添加到手机主屏幕',`<p class="help">这是免费网页版，无需购买苹果开发者会员或安装证书。</p><ol class="guide-list"><li>用 <b>Safari</b> 打开轻课表网址。</li><li>点击浏览器的<b>分享</b>按钮，再选择<b>添加到主屏幕</b>。如果有“作为网页 App 打开”，保持开启。</li><li>在主屏幕找到“轻课表”，打开后保持联网，等待“离线资源已就绪”。</li><li>在主屏幕的轻课表里导入或添加课程。以后从这个图标打开即可。</li></ol><p class="help">如果分享菜单没有该选项，请查看“编辑操作”。安卓浏览器也可以使用本网页版。</p>${offlineNote()}`,
    installPrompt?'<button class="primary" data-web="install-now">添加到主屏幕</button>':'<button class="primary" data-act="close">知道了</button>','web-install');
}
async function setupGuide(){
  sheet('设置“读取课表”',`<p class="help">只需设置一次。以后在学校课表页面通过 Safari 分享菜单运行。</p>
    <ol class="guide-list"><li>打开 iPhone 的<b>快捷指令</b> App，新建一个快捷指令，命名为<b>读取课表</b>。</li><li>打开快捷指令的<b>详细信息</b>，启用<b>在共享表单中显示</b>，接收类型选择 <b>Safari 网页</b>。</li><li>添加<b>在网页上运行 JavaScript</b>操作，输入选择<b>快捷指令输入</b>。删除默认代码，把下方代码完整粘贴进去。</li><li>在它后面添加<b>拷贝至剪贴板</b>操作，内容使用上一操作的结果，然后保存。</li><li>在 Safari 的学校学期课表页点击<b>分享 → 读取课表</b>，按系统提示允许本次网页操作。</li></ol>
    <button class="primary full" data-web="copy-script" disabled>复制导入代码</button><textarea id="shortcut-code" class="guide-code" readonly aria-label="快捷指令导入代码">正在载入…</textarea><p id="shortcut-status" class="help" role="status"></p>
    <p class="help">若系统提示不允许运行脚本，请按提示在“快捷指令”的高级设置中允许运行脚本。读取不到时，检查是否已进入学期课表并点击查询；不会覆盖已保存的课程。</p>
    <a class="small-link" href="https://support.apple.com/zh-cn/guide/shortcuts/apdb71a01d93/ios" target="_blank" rel="noopener noreferrer">苹果官方快捷指令说明</a>`,'<button class="primary" data-act="close">设置好了</button>','web-setup');
  try{
    const response=await fetch('shortcut-import.js',{cache:'no-cache'});
    if(!response.ok)throw Error('导入工具载入失败，请联网后重试');
    const code=await response.text();
    if(!code.includes('completion(')||code.trimStart().startsWith('<'))throw Error('没有读到导入代码，请刷新后重试');
    if(!$('shortcut-code'))return;
    $('shortcut-code').value=code;document.querySelector('[data-web="copy-script"]').disabled=false;
    $('shortcut-status').textContent='代码已就绪。它只读取当前学校页面的课表，不读取登录密码。';
  }catch(e){if($('shortcut-status'))$('shortcut-status').textContent=e.message;}
}
function validateWebImport(text){
  if(!text.trim())throw Error('请先粘贴快捷指令读取的结果');
  if(text.length>2_000_000)throw Error('内容过大，请只粘贴课表读取结果');
  let raw;try{raw=JSON.parse(text);}catch{throw Error('内容无法识别，请运行“读取课表”后粘贴完整结果');}
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('这不是课表读取结果');
  if(raw.error)throw Error(String(raw.error).slice(0,600));
  if(!Array.isArray(raw.courses)||!raw.courses.length||raw.courses.length>2000)throw Error('读取结果没有有效课程，或课程数量异常');
  // Keep only timetable fields before passing to the existing confirmation flow.
  return {termLabel:String(raw.termLabel||'').slice(0,150),sourceKind:'Safari 课表读取',
    warnings:(Array.isArray(raw.warnings)?raw.warnings:[]).slice(0,100).map(x=>String(x).slice(0,600)),
    courses:raw.courses.map(c=>{
      if(!c||typeof c!=='object'||Array.isArray(c))throw Error('课程数据不完整，请重新读取');
      return {name:String(c.name||'').slice(0,200),teacher:String(c.teacher||'').slice(0,200),location:String(c.location||'').slice(0,400),day:c.day,start:c.start,end:c.end,weeks:c.weeks};
    })};
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-web]');if(!button||button.disabled)return;
  try{
    const action=button.dataset.web;
    if(action==='install')installGuide();
    else if(action==='install-now'&&installPrompt){await installPrompt.prompt();installPrompt=null;closeSheet();}
    else if(action==='setup')await setupGuide();
    else if(action==='copy-script'){
      try{await navigator.clipboard.writeText($('shortcut-code').value);$('shortcut-status').textContent='代码已复制，去快捷指令中粘贴即可。';}
      catch{ $('shortcut-code').focus();$('shortcut-code').select();$('shortcut-code').setSelectionRange(0,$('shortcut-code').value.length);$('shortcut-status').textContent='请长按代码，选择“全选”后“拷贝”。';}
    }
    else if(action==='paste'){
      try{$('web-import-text').value=await navigator.clipboard.readText();$('web-import-error').textContent='';}
      catch{$('web-import-text').focus();$('web-import-error').textContent='请在输入框内长按，选择“粘贴”。';}
    }
    else if(action==='review'){
      $('web-import-error').textContent='';const value=validateWebImport($('web-import-text').value);window.receiveImport(value);
    }
    else if(action==='retry-offline')await prepareOffline();
  }catch(e){if($('web-import-error'))$('web-import-error').textContent=e.message;else notify(e.message);}
});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
function refreshOffline(){document.querySelectorAll('[data-offline-status]').forEach(el=>el.textContent=offlineText());}
async function prepareOffline(){
  offlineProblem='';refreshOffline();
  if(!('serviceWorker' in navigator)||!window.isSecureContext){offlineProblem='当前入口无法准备离线资源，请通过 HTTPS 网址打开';refreshOffline();return;}
  try{
    const registration=await navigator.serviceWorker.register('sw.js',{scope:'./',updateViaCache:'none'});
    const ready=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('离线资源仍未就绪，请保持联网后重试')),20000))]);
    const worker=ready.active;
    if(worker){const channel=new MessageChannel();channel.port1.onmessage=e=>{if(e.data?.type==='OFFLINE_READY'){offlineReady=e.data.ready===true;offlineProblem=offlineReady?'':'离线资源不完整，请联网后重试';refreshOffline();channel.port1.close();}};worker.postMessage({type:'CHECK_OFFLINE'},[channel.port2]);}
    registration.addEventListener('updatefound',()=>{const next=registration.installing;next?.addEventListener('statechange',()=>{if(next.state==='installed'&&navigator.serviceWorker.controller)notify('新版本已准备好，关闭所有轻课表窗口后重新打开即可更新');});});
  }catch{offlineProblem=offlineReady?'':'离线资源未就绪，请保持联网后点“重新检查离线资源”';refreshOffline();}
}
render();
prepareOffline();
