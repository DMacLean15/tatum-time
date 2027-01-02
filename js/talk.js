/* Page jumps, share buttons, reactions and comments. Used by the homepage (js/app.js) and by
   every article page (build-pages.js), so both always work the same way. The settings for
   comments and for Dan's e-mails are in here too: see SETUP-COMMENTS.txt.
   Loaded with defer, before app.js. */
function escHtml(s){
  return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/* ============ PAGE JUMPS ============
   Every jump goes through jumpTo(), so it always ends right under the menu (and under the
   green bar on game days). Scores, the fan vote and photos load whenever they're ready and
   push the page around: the target is measured again on every step, and it stays in place
   after the landing until the visitor moves the page themselves.
   el = where to (nothing = all the way up, or a function that says [element, space above it]
   anew on every step), o.now = no ride, o.gap = space above it, o.mid = in the middle of the
   screen, for small cards. */
let endJump=function(){};
const CALM=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
/* how much of the screen the menu and the game day bar cover while scrolling */
function stuckHeight(){
  let h=0;
  document.querySelectorAll('header,.gameday-bar').forEach(function(el){
    const s=getComputedStyle(el);
    if(s.position==='sticky'&&s.display!=='none') h=Math.max(h,(parseFloat(s.top)||0)+el.offsetHeight);
  });
  return h;
}
function jumpTo(el,o){
  endJump(); o=o||{};
  const takeOver=['wheel','touchstart','mousedown','keydown'], from=window.pageYOffset, t0=performance.now(), root=document.documentElement;
  let y=from, top=0, frame=0, timer=0, sizes=null;
  function aim(){
    const to=typeof el==='function'?el():[el,o.gap||0]; if(!to[0]) return top=0;
    const box=to[0].getBoundingClientRect(), stuck=stuckHeight(), free=window.innerHeight-stuck;
    top=box.top+window.pageYOffset;
    return Math.max(0,Math.round(top-stuck-(o.mid&&box.height<free?(free-box.height)/2:to[1])));
  }
  function go(to){ window.scrollTo(0,to); y=window.pageYOffset; }
  const ms=o.now||CALM?0:Math.min(650,300+Math.abs(aim()-from)*.12);
  function step(now){
    const t=ms?Math.min(1,Math.max(0,(now-t0)/ms)):1, ease=t<.5?4*t*t*t:1-Math.pow(2-2*t,3)/2;
    go(from+(aim()-from)*ease);
    if(t<1){ frame=requestAnimationFrame(step); return; }
    // landed: hold the place while the rest of the page is still loading
    if(window.ResizeObserver){ sizes=new ResizeObserver(hold); sizes.observe(document.body); }
    window.addEventListener('scroll',moved,{passive:true});
    let left=50; timer=setInterval(function(){ if(left--) hold(); else end(); },300);   // 15 seconds
  }
  function hold(){ const to=aim(); if(Math.abs(to-window.pageYOffset)>1) go(to); }
  function moved(){   // the page moved although nothing in it changed = the visitor pulled the scrollbar
    const was=top; aim();
    if(Math.abs(top-was)>1||atHash()) hold(); else if(Math.abs(window.pageYOffset-y)>2) end();
  }
  function atHash(){   // ... or the browser went to the place in the address on its own (Safari, after a reload)
    const at=hashPlace();
    return at&&Math.abs(at.getBoundingClientRect().top-parseFloat(getComputedStyle(root).scrollPaddingTop))<3;
  }
  function end(){
    cancelAnimationFrame(frame); clearInterval(timer); if(sizes) sizes.disconnect();
    window.removeEventListener('scroll',moved); root.style.overflowAnchor='';
    takeOver.forEach(function(n){ window.removeEventListener(n,end,true); });
    if(endJump===end) endJump=function(){};
  }
  endJump=end;
  root.style.overflowAnchor='none';   // or the browser would correct the position a second time
  takeOver.forEach(function(n){ window.addEventListener(n,end,{capture:true,passive:true}); });
  if(ms) frame=requestAnimationFrame(step); else step(t0);
}
/* the place on the page that the address points to (#about) */
function hashPlace(){ const id=location.hash.slice(1); return id?document.getElementById(id):null; }
/* the keyboard and screen readers carry on from where the jump went */
function focusOn(el){ if(!el) return; if(el.tabIndex<0) el.setAttribute('tabindex','-1'); el.focus({preventScroll:true}); }

/* links to a place on the same page: #posts, #about, #comments ... (#top = all the way up).
   Each one is a step in the history, so Back returns to where the visitor was before.
   (step: on the homepage app.js has its own, which also remembers the place.)
   data-stay = the address in the address bar stays as it is. On window, so it comes last:
   links with a job of their own (app.js) have called preventDefault() by then. */
let step=function(url){ history.pushState(history.state,'',url); };
window.addEventListener('click',function(e){
  const a=e.target.closest&&e.target.closest('a[href*="#"]');
  if(!a||a.target||a.href.split('#')[0]!==location.href.split('#')[0]) return;
  if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey) return;
  const id=a.hash.slice(1), el=document.getElementById(id);
  if(id==='main'||(!el&&id!=='top')) return;   // "Skip to content" stays with the browser
  e.preventDefault();
  step(a.hasAttribute('data-stay')?location.href:id==='top'?location.pathname+location.search:'#'+id);
  jumpTo(id==='top'?null:el); focusOn(id==='top'?document.querySelector('header a'):el);
});
/* the page was opened with a link to a place on it, like /post/.../#comments */
function arrive(){ const el=hashPlace(); if(el) jumpTo(el,{now:true}); }

/* ============ COMMENTS + REACTIONS: SETTINGS ============ */
/* ---- the comment database (Supabase). Both values are public on purpose; see SETUP-COMMENTS.txt ---- */
const commentsConfig={
  url:"https://oeogaqrqwevjqpwvrxhq.supabase.co",   // Supabase Project URL
  anonKey:"sb_publishable_qHH5R2FwTF-zKs5zoVXZzA_f98jkW75",  // Supabase publishable (public) key
  moderated:false   // flip to true AFTER running SETUP-COMMENT-MODERATION.txt - comments then wait for Dan's approval
};
function commentsReady(){ return commentsConfig.url && commentsConfig.anonKey && !commentsConfig.url.includes('YOUR-PROJECT') && !commentsConfig.anonKey.includes('YOUR-ANON'); }
function chead(){ return { apikey:commentsConfig.anonKey, Authorization:'Bearer '+commentsConfig.anonKey }; }

/* ---- Dan gets an e-mail about every new comment and subscriber (EmailJS) ---- */
const notifyConfig={
  publicKey:"owpiI42bIc3Bik97Q",   // EmailJS Public Key
  serviceId:"service_hcsoh6g",     // EmailJS Email Service
  templateId:"template_57p8p2l",   // EmailJS template for NEW COMMENTS
  subTemplateId:"template_khcpqeh"   // EmailJS template for NEW SUBSCRIBERS
};
let emailJsPromise=null;
function loadEmailJs(){   // only loaded when there's something to send
  if(window.emailjs) return Promise.resolve();
  if(!emailJsPromise){
    emailJsPromise=new Promise(function(res,rej){
      const s=document.createElement('script');
      s.src='https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
      s.onload=res; s.onerror=function(){ emailJsPromise=null; rej(); };
      document.head.appendChild(s);
    });
  }
  return emailJsPromise;
}
function mailDan(template,params){
  const c=notifyConfig, set=function(v){ return v&&v.indexOf('YOUR_')<0; };
  if(!set(c.publicKey)||!set(c.serviceId)||!set(template)) return;
  loadEmailJs().then(function(){ return emailjs.send(c.serviceId,template,params,{publicKey:c.publicKey}); }).catch(function(){});
}

/* ============ AROUND ONE ARTICLE: share buttons, reactions, comments ============
   The homepage and the article pages have the same parts with the same ids (build-pages.js
   copies them out of index.html). talkAbout() switches them to one post. */
let talk={slug:'',title:''};
const drafts={};   // a half-written comment stays with its post when the reader flips on
function talkAbout(slug,title,now){
  const box=document.getElementById('cbody'), list=document.getElementById('clist');
  if(talk.slug&&talk.slug!==slug){ drafts[talk.slug]=box.value; box.value=drafts[slug]||''; document.getElementById('cstatus').textContent=''; }
  talk={slug:slug,title:title};
  buildShare(); showCount();
  // drop the previous post's comments right away, then load this one's once the reader gets near
  // them (#clist is never display:none, so that always works)
  list.innerHTML=''; renderReactions(slug);
  const load=function(){ loadComments(slug); loadReactions(slug); };
  if(now) load(); else whenNear(list,load);
}
/* run fn once el is within ~900px of the screen (comments + reactions sit far below the
   top - no reason to ask the database until a reader heads that way) */
let nearIO=null;
function whenNear(el,fn){
  if(nearIO){ nearIO.disconnect(); nearIO=null; }
  if(!el||!('IntersectionObserver' in window)){ fn(); return; }
  nearIO=new IntersectionObserver(function(es){
    if(es.some(function(e){ return e.isIntersecting; })){ nearIO.disconnect(); nearIO=null; fn(); }
  },{rootMargin:'900px 0px'});
  nearIO.observe(el);
}

/* ---- share buttons ---- */
function shareUrl(slug){
  // the post's own page carries the right title and photo for link previews
  return /^https?:$/.test(location.protocol)?location.origin+'/post/'+slug+'/':location.origin+location.pathname+'#/post/'+slug;
}
function buildShare(){
  const row=document.getElementById('shareRow'); if(!row) return;
  const link=shareUrl(talk.slug), line=talk.title+' - Tatum Time', url=encodeURIComponent(link), text=encodeURIComponent(line);
  // native share sheet where the browser has one (phones, mostly)
  const native=navigator.share?`<button class="share-btn" id="shareNative" type="button" aria-label="Share" title="Share"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z"/></svg></button>`:'';
  row.innerHTML=`
    <span class="share-lbl">Share</span>${native}
    <a class="share-btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${text}&url=${url}" aria-label="Share on X" title="Share on X">𝕏</a>
    <a class="share-btn" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${url}" aria-label="Share on Facebook" title="Share on Facebook">f</a>
    <a class="share-btn" target="_blank" rel="noopener" href="https://www.threads.net/intent/post?text=${text}%20${url}" aria-label="Share on Threads" title="Share on Threads"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221z"/></svg></a>
    <button class="share-btn" id="copyBtn" type="button" aria-label="Copy link" title="Copy link">🔗</button>`;
  const cb=document.getElementById('copyBtn');
  cb.onclick=()=>{ const done=()=>{ cb.textContent='✓'; setTimeout(()=>cb.textContent='🔗',1500); };
    if(navigator.clipboard) navigator.clipboard.writeText(link).then(done).catch(done); else done(); };
  const ns=document.getElementById('shareNative');
  if(ns) ns.onclick=()=>{ navigator.share({title:talk.title,text:line,url:link}).catch(()=>{}); };
}

/* ---- comments (Supabase, no login) ---- */
function commentWhen(iso){
  const d=new Date(iso); if(isNaN(d)) return '';
  const mins=Math.round((Date.now()-d.getTime())/60000);
  if(mins<1) return 'just now';
  if(mins<60) return mins+' min ago';
  const hrs=Math.round(mins/60); if(hrs<24) return hrs+' hr'+(hrs>1?'s':'')+' ago';
  return d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
}
function commentsUrl(fields){ return commentsConfig.url+'/rest/v1/comments?select='+fields+(commentsConfig.moderated?'&approved=eq.true':''); }
/* how many comments a post has: on the link under the headline that jumps down to them, and
   (onCount, set in app.js) in the homepage's list */
const talkCounts={};   // slug -> number, for the posts where it's known
let onCount=function(){};
function setCount(slug,n){ talkCounts[slug]=n; showCount(); onCount(slug); }
function showCount(){
  const a=document.getElementById('talkLink'), n=talkCounts[talk.slug];
  if(a) a.textContent='💬 '+(n==null?'Comments':!n?'Leave a comment':n===1?'1 comment':n+' comments');
}
function loadComments(slug,mine){   // mine = the visitor just posted one
  const note=document.getElementById('commentsNote'), form=document.getElementById('cform'), list=document.getElementById('clist');
  if(!commentsReady()){
    form.style.display='none'; note.style.display='block';
    note.innerHTML='💬 Comments aren’t switched on yet. <strong>SETUP-COMMENTS.txt</strong> explains how to connect the free comment database.';
    return;
  }
  note.style.display='none'; form.style.display='grid';
  if(!mine) list.innerHTML='<div class="cempty">Loading comments…</div>';
  fetch(commentsUrl('name,body,created_at')+'&post_slug=eq.'+encodeURIComponent(slug)+'&order=created_at.asc',{headers:chead()}).then(r=>r.ok?r.json():Promise.reject(r.status)).then(rows=>{
    if(slug!==talk.slug) return;   // the reader has moved on
    renderComments(rows); setCount(slug,rows.length);
    if(mine&&rows.length){   // make sure they see it: a long list ends far below the form
      const it=list.lastElementChild, box=it.getBoundingClientRect(); it.classList.add('fresh');
      if(box.top<stuckHeight()||box.bottom>window.innerHeight) jumpTo(it,{mid:true});
    }
  }).catch(()=>{ if(slug===talk.slug&&!mine) list.innerHTML='<div class="cempty">Couldn’t load comments right now.</div>'; });
}
function renderComments(rows){
  const list=document.getElementById('clist');
  if(!rows||!rows.length){ list.innerHTML='<div class="cempty">No comments yet - be the first to weigh in. 🍀</div>'; return; }
  list.innerHTML=rows.map(c=>'<div class="citem"><div class="chead"><span class="cwho">'+escHtml(c.name||'Anonymous')+'</span><span class="cwhen">'+commentWhen(c.created_at)+'</span></div><div class="cbody">'+escHtml(c.body)+'</div></div>').join('');
}
function postComment(ev){
  ev.preventDefault();
  const nameEl=document.getElementById('cname'), bodyEl=document.getElementById('cbody');
  const btn=document.getElementById('cbtn'), status=document.getElementById('cstatus');
  if(!commentsReady()||document.getElementById('chp').value) return false;   // #chp is hidden: only bots fill it in
  const typed=(nameEl.value||'').trim().slice(0,40), name=typed||'Anonymous';
  const body=(bodyEl.value||'').trim();
  if(!body){ status.textContent='Write something first.'; bodyEl.focus(); return false; }
  const slug=talk.slug, title=talk.title;
  btn.disabled=true; status.textContent='Posting…';
  fetch(commentsConfig.url+'/rest/v1/comments',{
    method:'POST',
    headers:Object.assign({'Content-Type':'application/json',Prefer:'return=minimal'},chead()),
    body:JSON.stringify({post_slug:slug,name:name,body:body})
  }).then(r=>{
    if(!r.ok) return Promise.reject(r.status);
    try{ if(typed) localStorage.setItem('tt_name',typed); }catch(e){}   // filled in next time
    delete drafts[slug];
    mailDan(notifyConfig.templateId,{commenter:name,comment:body,post_title:title,post_url:shareUrl(slug)+'#comments'});
    if(slug!==talk.slug) return;
    bodyEl.value='';
    status.textContent=commentsConfig.moderated?'Thanks! Your comment will appear once Dan approves it. 💚':'Thanks! 💚';
    setTimeout(()=>{ if(slug===talk.slug) status.textContent=''; },commentsConfig.moderated?6000:3000);
    loadComments(slug,!commentsConfig.moderated);
  }).catch(()=>{ if(slug===talk.slug) status.textContent='Couldn’t post - try again.'; })
   .finally(()=>{ btn.disabled=false; });
  return false;
}
(function(){ const el=document.getElementById('cname'); try{ if(el&&!el.value) el.value=localStorage.getItem('tt_name')||''; }catch(e){} })();

/* ---- emoji reactions (Supabase, no login) ---- */
const REACTIONS=['🍀','🔥','💚','🙌','😤'];
function reactKey(slug){ return 'tt_react_'+slug; }
function myReactions(slug){ try{ return JSON.parse(localStorage.getItem(reactKey(slug))||'[]'); }catch(e){ return []; } }
function renderReactions(slug,counts){   // no counts yet = the buttons without numbers, so nothing below moves later
  const bar=document.getElementById('reactBar'), mine=myReactions(slug);
  bar.style.display=commentsReady()?'':'none';
  bar.innerHTML='<span class="react-lbl">React</span>'+REACTIONS.map(function(e){
    const active=mine.indexOf(e)>-1?' active':'';
    return '<button class="react-btn'+active+'" type="button" onclick="react(event,\''+escHtml(slug)+'\',\''+e+'\')"><span class="re">'+e+'</span><span class="rc">'+(counts?counts[e]||0:'')+'</span></button>';
  }).join('');
}
function loadReactions(slug){
  if(!commentsReady()) return;
  fetch(commentsConfig.url+'/rest/v1/reactions?select=emoji&post_slug=eq.'+encodeURIComponent(slug),{headers:chead()})
    .then(function(r){ return r.ok?r.json():Promise.reject(); })
    .then(function(rows){
      if(slug!==talk.slug) return;   // the reader has moved on
      const c={}; REACTIONS.forEach(function(e){ c[e]=0; });
      rows.forEach(function(r){ if(c[r.emoji]!=null) c[r.emoji]++; });
      renderReactions(slug,c);
    }).catch(function(){ if(slug===talk.slug) document.getElementById('reactBar').style.display='none'; });
}
function react(ev,slug,emoji){
  if(!commentsReady()) return;
  const mine=myReactions(slug);
  if(mine.indexOf(emoji)>-1) return;   // one of each per person (per browser)
  const btn=ev&&ev.currentTarget, rc=btn&&btn.querySelector('.rc');   // optimistic bump, undone if the save fails
  const bump=d=>{ if(rc) rc.textContent=String(Math.max(0,parseInt(rc.textContent||'0',10)+d)); };
  if(btn){ if(btn.disabled) return; btn.disabled=true; btn.classList.add('active'); bump(1); }
  fetch(commentsConfig.url+'/rest/v1/reactions',{
    method:'POST',
    headers:Object.assign({'Content-Type':'application/json',Prefer:'return=minimal'},chead()),
    body:JSON.stringify({post_slug:slug,emoji:emoji})
  }).then(function(r){
    if(!r.ok) return Promise.reject();
    const m=myReactions(slug); if(m.indexOf(emoji)<0){ m.push(emoji); try{ localStorage.setItem(reactKey(slug),JSON.stringify(m)); }catch(e){} }
  }).catch(function(){ if(btn){ btn.classList.remove('active'); bump(-1); } })
    .finally(function(){ if(btn) btn.disabled=false; });
}

/* ============ AN ARTICLE'S OWN PAGE (/post/.../) ============
   Everything is in the page already, it only has to be switched on. */
(function(){
  const art=document.querySelector('main[data-slug]'); if(!art) return;
  talkAbout(art.dataset.slug,art.dataset.title,true);
  // after a reload or Back the browser puts the reader back where they were
  let fresh=true; try{ fresh=performance.getEntriesByType('navigation')[0].type==='navigate'; }catch(e){}
  if(fresh) arrive();
})();
