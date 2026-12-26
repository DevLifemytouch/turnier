"use strict";
{
const abc=i=>(i>25?String.fromCharCode(64+Math.floor(i/26)):'')+String.fromCharCode(65+i%26);
const countM=(n,c)=>{if(c.mode!=='group')return n;let s=0;for(let g=0;g<c.groups;g++){const k=Math.floor(n/c.groups)+(g<n%c.groups?1:0);s+=k*(k-1)/2}return s+c.groups*c.adv};
const rid=()=>'t'+Array.from(crypto.getRandomValues(new Uint8Array(7)),b=>'abcdefghijkmnpqrstuvwxyz23456789'[b%32]).join('');
const p2=n=>String(n).padStart(2,'0');
const stamp=ms=>{const d=new Date(ms);return `${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`};
const ms=s=>new Date(s).getTime();
// Jeder gegen jeden (Kreisverfahren)
function roundRobin(ids){
  const l=ids.length%2?[...ids,null]:[...ids],n=l.length,out=[];
  for(let r=0;r<n-1;r++){
    const rd=[];
    for(let i=0;i<n/2;i++){const a=l[i],b=l[n-1-i];if(a!=null&&b!=null)rd.push(r%2?[b,a]:[a,b])}
    out.push(rd);l.splice(1,0,l.pop());
  }
  return out;
}
const seedOrder=size=>{let o=[1];while(o.length<size){const n=o.length*2+1;o=o.flatMap(s=>[s,n-s])}return o};
function build(cfg,teams){
  const M=[],ids=teams.map(t=>t.id);let entries,groups=null;
  if(cfg.mode==='group'){
    groups=Array.from({length:cfg.groups},()=>[]);
    ids.forEach((id,i)=>{const row=Math.floor(i/cfg.groups),c=i%cfg.groups;groups[row%2?cfg.groups-1-c:c].push(id)});
    const rr=groups.map(roundRobin),mx=Math.max(...rr.map(r=>r.length));
    for(let r=0;r<mx;r++)rr.forEach((g,gi)=>(g[r]||[]).forEach(([a,b],i)=>M.push({id:`g${gi}-${r}-${i}`,k:'g',g:gi,r,i,a:{t:a},b:{t:b}})));
    entries=[];for(let p=0;p<cfg.adv;p++)for(let g=0;g<cfg.groups;g++)entries.push({g,p});
  }else entries=ids.map(t=>({t}));
  let size=1;while(size<entries.length)size*=2;
  const o=seedOrder(size).map(s=>entries[s-1]||null);
  const pairs=[];for(let i=0;i<size;i+=2)pairs.push([o[i],o[i+1]]);
  if(groups){ // gleiche Gruppe nicht schon in Runde 1
    const bad=p=>p[0]&&p[1]&&p[0].g===p[1].g;
    for(const p of pairs)if(bad(p))for(const q of pairs){
      if(q===p||!q[0]||!q[1])continue;
      [p[1],q[1]]=[q[1],p[1]];if(!bad(p)&&!bad(q))break;[p[1],q[1]]=[q[1],p[1]];
    }
  }
  let slots=[],r=0;
  pairs.forEach(([a,b],i)=>{if(a&&b){const id=`k0-${i}`;M.push({id,k:'k',r:0,i,a,b});slots.push({w:id})}else slots.push(a||b)});
  while(slots.length>1){
    r++;const nx=[];
    if(slots.length===2&&cfg.third&&slots[0].w&&slots[1].w)M.push({id:'k3',k:'k',r,i:1,third:true,a:{l:slots[0].w},b:{l:slots[1].w}});
    for(let i=0;i<slots.length;i+=2){const id=`k${r}-${i/2}`;M.push({id,k:'k',r,i:i/2,a:slots[i],b:slots[i+1]});nx.push({w:id})}
    slots=nx;
  }
  // Zeitplan: je Zeitfenster so viele Spiele wie Plätze, kein Team doppelt
  const step=(cfg.dur+cfg.pause)*6e4,t0=ms(cfg.start),done={},left=[...M];let s=0;
  const gLast=()=>Math.max(-1,...M.filter(m=>m.k==='g').map(m=>done[m.id]??1e9));
  while(left.length&&s<5000){
    const used=new Set;let c=0;const gl=groups?gLast():-1;
    for(let i=0;i<left.length&&c<cfg.courts.length;){
      const m=left[i],src=[m.a,m.b];
      const ok=src.every(x=>x.t!=null?!used.has(x.t):x.g!=null?gl<s:(done[x.w||x.l]??1e9)<s);
      if(ok){src.forEach(x=>x.t!=null&&used.add(x.t));done[m.id]=s;m.court=c++;m.at=stamp(t0+s*step);left.splice(i,1)}else i++;
    }
    s++;
  }
  M.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:a.court-b.court).forEach((m,i)=>Object.assign(m,{no:i+1,st:'open',sa:0,sb:0,sets:[],win:null,p:[]}));
  return {groups,size,rounds:r+1,matches:M,end:t0+s*step-cfg.pause*6e4};
}
function score(T,m){
  if(T.kind!=='sets')return[m.sa||0,m.sb||0];
  const s=m.st==='live'?m.sets.slice(0,-1):m.sets;
  return s.reduce((r,[a,b])=>[r[0]+(a>b),r[1]+(b>a)],[0,0]);
}
const winSide=(T,m)=>{if(!m||m.st!=='done')return null;const[a,b]=score(T,m);return a>b?'a':b>a?'b':m.win||null};
function calc(T,M){
  const memo={},tm=Object.fromEntries(T.teams.map(t=>[t.id,t]));
  const all=Object.values(M);
  const blank=id=>({id,n:0,w:0,d:0,l:0,f:0,a:0,pf:0,pa:0,pts:0});
  const add=(row,T,m,side)=>{
    const s=score(T,m),me=side==='a'?0:1,w=winSide(T,m);
    row.n++;row.f+=s[me];row.a+=s[1-me];
    for(const x of m.sets||[]){row.pf+=x[me];row.pa+=x[1-me]}
    if(w===side){row.w++;row.pts+=T.winPts}else if(w)row.l++;else{row.d++;row.pts++}
  };
  const cmp=(x,y)=>y.pts-x.pts||(y.f-y.a)-(x.f-x.a)||y.f-x.f||(y.pf-y.pa)-(x.pf-x.pa);
  const tables=(T.groups||[]).map(({ids},g)=>{
    const ms=all.filter(m=>m.k==='g'&&m.g===g),R=ids.map(blank),by=Object.fromEntries(R.map(r=>[r.id,r]));
    ms.forEach(m=>{if(m.st==='done'){add(by[m.a.t],T,m,'a');add(by[m.b.t],T,m,'b')}});
    R.sort((x,y)=>cmp(x,y)||(()=>{let d=0;for(const m of ms)if(m.st==='done'){const w=winSide(T,m),W=w&&m[w].t;const set=[m.a.t,m.b.t];if(set.includes(x.id)&&set.includes(y.id))d+=W===y.id?1:W===x.id?-1:0}return d})()||ids.indexOf(x.id)-ids.indexOf(y.id));
    return{rows:R,done:ms.length>0&&ms.every(m=>m.st==='done')};
  });
  const res=src=>{
    if(!src)return null;if(src.t!=null)return src.t;
    if(src.g!=null)return tables[src.g].done?tables[src.g].rows[src.p]?.id??null:null;
    const id=src.w||src.l,key=(src.w?'w':'l')+id;if(key in memo)return memo[key];
    const m=M[id],w=winSide(T,m);return memo[key]=w?res(m[src.w?w:w==='a'?'b':'a']):null;
  };
  const label=src=>{const id=res(src);if(id!=null)return tm[id]?.name||'?';
    if(src.g!=null)return`${src.p+1}. Gruppe ${abc(src.g)}`;
    return`${src.w?'Sieger':'Verlierer'} Spiel ${M[src.w||src.l]?.no??'?'}`};
  const stats=T.teams.map(t=>blank(t.id)),sb=Object.fromEntries(stats.map(r=>[r.id,r]));
  const pl={};
  all.forEach(m=>{const A=res(m.a),B=res(m.b);
    if(m.st==='done'&&sb[A]&&sb[B]){add(sb[A],T,m,'a');add(sb[B],T,m,'b')}
    for(const x of m.p||[]){const k=x.t+'|'+x.n;(pl[k]??={t:x.t,n:x.n,c:0}).c+=x.c}});
  stats.sort((x,y)=>y.w-x.w||cmp(x,y));
  const fin=all.find(m=>m.k==='k'&&!m.third&&m.r===T.rounds-1),fw=winSide(T,fin);
  return{tables,res,label,tm,stats,scorers:Object.values(pl).filter(x=>x.c>0).sort((a,b)=>b.c-a.c),champ:fw?res(fin[fw]):null,
    list:all.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:a.court-b.court||a.no-b.no)};
}
const roundName=(T,m)=>{if(m.k==='g')return`Gruppe ${abc(m.g)}`;if(m.third)return'Spiel um Platz 3';
  const d=T.rounds-1-m.r;return['Finale','Halbfinale','Viertelfinale','Achtelfinale'][d]||`Runde der ${2**(d+1)}`};
const $=s=>document.querySelector(s),e=s=>String(s??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const KIND={goals:['Tore',3],sets:['Sätze',3],maps:['Maps',3],pts:['Punkte',3],mc:['Runden',3]};
const S={mode:'load',ts:[],M:{},A:{},own:{},cnt:null,id:null,view:'live',admin:false,at:null,sheet:null,late:false};
let db=null,user=null,artifact=null,R=null,unsub=null,subId=null,beamT=null,beamI=0;
const Q={};
const ls={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
const T=()=>S.ts.find(t=>t.id===S.id);
const clone=o=>JSON.parse(JSON.stringify(o));
const hhmm=a=>a.slice(11,16);
const day=a=>new Date(a).toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'});
let tt;const toast=s=>{const t=$('#toast');t.textContent=s;t.hidden=false;clearTimeout(tt);tt=setTimeout(()=>t.hidden=true,4500)};
const fail=x=>{console.error(x);toast(x?.code==='quota_exceeded'?'Speicher voll. Lösch ein altes Turnier.':x?.code==='invalid_argument'?'Nicht gespeichert: Dir fehlen die Admin-Rechte.':'Nicht gespeichert. Prüf die Verbindung und versuch es nochmal.')};
async function pool(items,fn,n=4){const q=[...items];await Promise.all(Array.from({length:n},async()=>{while(q.length)await fn(q.shift())}))}

const put=async f=>{for(let i=0;;i++)try{return await f()}catch(x){if(i>7||!['resource_exhausted','unavailable'].includes(x?.code))throw x;await new Promise(o=>setTimeout(o,Math.min(8000,400*2**i)+Math.random()*400))}};
/* Speichern: pro Spiel immer nur ein Schreibvorgang gleichzeitig */
async function save(m){
  S.M[m.id]=m;paint();
  if(Q[m.id]){Q[m.id].next=m;return}
  const q=Q[m.id]={},sid=S.id;let cur=m;
  try{while(cur){q.next=null;{const v=cur,p=`t/${sid}/m/${m.id}`;await put(()=>db.doc(p).set(v))};cur=q.next}}catch(x){fail(x)}
  delete Q[m.id];
}
const edit=fn=>{const m=clone(S.M[S.sheet]);fn(m);save(m)};

/* Daten */
function pick(){
  const h=location.hash.slice(1).split('-');
  if(S.ts.some(t=>t.id===h[0]))S.id=h[0];
  else if(!T())S.id=[...S.ts].sort((a,b)=>b.created-a.created)[0]?.id||null;
  if(['live','plan','gruppen','baum','stats','tipp'].includes(h[1]))S.view=h[1];
}
function sub(){
  const t=T(),su=isSu(t),adm=su&&S.admin,key=t?t.id+(su?adm?'/a':'/s':'/m'):null;
  if(!db||subId===key)return;unsub?.();unsub=null;if(subId?.split('/')[0]!==t?.id){S.own={};S.cnt=null;S.more=false}subId=key;S.M={};S.A={};
  if(!key)return;if(su)loadOwn();
  unsub=db.collection('t/'+key).onSnapshot(s=>{
    if(key!==subId)return;const M={};s.docs.forEach(d=>M[d.id]=clone(d.data()));
    if(su){if(adm){for(const k in M)M[k].id=k;S.A=M}S.cnt=adm?null:M.stand||{teams:0,players:0,ok:0};loadOwn();return paint()}
    for(const k in Q)if(S.M[k])M[k]=S.M[k];S.M=M;paint();tipSoon();
  });
}
/* Anmeldung */
const isSu=t=>t?.phase==='signup';
const suList=()=>Object.values(S.A).filter(a=>a.players&&!a.gone).sort((a,b)=>a.at-b.at);
const mine=()=>{try{return JSON.parse(ls.get('anm-'+S.id))||[]}catch{return[]}};
/* eigene Anmeldungen: nur dieses Gerät kennt den Code dazu */
let ownBusy=false;
async function loadOwn(){
  const l=mine(),id=S.id;if(!l.length||ownBusy||!isSu(T()))return;ownBusy=true;
  try{const x=await sb.rpc('turnier_meine',{p_tid:id,p_ids:l.map(x=>x.id),p_codes:l.map(x=>x.code)});if(!x.error&&id===S.id){S.own=Object.fromEntries(x.data.map(d=>[d.id,d.data]));paint()}else if(x.error)console.error(x.error)}catch(x){console.error(x)}
  ownBusy=false;
}
setInterval(()=>{if(!document.hidden)loadOwn()},window.CONFIG?.poll||30000);
const setMine=l=>ls.set('anm-'+S.id,JSON.stringify(l));
/* Einzelspieler zulosen: angefangene Teams auffüllen, dann neue bilden.
   Zufälliger Start, danach wird getauscht, solange dadurch mehr Mitspieler gemeinsame Lieblingsmodi haben. */
function assemble(list,size){
  const shuf=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  const teams=list.filter(a=>!a.solo).map(a=>({name:a.team,ps:a.players.map(n=>({n,m:a.modes||[]}))})),solo=list.filter(a=>a.solo).map(a=>({n:a.players[0],m:a.modes||[]}));
  const used=new Set(teams.map(t=>t.name.toLowerCase())),slots=[];let left=solo.length,k=0;
  for(const t of[...teams].sort((a,b)=>b.ps.length-a.ps.length))for(let i=t.ps.length;i<size&&left;i++,left--)slots.push(t);
  while(left){let name;do name=`Zufallsteam ${++k}`;while(used.has(name.toLowerCase()));const t={name,ps:[]};teams.push(t);for(let i=0;i<size&&left;i++,left--)slots.push(t)}
  const n=solo.length,sim=(p,q)=>{const c=p.m.filter(x=>q.m.includes(x)).length;return c?1+c/(p.m.length+q.m.length-c)/2:0};
  const by=new Map;slots.forEach((t,i)=>by.has(t)?by.get(t).push(i):by.set(t,[i]));
  const fit=(o,i,p,not)=>{let s=0;for(const q of slots[i].ps)s+=sim(p,q);for(const j of by.get(slots[i]))if(j!==i&&j!==not)s+=sim(p,o[j]);return s};
  let best=shuf([...solo]),bs=-1;const runs=n<2?0:n<=60?25:n<=300?4:1,steps=Math.min(60000,n*n*4);
  for(let q=0;q<runs;q++){
    const o=shuf([...solo]);
    for(let z=0;z<steps;z++){const i=Math.floor(Math.random()*n),j=Math.floor(Math.random()*n);if(slots[i]===slots[j])continue;
      if(fit(o,i,o[j])+fit(o,j,o[i])>=fit(o,i,o[i])+fit(o,j,o[j])-1e-9)[o[i],o[j]]=[o[j],o[i]]}
    let s=0;for(let i=0;i<n;i++){for(const p of slots[i].ps)s+=sim(o[i],p);for(const j of by.get(slots[i]))if(j>i)s+=sim(o[i],o[j])}
    if(s>bs+1e-9){bs=s;best=o}
  }
  slots.forEach((t,i)=>(t.add??=[]).push(best[i]));
  return teams.map(t=>({name:t.name,players:[...t.ps,...(t.add||[])].map(p=>p.n),pend:''}));
}
const both=(ps,L)=>{const l=ps.map(p=>L.get(p.toLowerCase())).filter(x=>x?.length);return l.length<2?null:l[0].filter(m=>l.every(x=>x.includes(m)))};
const likesOf=en=>en.flatMap(a=>(a.modes?.length?a.players.map(p=>[p,a.modes]):[]));
const tags=l=>l?.length?`<div class="tags">${l.map(x=>`<span>${e(x)}</span>`).join('')}</div>`:'';
function suPaint(t,note){
  const app=$('#app'),z=t.signup.size,mx=t.signup.max,L=suList(),adm=S.admin,cn=!adm&&S.cnt,nt=cn?cn.teams:L.filter(a=>!a.solo).length,np=cn?cn.players:L.reduce((s,a)=>s+a.players.length,0),free=mx*z-np;
  const ml=t.modes?.length>1?t.modes:[];const key=[t.id,t.name,JSON.stringify(t.prize||0),ml.join(),t.kit,t.server,t.start,z,mx,t.signup.open,adm,S.ts.map(x=>x.id+x.name).join()].join('|');
  if(app._k!==key){
    const keep={};app.querySelectorAll('#su input').forEach(i=>keep[i.id]=i.type==='checkbox'?i.checked:i.value);
    app._h=null;app._k=key;
    const ph=t.kindId==='mc'?'Dein Minecraft-Name':'Dein Name';
    app.innerHTML=`<header class="floor band">${t.kindId==='mc'?BLOCK:FLOOR}<div class="in"><div class="top"><div><h1>${e(t.name)}</h1><p>${day(t.start)}, ${hhmm(t.start)} Uhr${z>1?` · ${z} Spieler pro Team`:''}</p>${info(t)}</div><div class="row">${S.ts.length>1?`<select id="tsel" data-c="tsel" aria-label="Turnier wählen">${S.ts.map(x=>`<option value="${e(x.id)}" ${x.id===t.id?'selected':''}>${e(x.name)}</option>`).join('')}</select>`:''}${adm?'<button data-a="manage">Verwalten</button><button data-a="launch">Turnier starten</button>':''}</div></div>${duel('#cf4a3a','#3d86cf')}<div class="sucount"><span class="num" id="sun"></span><span id="sul"></span><div class="bar"><i id="subar"></i></div></div></div></header>
    <main class="band"><div class="in"><div id="sunote"></div><div class="two"><section><h2 id="suh">Anmelden</h2><div id="sumine"></div><div id="suinfo"></div>
    <form id="su" hidden><div class="f"><label for="su0">${ph}</label><input id="su0" maxlength="40" autocomplete="nickname" autocapitalize="off" spellcheck="false" required></div><div class="f"><label for="dc0">Dein Discord-Name</label><input id="dc0" maxlength="40" placeholder="z. B. lifemytouchnr2" autocomplete="off" autocapitalize="off" spellcheck="false" required><span class="mut sm">Dein Benutzername, nicht der Anzeigename.</span></div>
    ${z>1?`<label class="solo"><input type="checkbox" id="suSolo"><span>Ich spiele alleine und möchte ${z===2?'einen zufälligen Teampartner':'zufällige Teampartner'}</span></label>
    <div id="suTeam"><div class="f"><label for="suN">Wie soll euer Team heißen?</label><input id="suN" maxlength="40" autocomplete="off"></div>${Array.from({length:z-1},(_,i)=>`<div class="f"><label for="su${i+1}">${z===2?'Name deines Teampartners':`Teampartner ${i+1}${i?' (optional)':''}`}</label><input id="su${i+1}" class="mate" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false"></div><div class="f"><label for="dc${i+1}">${z===2?'Discord-Name deines Teampartners':`Discord-Name von Teampartner ${i+1}`}</label><input id="dc${i+1}" maxlength="40" autocomplete="off" autocapitalize="off" spellcheck="false"></div>`).join('')}${z>2?'<p class="mut sm">Bleiben Plätze im Team frei, losen wir euch Spieler zu, die alleine kommen.</p>':''}</div>`:''}
    ${ml.length?`<fieldset class="pick"><legend>${z>1?'Lieblingsmodi':'Deine Lieblingsmodi'}</legend><p class="mut sm">Wähl alles, was ${z>1?'du oder ihr gerne spielt':'du gerne spielst'}. Bei der Auslosung achten wir so gut es geht darauf.</p><div>${ml.map((x,i)=>`<label><input type="checkbox" id="suM${i}" value="${e(x)}"><span>${e(x)}</span></label>`).join('')}</div></fieldset>`:''}
    <div class="note" id="suerr" role="alert" hidden></div><button class="pri" id="sugo" style="width:100%">Anmelden</button><p class="mut sm" style="margin-top:10px">Du brauchst kein Konto. Deine Angaben sieht vorerst nur die Turnierleitung. Nach dem Turnierstart stehen Teams und Spielernamen im Spielplan, Discord-Namen nie.</p></form></section>
    <section><h2>${adm?'Anmeldungen':'Infos'}</h2><div id="sulist"></div></section></div></div></main>`;
    for(const k in keep){const i=$('#'+k);if(i)i.type==='checkbox'?i.checked=keep[k]:i.value=keep[k]}
    suSolo();
  }
  const set=(id,h)=>{const x=$(id);if(x._h!==h){x.innerHTML=h;x._h=h}};
  set('#sunote',note);
  set('#sun',`${np}<small> / ${mx*z}</small>`);set('#sul',`Plätze belegt${z>1?` · ${mx} Teams möglich`:''}`);$('#subar').style.width=Math.min(100,np/(mx*z)*100)+'%';
  const ow=mine();if(ow.some(x=>!x.p&&S.own[x.id]?.players))setMine(ow.map(x=>({...x,p:x.p||S.own[x.id]?.players})));
  const m=ow.map(x=>({...x,a:S.own[x.id]})).filter(x=>x.a),live=m.filter(x=>x.a.players),show=t.signup.open&&free>0&&(!live.length||S.more);
  set('#sumine',m.map(x=>{const a=x.a;if(!a.players)return`<div class="tc"><strong>${e((x.p||[]).join(', ')||'Deine Anmeldung')}</strong><p style="margin:4px 0 8px">Diese Anmeldung wurde von der Turnierleitung nicht angenommen.</p><button data-a="suhide" data-id="${e(x.id)}">Ausblenden</button></div>`;
    return`<div class="tc"><div class="sth"><strong>${e(a.solo?a.players[0]:a.team)}</strong><span class="st ${a.ok?'ok':''}">${a.ok?'Bestätigt':'Wartet auf Bestätigung'}</span></div><p style="margin:4px 0 8px">${!a.solo&&z>1?e(a.players.join(', '))+'. ':''}${a.ok?a.solo?'Du bist dabei. Dein Teampartner wird beim Turnierstart ausgelost.':'Ihr seid dabei. Nach dem Turnierstart siehst du hier dein nächstes Match.'.replace('Ihr seid',z>1?'Ihr seid':'Du bist'):'Dein Platz ist reserviert. Die Turnierleitung muss dich noch bestätigen, den Stand siehst du hier.'}</p>${t.signup.open?`<button class="red" data-a="suout" data-id="${e(x.id)}">${S.sure==='out'+x.id?'Wirklich abmelden?':'Wieder abmelden'}</button>`:''}</div>`}).join('')+(live.length&&t.signup.open&&free>0&&!S.more?'<button data-a="sumore">Noch jemanden anmelden</button>':''));
  set('#suinfo',!t.signup.open?'<div class="note">Die Anmeldung ist geschlossen. Sobald das Turnier startet, siehst du hier den Spielplan.</div>':free<=0?'<div class="note">Alle Plätze sind vergeben.</div>':show&&z>1&&nt>=mx?'<div class="note">Für neue Teams ist kein Platz mehr. Alleine kannst du noch mitmachen.</div>':'');
  $('#su').hidden=!show;
  if(!adm)return set('#sulist',`<dl class="inf2"><dt>Beginn</dt><dd>${day(t.start)}, ${hhmm(t.start)} Uhr</dd>${z>1?`<dt>Teamgröße</dt><dd>${z} Spieler</dd>`:''}${t.modes?.length?`<dt>PvP-Modi</dt><dd>${e(t.modes.join(', '))}</dd>`:''}<dt>Belegt</dt><dd>${np} von ${mx*z} Plätzen</dd></dl><p class="mut">Nach der Anmeldung ist dein Platz reserviert. Fest dabei bist du, sobald die Turnierleitung dich bestätigt hat.</p>${prBox()}`);
  const acts=a=>`<div class="row acts">${a.ok?'':`<button class="mini pri" data-a="suok" data-id="${e(a.id)}">Bestätigen</button>`}<button class="mini" data-a="sudel" data-id="${e(a.id)}">${S.sure==='del'+a.id?'Wirklich?':a.ok?'Entfernen':'Ablehnen'}</button></div>`;
  const row=a=>`<div class="su">${a.solo?'':emb(a.team)}<div><strong>${e(a.solo?a.players[0]:a.team)}</strong><div class="mut sm">${a.solo?'Spielt alleine, sucht ein Team':z>1?`${e(a.players.join(', '))}${a.players.length<z?` · ${z-a.players.length} ${z-a.players.length===1?'Platz':'Plätze'} frei`:''}`:''}</div>${a.dc?`<div class="mut sm">Discord: ${e(a.dc.join(', '))}</div>`:''}${tags(a.modes)}</div>${acts(a)}</div>`;
  const wait=L.filter(a=>!a.ok),okd=L.filter(a=>a.ok);
  set('#sulist',!L.length?'<p class="mut">Noch keine Anmeldungen.</p>':`${wait.length?`<div class="sth" style="margin-bottom:8px"><h3>Zu bestätigen (${wait.length})</h3>${wait.length>1?`<button class="mini" data-a="suall">${S.sure==='all'?'Wirklich alle?':'Alle bestätigen'}</button>`:''}</div><div class="list">${wait.map(row).join('')}</div>`:''}<h3 style="margin:${wait.length?26:0}px 0 8px">Bestätigt (${okd.length})</h3>${okd.length?`<div class="list">${okd.map(row).join('')}</div>`:'<p class="mut">Noch niemand bestätigt.</p>'}<p class="mut sm" style="margin-top:12px">Diese Liste sehen nur Admins.</p>`);
}
const suSolo=()=>{const c=$('#suSolo');if(!c)return;$('#suTeam').hidden=c.checked;$('#suN').required=!c.checked;$('#su1').required=$('#dc1').required=!c.checked};
const rpcErr=x=>{console.error(x);return x.code==='P0001'?x.message:['PGRST202','42883','42P01','PGRST205'].includes(x.code)?'Die Datenbank kennt die Anmeldung noch nicht. Turnierleitung: Bitte die neue setup.sql in Supabase ausführen. (Fehler '+x.code+')':x.code?`Das hat nicht geklappt. Fehler ${x.code}: ${x.message}`:'Keine Verbindung zur Datenbank. Versuch es nochmal.'};
async function suSend(){
  const t=T(),z=t.signup.size,solo=z>1&&$('#suSolo').checked,go=$('#sugo'),er=$('#suerr'),say=x=>{er.textContent=x;er.hidden=!x};
  const v=id=>$(id).value.trim().replace(/\s+/g,' '),ps=[v('#su0')],dc=[dcNorm(v('#dc0'))];let lone=false;if(z>1&&!solo)document.querySelectorAll('#su .mate').forEach(i=>{const d=dcNorm(v('#dc'+i.id.slice(2)));if(i.value.trim()){ps.push(i.value.trim());dc.push(d)}else if(d)lone=true});
  say('');if(!ps[0])return say('Trag deinen Namen ein.');
  if(z>1&&!solo){if(!v('#suN'))return say('Gebt eurem Team einen Namen.');if(ps.length<2)return say('Trag deinen Teampartner ein oder kreuz an, dass du alleine spielst.')}
  if(lone)return say('Zu einem Discord-Namen fehlt der Spielername.');
  const bi=dc.findIndex(d=>!dcOk(d));if(bi>=0)return say(dc[bi]?`${ps[bi]}: ${DCHELP}`:`Trag den Discord-Namen von ${ps[bi]} ein.`);if(new Set(dc).size<dc.length)return say('Jeder Spieler braucht seinen eigenen Discord-Namen.');
  const md=[...document.querySelectorAll('#su .pick input:checked')].map(i=>i.value);if($('#su .pick')&&!md.length)return say('Wähl mindestens einen Lieblingsmodus.');
  go.disabled=true;go.textContent='Melde an …';
  try{
    const r=await sb.rpc('turnier_anmelden',{p_tid:t.id,p_team:z>1&&!solo?v('#suN'):'',p_spieler:ps,p_discord:dc,p_solo:solo,...(md.length?{p_modi:md}:{})});
    if(r.error)say(rpcErr(r.error));
    else{const d=r.data;setMine([...mine(),{id:d.id,code:d.code,p:d.data.players}]);S.more=false;S.own[d.id]=d.data;$('#su').reset();suSolo();paint();toast('Angemeldet. Jetzt muss die Turnierleitung bestätigen.');$('#suh').scrollIntoView({block:'center'})}
  }catch(x){console.error(x);say('Anmelden hat nicht geklappt. Prüf die Verbindung.')}
  go.disabled=false;go.textContent='Anmelden';
}
function suManage(){
  const t=T();S.sheet=null;
  openD('Verwalten',`<h3>Anmeldung</h3><p>${t.signup.open?'Offen. Schick den Link an alle, die mitspielen sollen.':'Geschlossen.'}</p><div class="row"><button class="pri" data-a="link">Anmelde-Link kopieren</button><button data-a="suopen">${t.signup.open?'Anmeldung schließen':'Anmeldung wieder öffnen'}</button></div><hr>
  <h3>Turnier starten</h3><p>Schließt die Anmeldung und lost bestätigte Einzelspieler zu. Du kannst alles noch prüfen und ändern, bevor der Spielplan entsteht.</p><button data-a="launch">Teams auslosen und prüfen</button><hr>${prManage()}
  <div class="row"><button data-a="new">Neues Turnier</button><button class="red" data-a="del">Turnier löschen</button></div>`);
}
const okay=ids=>pool(ids,async id=>{const{id:_,...d}=S.A[id];await put(()=>db.doc(`t/${S.id}/a/${id}`).set({...d,ok:true}))});
const suSave=async(t,ch)=>{const{id,...b}=clone(t);Object.assign(b,ch);await put(()=>db.doc('t/'+id).set(b))};
async function launch(){
  const t=T();S.sheet=null;
  try{
    if(t.signup.open)await suSave(t,{signup:{...t.signup,open:false}});
    const all=(await db.entries(t.id)).filter(a=>a.players&&!a.gone).sort((a,b)=>a.at-b.at),L=all.filter(a=>a.ok);
    const cur=T();form(cur,L);const w=all.length-L.length;if(w)$('#f').insertAdjacentHTML('afterbegin',`<div class="note">${w===1?'Eine Anmeldung ist':w+' Anmeldungen sind'} noch nicht bestätigt und ${w===1?'spielt':'spielen'} nicht mit. Zum Bestätigen schließ dieses Fenster.</div>`);toast('Die Anmeldung ist jetzt geschlossen.');
  }catch(x){fail(x)}
}
/* Bausteine */
const FLOOR=`<svg viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true" fill="none"><path fill="#0000001c" d="M0 0h1200v500z"/><g stroke="#ffd43b" stroke-width="5" opacity=".55"><path d="M0 95h1200M0 430h1200M300-10v520M900-10v520"/></g><g stroke="#ff7a5c" stroke-width="5" opacity=".6"><path d="M-10 20C190 60 260 160 260 260S190 460-10 500M1210 20C1010 60 940 160 940 260s70 200 270 240"/></g><g stroke="#fff" stroke-width="7" opacity=".5"><path d="M600-10v520"/><circle cx="600" cy="260" r="165"/></g></svg>`;
const BLOCK=(()=>{const L=[['#2f8577',[9,9,8,8,7,7,8,9,10,11,11,12,12,12,11,11,10,9,8,8,7,7,7,8,9,10,10,9,9,8]],['#27715e',[4,4,5,6,7,7,6,6,5,4,4,3,3,4,4,5,5,4,4,5,6,7,8,8,7,6,5,5,4,4]],['#1f5a49',[3,3,3,2,2,2,3,3,4,4,3,2,2,1,1,1,1,2,2,2,3,3,3,4,4,3,3,2,2,2]]];
  const cl=(x,y)=>`<path fill="#4a96a1" d="M${x} ${y}h30v-10h50v10h30v12H${x}z"/>`;
  return`<svg class="blk" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" aria-hidden="true"><path fill="#2c7785" d="M0 0h1200v400H0z"/>${cl(690,120)}${cl(1080,96)}${L.map(([c,h])=>`<path fill="${c}" d="M0 400${h.map((n,i)=>`V${400-n*24}H${(i+1)*40}`).join('')}V400z"/>`).join('')}</svg>`})();
/* Pixel-Szene: zwei Kämpfer in den Farben der beiden Teams, sie stehen auf der Anzeigetafel */
const shade=(c,f)=>'#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(c.slice(i,i+2),16)*f)).toString(16).padStart(2,'0')).join('');
function duel(A,B){
  if(!mc())return'';let o='';const W=150;
  const q=(m,x,y,w,h,c)=>{o+=`<path fill="${c}" d="M${m?W-x-w:x} ${y}h${w}v${h}h-${w}z"/>`};
  const tower=(m,c)=>{const p=(...a)=>q(m,...a);
    p(8,14,14,26,'#8d9490');p(18,14,4,26,'#737a77');for(const x of[6,11,16,21])p(x,9,3,3,'#a2a9a5');p(6,12,18,3,'#a2a9a5');p(6,15,18,1,'#676e6b');
    for(const[x,y]of[[9,19],[14,24],[10,31],[16,35]])p(x,y,3,1,'#737a77');
    p(11,18,7,11,c);p(11,18,2,11,shade(c,1.2));p(11,29,2,1,c);p(16,29,2,1,c);p(13,22,3,3,'#f3ecd8')};
  const wall=m=>{for(let i=0;i<4;i++){q(m,24+i*6,33,5,7,i%2?'#80603f':'#8c6a47');q(m,24+i*6,32,3,1,'#a37d55')}};
  const man=(m,c,helm)=>{const p=(...a)=>q(m,...a),d=shade(c,.74),l=shade(c,1.22),sk='#d9a780',sd='#b98661';
    // Umhang
    p(43,17,5,3,d);p(41,19,6,4,d);p(39,22,6,4,d);p(38,25,4,2,d);p(43,17,4,1,c);p(40,20,3,1,c);
    // Beine im Ausfallschritt
    p(46,28,5,4,'#3b4660');p(44,31,5,4,'#3b4660');p(43,34,4,3,'#2c3549');p(42,37,6,3,'#5b4030');
    p(52,28,5,4,'#4a5777');p(55,31,4,4,'#4a5777');p(56,34,4,3,'#3b4660');p(56,37,7,3,'#6d4d39');
    // Körper
    p(47,17,10,11,c);p(47,17,3,11,d);p(54,17,3,4,l);p(47,25,10,2,'#54402f');p(53,25,2,2,'#e5c463');
    // Kopf
    p(48,7,10,10,sk);p(48,14,10,3,sd);p(53,14,5,2,sk);p(54,11,1,2,'#fff');p(55,11,1,2,'#27314a');p(57,11,1,2,'#27314a');
    if(helm){p(47,5,11,4,'#b9c2c6');p(47,8,4,8,'#98a2a8');p(47,5,11,1,'#dde4e6');p(55,9,3,1,'#98a2a8');p(50,3,5,2,c);p(48,2,5,2,l)}
    else{p(47,5,11,3,'#5c3b26');p(47,8,3,6,'#5c3b26');p(50,8,3,1,'#5c3b26');p(48,4,8,1,'#704a31')}
    // Arm und Schwert
    p(54,19,5,4,l);p(58,18,5,4,sk);p(62,18,3,3,sd);
    p(62,21,2,2,'#5b4030');p(61,16,2,2,'#e5c463');p(66,20,2,2,'#e5c463');p(63,18,4,2,'#e5c463');
    for(let i=0;i<11;i++){p(65+i,16-i,2,1,'#eef6f7');p(65+i,17-i,2,1,'#a9c0c8')}};
  tower(0,A);tower(1,B);wall(0);wall(1);man(0,A,false);man(1,B,true);
  for(const[x,y,w,h]of[[74,8,2,4],[73,9,4,2],[71,4,1,2],[78,4,1,2],[74,2,2,2],[69,9,1,1],[80,9,1,1],[72,14,1,1],[77,15,1,1]])o+=`<path fill="#ffe08a" d="M${x} ${y}h${w}v${h}h-${w}z"/>`;
  return`<svg class="duel" viewBox="0 0 150 40" shape-rendering="crispEdges" aria-hidden="true">${o}</svg>`;
}
/* Wappen: einfache Bannermuster, aus dem Teamnamen berechnet */
const DYE=[['#cf4a3a','#ffe3cf'],['#3d86cf','#e1effc'],['#e3b03a','#3f3010'],['#4da564','#e6f7dd'],['#96694a','#f8e6cd'],['#2f9d9d','#def5f2'],['#c95c8d','#fde5ef'],['#65717f','#e8ecf0'],['#dd7a35','#fdead6'],['#7a72cf','#ebe9fc']],
PAT=['M0 0h3v6H0z','M0 0h6v3H0z','M2 0h2v6H2z','M0 2h6v2H0z','M0 0h3v3H0zM3 3h3v3H3z','M2 0h2v2h2v2H4v2H2V4H0V2h2z','M0 0h6L0 6z','M0 6l3-4 3 4z','M0 0h2v6H0zM4 0h2v6H4z','M3 1l2 2-2 2-2-2z','M0 0h6v1H1v4h5v1H0z','M0 0l3 3 3-3v2L3 5 0 2z'],EM={};
const emb=n=>{if(n==null)return'<i class="em none"></i>';if(EM[n])return EM[n];
  let h=2166136261;for(const c of n.toLowerCase())h=Math.imul(h^c.codePointAt(0),16777619)>>>0;h=Math.imul(h^h>>>15,2246822519)>>>0;h=(h^h>>>13)>>>0;
  const[bg,fg]=DYE[h%10],d=PAT[Math.floor(h/10)%12];
  return EM[n]=`<svg class="em" viewBox="0 0 6 6" aria-hidden="true"><path fill="${bg}" d="M0 0h6v6H0z"/><path fill="${fg}" d="${d}"/></svg>`};
const dye=n=>{let h=2166136261;for(const c of(n||'').toLowerCase())h=Math.imul(h^c.codePointAt(0),16777619)>>>0;h=Math.imul(h^h>>>15,2246822519)>>>0;return DYE[((h^h>>>13)>>>0)%10][0]};
const duelOf=m=>{const n=s=>{const id=m&&R.res(m[s]);return id!=null?dye(R.tm[id].name):null};const a=n('a')||'#c4503f',b=n('b')||'#4583c4';return duel(a,a===b?(a==='#4583c4'?'#c4503f':'#4583c4'):b)};
const emS=(m,s)=>{const id=R.res(m[s]);return emb(id==null?null:R.tm[id].name)};
const mc=()=>T()?.kindId==='mc';
const MODES=['Sword','Axe','Crystal','Mace','UHC','SMP','Pot','NethPot','Bogen','BedWars'];
const likeMap=l=>new Map((l||[]).map(([n,m])=>[n.toLowerCase(),m||[]]));
/* Welchen Modus spielt dieses Match? Beliebt bei beiden Teams zuerst, bei Gleichstand fest ausgelost */
function modeOf(m){
  const t=T();if(!mc()||!t.modes?.length)return'';if(m.mode)return m.mode;if(t.modes.length===1)return t.modes[0];
  const A=R.tm[R.res(m.a)],B=R.tm[R.res(m.b)];if(!A||!B)return'';
  const share=(x,md)=>{const k=(x.players||[]).map(p=>R.likes.get(p.toLowerCase())).filter(l=>l?.length);return k.length?k.filter(l=>l.includes(md)).length/k.length:0};
  const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.codePointAt(0),16777619)>>>0;h=Math.imul(h^h>>>15,2246822519)>>>0;return(h^h>>>13)>>>0};
  return t.modes.map(md=>{const a=share(A,md),b=share(B,md);return[md,Math.min(a,b)*3+a+b,hash(t.id+m.id+md)]}).sort((x,y)=>y[1]-x[1]||x[2]-y[2])[0][0];
}
const meta=m=>[roundName(T(),m),T().courts[m.court],modeOf(m)].filter(Boolean).map(e).join(' · ');
const info=t=>(t.prize?`<p>Preispool ${e(prNum(t.prize.total,t.prize))}</p>`:'')+(t.kindId==='mc'?`<p>${[t.modes?.length>3?`${t.modes.length} PvP-Modi`:t.modes?.length?t.modes.join(', '):t.kit,`Best of ${t.bestOf}`].filter(Boolean).map(e).join(' · ')}</p>${t.server?`<div class="row" style="margin-top:10px"><button data-a="ip">Server: ${e(t.server)}</button></div>`:''}`:'');
const res=(m)=>{const t=T(),s=score(t,m);return m.st==='open'?'':`${s[0]}:${s[1]}`};
const setTxt=m=>T().kind==='sets'&&m.sets?.length&&m.st!=='open'?m.sets.map(s=>s.join(':')).join('  '):'';
const extra=m=>{const[a,b]=score(T(),m);return m.st==='done'&&a===b&&m.win?` · ${e(R.label(m[m.win]))} nach Entscheidung weiter`:''};
const side=(m,s,i)=>{const w=winSide(T(),m),x=R.res(m[s])==null;return`<span class="r ${x||(w&&w!==s)?'x':''} ${w===s?'w':''}">${emS(m,s)}<span class="n">${e(R.label(m[s]))}</span><span class="s">${m.st==='open'?'':score(T(),m)[i]}</span></span>`};
const mrow=m=>`<button class="m ${m.st}" data-a="open" data-id="${e(m.id)}"><span class="mh"><span class="tm">${m.st==='live'?'<span class="lv">Live</span>':hhmm(m.at)}</span><span>${meta(m)}</span></span>${side(m,'a',0)}${side(m,'b',1)}${setTxt(m)||extra(m)?`<span class="inf">${e(setTxt(m))}${extra(m)}</span>`:''}</button>`;
const list=(a,none)=>a.length?`<div class="list">${a.map(mrow).join('')}</div>`:`<p class="mut">${none}</p>`;
const table=(g,i)=>`<section><h2>Gruppe ${abc(i)}</h2><table><thead><tr><th></th><th>Team</th><th>Sp.</th><th>${KIND[T().kindId][0]}</th><th>Diff.</th><th>Pkt.</th></tr></thead><tbody>${g.rows.map((r,p)=>`<tr class="${p<T().adv?'q':''}"><td>${p+1}</td><td><span class="n">${emb(R.tm[r.id].name)}${e(R.tm[r.id].name)}</span></td><td>${r.n}</td><td>${r.f}:${r.a}</td><td>${r.f-r.a>0?'+':''}${r.f-r.a}</td><td>${r.pts}</td></tr>`).join('')}</tbody></table></section>`;
function bracket(from=0){
  const t=T(),ko=R.list.filter(m=>m.k==='k');let h='';
  for(let r=from;r<t.rounds;r++){
    const n=t.size/2**(r+1);let c='';
    for(let i=0;i<n;i++){const m=S.M[`k${r}-${i}`];const fed=r>from&&m&&(m.a.w||m.b.w);
      c+=`<div class="cell ${m?'has':''} ${r===t.rounds-1?'last':''} ${fed?'fed':''}">${m?bm(m):''}</div>`}
    h+=`<div><h3>${roundName(t,{k:'k',r})}</h3><div class="cells">${c}</div></div>`;
  }
  const th=ko.find(m=>m.third);
  return`<div class="br">${h}</div>${th?`<div class="br"><div><h3>Spiel um Platz 3</h3>${bm(th)}</div></div>`:''}`;
}
const bm=m=>{const s=score(T(),m),w=winSide(T(),m);return`<button class="bm ${m.st==='live'?'live':''}" data-a="open" data-id="${e(m.id)}">${['a','b'].map((k,i)=>`<div class="${w===k?'w':R.res(m[k])==null||w?'x':''}"><span class="n">${emS(m,k)}${e(R.label(m[k]))}</span><span>${m.st==='open'?(i?'':hhmm(m.at)):s[i]}</span></div>`).join('')}</button>`};
const ready=m=>R.res(m.a)!=null&&R.res(m.b)!=null;

/* Ansichten */
const soonTxt=m=>{const n=Math.round((ms(m.at)-Date.now())/6e4);return n>0&&n<120?`Nächstes Spiel in ${n} Min.`:'Nächstes Spiel'};
function hero(){
  if(R.champ)return duel(dye(R.tm[R.champ].name),'#8b949c')+`<div class="hero champ">${emb(R.tm[R.champ].name)}<div><div class="cap">Turniersieger</div><div class="nm">${e(R.tm[R.champ].name)}</div></div></div>`;
  const m=R.list.find(m=>m.st==='live')||R.list.find(m=>m.st==='open');if(!m)return'';
  const t=T(),l=m.st==='live',cur=t.kind==='sets'&&l?m.sets.at(-1):null;
  return duelOf(m)+`<button class="hero" lang="de" data-a="open" data-id="${e(m.id)}"><span class="nm">${emS(m,"a")}<span>${e(R.label(m.a))}</span></span><span class="num ${l?"":"at"}">${l?res(m):hhmm(m.at)}</span><span class="nm">${emS(m,"b")}<span>${e(R.label(m.b))}</span></span><span class="cap">${l?'<span class="lv">Live</span> ':soonTxt(m)+' · '}${meta(m)}${cur?` · Satz ${m.sets.length}: ${cur.join(':')}`:''}${l&&m.started?` · seit ${Math.max(0,Math.floor((Date.now()-m.started)/6e4))} Min.`:''}</span></button>`;
}
function myTeam(){
  const t=T(),sel=ls.get('team-'+S.id);if(sel&&R.tm[sel])return sel;
  const ps=new Set(mine().flatMap(x=>x.p||[]).map(x=>x.toLowerCase()));if(!ps.size)return null;
  return t.teams.find(x=>(x.players||[]).some(p=>ps.has(p.toLowerCase())))?.id||null;
}
function myState(){
  const id=myTeam();if(!id)return null;const t=T(),my=R.list.filter(m=>R.res(m.a)===id||R.res(m.b)===id);
  const m=my.find(m=>m.st==='live')||my.find(m=>m.st==='open');
  if(!m)return{id,k:R.champ===id?'won':t.groups&&my.every(x=>x.k==='g')&&!R.tables[my[0]?.g]?.done?'wait':'out'};
  if(m.st==='live')return{id,m,k:'live'};
  const min=Math.round((ms(m.at)-Date.now())/6e4),before=R.list.filter(x=>x!==m&&x.st!=='done'&&x.court===m.court&&(x.at<m.at||x.at===m.at&&x.no<m.no)).length,run=R.list.some(x=>x.st!=='open');
  return{id,m,min,before,k:ready(m)&&!before&&(run||min<=15)?'next':'soon'};
}
function myCard(){
  const s=myState();if(!s)return'';const t=T(),me=R.tm[s.id];
  if(!s.m)return`<section class="mym"><div class="myh"><strong>Mein Match</strong></div><div class="myb">${emb(me.name)}<div><div class="myt">${s.k==='won'?'Ihr habt das Turnier gewonnen!':s.k==='wait'?'Eure Gruppenspiele sind durch':'Für euch ist das Turnier vorbei'}</div><div>${e(me.name)}${s.k==='wait'?' · Sobald die Gruppe fertig ist, siehst du hier, wie es weitergeht.':''}</div></div></div></section>`;
  const m=s.m,o=R.res(m.a)===s.id?'b':'a',md=modeOf(m),sc=score(t,m),on=ls.get('ping')==='1';
  const h=Math.floor(s.min/60),in_=s.min>=1440?day(m.at):s.min>=60?`in ${h} Std.${s.min%60?` ${s.min%60} Min.`:''}`:s.min>0?`in ${s.min} Min.`:'verzögert sich etwas';
  const st=s.k==='live'?`Läuft jetzt · ${sc[o==='b'?0:1]}:${sc[o==='b'?1:0]}`:s.k==='next'?'Ihr seid als Nächstes dran!':s.before&&s.min<=60?`Noch ${s.before===1?'ein Spiel':s.before+' Spiele'} vor euch`:in_[0].toUpperCase()+in_.slice(1);
  return`<section class="mym ${s.k}"><div class="myh"><strong>Mein Match</strong><span>${e(me.name)}</span></div><div class="myb">${emS(m,o)}<div><div class="myt">${st}</div><div>gegen <strong>${e(R.label(m[o]))}</strong></div></div></div>
  <dl><div><dt>Uhrzeit</dt><dd>${hhmm(m.at)}</dd></div><div><dt>${mc()?'Arena':'Platz'}</dt><dd>${e(t.courts[m.court]||'')}</dd></div>${md?`<div><dt>Modus</dt><dd>${e(md)}</dd></div>`:''}</dl>
  <div class="row">${t.server?`<button data-a="ip">${e(t.server)} kopieren</button>`:''}<button data-a="ping" aria-pressed="${on}">${on?'Hinweis ist an':'Hinweis einschalten'}</button></div>${on?'<p class="sm" style="margin:10px 0 0">Ton und Vibration, sobald ihr dran seid. Lass die Seite dafür offen.</p>':''}</section>`;
}
let actx=null;
const beep=()=>{try{actx??=new(window.AudioContext||window.webkitAudioContext);actx.resume?.();[660,880,1100].forEach((f,i)=>{const o=actx.createOscillator(),g=actx.createGain(),t=actx.currentTime+i*.18;o.type='square';o.frequency.value=f;g.gain.setValueAtTime(.12,t);g.gain.exponentialRampToValueAtTime(.001,t+.16);o.connect(g).connect(actx.destination);o.start(t);o.stop(t+.17)})}catch(x){console.error(x)}try{navigator.vibrate?.([200,100,200])}catch{}};
function alertMe(){
  const s=R&&T()&&!isSu(T())?myState():null,k=s?.m&&(s.k==='next'||s.k==='live')?S.id+s.m.id+s.k:'';
  document.title=(k?(s.k==='live'?'Euer Match läuft · ':'Ihr seid dran! · '):'')+'Turnierleitung';
  if(S.pk===undefined){if(R)S.pk=k;return}if(!k||k===S.pk)return;S.pk=k;
  if(ls.get('ping')!=='1')return;beep();const x=s.k==='live'?'Euer Match läuft jetzt.':'Ihr seid als Nächstes dran!';toast(x);
  try{if(document.hidden&&window.Notification?.permission==='granted')new Notification(x,{body:`Gegen ${R.label(s.m[R.res(s.m.a)===s.id?'b':'a'])}, ${T().courts[s.m.court]}`})}catch{}
}
/* Preispool: Verteilung in Prozent auf Platz 1 bis 4 */
const CUR=['€','$','£','CHF'];
const prNum=(n,p)=>(Number.isInteger(n)?n.toLocaleString('de-DE'):n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2}))+' '+p.unit;
const prDec=p=>CUR.includes(p.unit)||!Number.isInteger(p.total)?100:1;
/* Beträge ohne Rundungsverlust: was beim Teilen übrig bleibt, geht an Platz 1. shared: Platz 3 und 4 wird nicht ausgespielt */
function prSplit(p,shared){
  const d=prDec(p),all=Math.round(p.total*d),a=p.split.map(x=>Math.floor(all*x/100));
  let r=shared?(()=>{const h=Math.floor((a[2]+a[3])/2);return[a[0],a[1],h,h]})():[...a];
  r[0]+=all-r.reduce((x,y)=>x+y,0);return r.map(x=>x/d);
}
function prRows(){
  const t=T(),p=t.prize;if(!p)return[];
  const M=S.M,plan=R&&!isSu(t),k3=plan?!!M.k3:t.third,semi=plan?R.list.filter(m=>m.k==='k'&&!m.third&&m.r===t.rounds-2):[],shared=plan?!k3&&semi.length===2:!k3;
  const who=(m,win)=>{const w=m&&winSide(t,m);return w?R.res(m[win?w:w==='a'?'b':'a']):null};
  const f=plan?M[`k${t.rounds-1}-0`]:null,ids=plan?[who(f,true),who(f,false),...(k3?[who(M.k3,true),who(M.k3,false)]:semi.map(m=>who(m,false)))]:[];
  return prSplit(p,shared).map((x,i)=>({pos:shared&&i>1?3:i+1,x,id:ids[i]??null})).filter(r=>r.x>0);
}
const prEach=(x,n,p)=>{if(!(n>1))return'';const d=prDec(p),q=Math.floor(Math.round(x*d)/n)/d;return`${Math.round(q*n*d)===Math.round(x*d)?'je Spieler ':'je Spieler rund '}${prNum(q,p)}`};
function prBox(){
  const t=T(),p=t.prize,rows=prRows();if(!rows.length)return'';const su=isSu(t);
  return`<h2>Preispool: ${e(prNum(p.total,p))}</h2><table class="prz"><tbody>${rows.map(r=>{const tm=r.id!=null&&R?R.tm[r.id]:null,n=tm?(tm.players||[]).length:t.signup?.size||0;return`<tr><td>${r.pos}.</td><td>${tm?`<span class="n">${emb(tm.name)}${e(tm.name)}</span>`:`<span class="mut">Platz ${r.pos}</span>`}</td><td>${e(prNum(r.x,p))}${n>1?`<div class="mut sm">${e(prEach(r.x,n,p))}</div>`:''}</td></tr>`}).join('')}</tbody></table>${su&&!t.third&&p.split[2]+p.split[3]>0?'<p class="mut sm" style="margin-top:8px">Beide Verlierer der Halbfinale belegen Platz 3.</p>':''}`;
}
const PSET=[['Alles an Platz 1',[100,0,0,0]],['70 / 30',[70,30,0,0]],['50 / 30 / 20',[50,30,20,0]],['40 / 30 / 20 / 10',[40,30,20,10]]];
const prFields=p=>`<label class="row f" style="display:flex"><input type="checkbox" id="po" ${p?'checked':''}>Preispool für die Spieler</label><div id="pob" class="pob" ${p?'':'hidden'}>
  <div class="g2"><div class="f"><label for="pt">Gesamter Preispool</label><input id="pt" type="number" inputmode="decimal" min="0" step="any" value="${p?p.total:''}" placeholder="z. B. 100"></div><div class="f"><label for="pn">Einheit</label><input id="pn" maxlength="20" list="pul" value="${e(p?p.unit:'€')}"><datalist id="pul"><option value="€"><option value="Coins"><option value="Diamanten"><option value="Punkte"></datalist></div></div>
  <strong>Verteilung in Prozent</strong><div class="row" style="margin:8px 0 12px">${PSET.map(([l,s])=>`<button type="button" data-a="pset" data-s="${s}">${l}</button>`).join('')}</div>
  <div class="pct">${[0,1,2,3].map(i=>`<div class="f"><label for="pp${i}">Platz ${i+1}</label><input id="pp${i}" type="number" inputmode="numeric" min="0" max="100" value="${(p?p.split:[50,30,20,0])[i]}"></div>`).join('')}</div><div class="note" id="ppv"></div></div>`;
function prRead(){
  if(!$('#po')?.checked)return{prize:null,err:''};
  const total=Math.round((+$('#pt').value||0)*100)/100,unit=$('#pn').value.trim(),split=[0,1,2,3].map(i=>Math.max(0,Math.min(100,Math.round(+$('#pp'+i).value)||0))),sum=split.reduce((a,b)=>a+b,0);
  const err=!(total>0)?'Trag ein, wie groß der Preispool ist.':total>1e8?'Der Preispool ist zu groß.':!unit?'Trag eine Einheit für den Preispool ein, zum Beispiel €.':sum!==100?`Die Verteilung ergibt ${sum} %, es müssen genau 100 % sein.`:split.some((x,i)=>i&&x>split[i-1])?'Ein schlechterer Platz bekommt mehr als der davor.':'';
  return{prize:{total,unit,split},err};
}
function prDraw(third){
  if(!$('#po'))return;$('#pob').hidden=!$('#po').checked;const{prize:p,err}=prRead();if(!p)return;
  if(err)return $('#ppv').textContent=err;const sh=!third&&p.split[2]+p.split[3]>0,a=prSplit(p,!third);
  $('#ppv').textContent=a.map((x,i)=>x>0?sh&&i===3?'':`${sh&&i===2?'Beide Halbfinal-Verlierer je':`Platz ${i+1}:`} ${prNum(x,p)}`:'').filter(Boolean).join(', ');
}
function prEdit(){
  const t=T();S.sheet=null;openD('Preispool',`<form id="pf">${prFields(t.prize||null)}<button class="pri" id="pgo" style="width:100%;margin-top:6px">Speichern</button></form>`);if(!t.prize){$('#po').checked=true}prDraw(t.third);
}
const prFit=(p,n)=>{const need=p?p.split.reduce((m,x,i)=>x>0?i+1:m,0):0;return need>n&&n<4?`Es gibt nur ${n} Plätze im K.-o., der Preispool verteilt aber auf ${need}.`:''};
async function prSave(){
  const t=T(),{prize,err}=prRead(),n=isSu(t)?99:t.groups?t.groups.length*t.adv:t.teams.length,x=err||prFit(prize,n);if(x){$('#ppv').textContent=x;return}
  if(prLocked())return toast('Das Turnier hat schon begonnen. Der Preispool steht fest.');
  $('#pgo').disabled=true;try{await suSave(t,{prize});D.close();toast(prize?'Preispool gespeichert.':'Preispool entfernt.')}catch(z){fail(z);if($('#pgo'))$('#pgo').disabled=false}
}
const prLocked=()=>!isSu(T())&&Object.values(S.M).some(m=>m.st!=='open'||m.tl);
const prManage=()=>`<h3>Preispool</h3><p>${T().prize?e(prNum(T().prize.total,T().prize))+', verteilt '+T().prize.split.filter(x=>x).join(' / ')+' %.':'Kein Preispool eingestellt.'}${prLocked()?' Seit dem ersten Spiel steht er fest.':''}</p>${prLocked()?'':`<button data-a="prEdit">${T().prize?'Bearbeiten':'Einrichten'}</button>`}<hr>`;
/* Tippspiel */
const dcNorm=x=>x.trim().replace(/^@+/,'').toLowerCase(),dcOk=x=>/^[a-z0-9._]{2,32}$/.test(x)&&!x.includes('..');
const DCHELP='Das ist kein gültiger Discord-Name. Gemeint ist dein Benutzername aus Kleinbuchstaben, Zahlen, Punkt und Unterstrich, nicht der Anzeigename.';
const tipMe=()=>{try{return JSON.parse(ls.get('tip-'+S.id))}catch{return null}};
const exact=t=>t.kindId==='mc'||t.kind==='sets';
let tipBusy=false,tipT;
async function loadTip(){
  const t=T(),id=S.id,k=tipMe();if(!t?.tipp||!R||tipBusy)return;tipBusy=true;
  try{const r=await sb.rpc('turnier_tipp_stand',{p_tid:id,p_id:k?.id||'',p_code:k?.code||''});if(r.error)console.error(r.error);else if(id===S.id){S.tip={...r.data,tid:id};paint()}}catch(x){console.error(x)}
  tipBusy=false;
}
const tipSoon=()=>{if(S.view!=='tipp')return;clearTimeout(tipT);tipT=setTimeout(loadTip,700)};
setInterval(()=>{if(!document.hidden&&S.view==='tipp')loadTip()},window.CONFIG?.poll||30000);
const canTip=m=>m.st==='open'&&!m.tl&&ready(m);
function tipPts(m,p){
  if(m.st!=='done'||!p)return null;const t=T();if(m.ta&&p.ta&&(m.ta!==p.ta||m.tb!==p.tb))return 0;
  const s=score(t,m),w=winSide(t,m)||'d';if(p.p[0]!==w)return 0;return 2+(exact(t)&&p.p[1]===String(Math.min(...s))?1:0);
}
/* Auswahl bleibt nur auf diesem Gerät, bis der Tipp abgegeben wird */
const drafts=()=>{try{return JSON.parse(ls.get('draft-'+S.id))||{}}catch{return{}}};
const pairOf=id=>{const m=S.M[id];return m?R.res(m.a)+'|'+R.res(m.b):''};
const getDraft=id=>{const d=drafts()[id];return d&&d.q===pairOf(id)?d.p:null};
const setDraft=(id,p)=>{const d=drafts();if(p)d[id]={p,q:pairOf(id)};else delete d[id];ls.set('draft-'+S.id,JSON.stringify(d));paint()};
function tipCard(m,tips){
  const t=T(),fin=tips[m.id]?.p,p=fin||getDraft(m.id),need=Math.ceil(t.bestOf/2),dis=fin?'disabled':'';
  const col=k=>{const o=exact(t)?Array.from({length:need},(_,i)=>[k+i,`${need}:${i}`]):[[k,'Gewinnt']];
    return`<div><div class="n">${emS(m,k)}<strong>${e(R.label(m[k]))}</strong></div><div class="tb">${o.map(([v,l])=>`<button data-a="tip" data-id="${e(m.id)}" data-p="${v}" ${dis} aria-pressed="${p===v}" aria-label="${e(R.label(m[k]))} ${l}">${l}</button>`).join('')}</div></div>`};
  return`<div class="tip ${fin?'fin':''}"><div class="sth"><span class="mut sm">${hhmm(m.at)} · ${meta(m)}</span>${fin?'<span class="st ok">Abgegeben</span>':''}</div><div class="tg">${col('a')}${col('b')}</div>${m.k==='g'&&!exact(t)?`<button class="td" data-a="tip" data-id="${e(m.id)}" data-p="d" ${dis} aria-pressed="${p==='d'}">Unentschieden</button>`:''}${fin?'':`<button class="tgo ${p?'pri':''}" data-a="tipgo" data-id="${e(m.id)}" ${p?'':'disabled'}>${p?'Tipp endgültig abgeben':'Erst auswählen'}</button>`}</div>`;
}
const tipTxt=(m,p)=>{const t=T(),need=Math.ceil(t.bestOf/2);return p.p==='d'?'Unentschieden':e(R.label(m[p.p[0]]))+(p.p[1]?` ${need}:${p.p[1]}`:'')};
function tippView(){
  const t=T(),x=S.tip?.tid===S.id?S.tip:null,me=x?.me,started=R.list.some(m=>m.st!=='open'||m.tl),ex=exact(t);
  const rules=`<p class="mut sm">Richtiger Sieger 2 Punkte${ex?', dazu das genaue Ergebnis 1 Extrapunkt':''}. Richtiger Turniersieger 5 Punkte. Du kannst jedes Spiel einzeln tippen, bis es startet. Abgegebene Tipps lassen sich nicht mehr ändern.</p>`;
  let l;
  if(!x)l='<p class="mut">Tippspiel wird geladen.</p>';
  else if(!me)l=R.champ?'<p class="mut">Das Turnier ist vorbei, tippen geht nicht mehr.</p>':`<form id="tf"><div class="f"><label for="td">Dein Discord-Name</label><input id="td" maxlength="40" value="${e(S.tn||'')}" placeholder="z. B. lifemytouchnr2" autocapitalize="off" autocomplete="off" spellcheck="false" required><span class="mut sm">Dein Benutzername, nicht der Anzeigename. Gewinnst du, melden wir uns dort.</span></div><div class="note" id="terr" role="alert" hidden></div><button class="pri" id="tgo" style="width:100%">Mitmachen</button><p class="mut sm" style="margin-top:10px">Deinen vollständigen Discord-Namen sieht nur die Turnierleitung. In der Rangliste steht er gekürzt.</p></form>`;
  else{
    const tips=me.tips||{},op=R.list.filter(canTip),dn=R.list.filter(m=>tips[m.id]&&!canTip(m)).reverse(),c=tips._sieger;
    l=`<p>Angemeldet als <strong>${e(me.discord)}</strong></p><div class="f"><label for="tsg">Wer gewinnt das Turnier?</label>${started||c?`<div class="tip sth">${c&&R.tm[c.p]?`<span class="n">${emb(R.tm[c.p].name)}${e(R.tm[c.p].name)}</span><span class="st ok">Abgegeben</span>`:'<span class="mut">Kein Tipp abgegeben.</span>'}</div>`:`<select id="tsg" data-c="tsg"><option value="">Bitte wählen</option>${t.teams.map(q=>`<option value="${e(q.id)}" ${getDraft('_sieger')===q.id?'selected':''}>${e(q.name)}</option>`).join('')}</select><button class="tgo ${getDraft('_sieger')?'pri':''}" data-a="tipgo" data-id="_sieger" ${getDraft('_sieger')?'':'disabled'}>${getDraft('_sieger')?'Tipp endgültig abgeben':'Erst auswählen'}</button><span class="mut sm">Nur möglich, bis das erste Spiel startet.</span>`}</div>
    <h3 style="margin:22px 0 10px">Offene Spiele</h3>${op.length?op.map(m=>tipCard(m,tips)).join(''):`<p class="mut">${R.champ?'Das Turnier ist vorbei.':'Gerade kann man nichts tippen. Neue Spiele erscheinen, sobald die Teams feststehen.'}</p>`}
    ${dn.length?`<h3 style="margin:26px 0 10px">Deine bisherigen Tipps</h3><div class="list">${dn.map(m=>{const q=tipPts(m,tips[m.id]);return`<div class="su"><div><div>${e(R.label(m.a))} gegen ${e(R.label(m.b))}${m.st==='open'?'':', '+res(m)}</div><div class="mut sm">Dein Tipp: ${tipTxt(m,tips[m.id])}</div></div><span class="st ${q?'ok':q===0?'no':''}">${q==null?'Läuft':q===0?'0 Punkte':'+'+q}</span></div>`}).join('')}</div>`:''}`;
  }
  const rk=x?.rang||[];
  return`<div class="two"><section><h2>Tippspiel</h2>${l}<div style="margin-top:16px">${rules}</div></section><section><h2>Rangliste</h2>${rk.length?`<table><thead><tr><th></th><th>Name</th><th>Richtig</th><th>Punkte</th></tr></thead><tbody>${rk.map(r=>`<tr class="${r.ich?'q':''}"><td>${r.platz}</td><td>${e(r.name)}${r.ich?' (du)':''}</td><td>${r.richtig}</td><td>${r.punkte}</td></tr>`).join('')}</tbody></table><p class="mut sm" style="margin-top:10px">${x.n===1?'Eine Person tippt':x.n+' Personen tippen'} mit. Bei gleichen Punkten zählen die richtigen Tipps.</p>`:'<p class="mut">Noch tippt niemand mit.</p>'}</section></div>`;
}
async function tipJoin(){
  const d=dcNorm($('#td').value),er=$('#terr'),go=$('#tgo'),say=x=>{const q=$('#terr');if(q){q.textContent=x;q.hidden=!x}};if(!dcOk(d))return say(DCHELP);
  go.disabled=true;
  try{const r=await sb.rpc('turnier_tipp_los',{p_tid:S.id,p_discord:d});if(r.error)say(rpcErr(r.error));else{ls.set('tip-'+S.id,JSON.stringify(r.data));S.tn='';tipBusy=false;await loadTip();toast('Du bist dabei. Viel Glück!')}}catch(x){console.error(x);say('Keine Verbindung zur Datenbank. Versuch es nochmal.')}
  if($('#tgo'))$('#tgo').disabled=false;
}
const tipSend=new Set;
async function tipSet(id,p){
  const k=tipMe(),me=S.tip?.me;if(!k||!me||me.tips[id]||tipSend.has(id))return;tipSend.add(id);
  const m=S.M[id],ta=m?R.res(m.a):'',tb=m?R.res(m.b):'';let r;
  try{r=await sb.rpc('turnier_tippen',{p_tid:S.id,p_id:k.id,p_code:k.code,p_match:id,p_pick:p,p_ta:ta,p_tb:tb})}catch(x){r={error:{message:String(x)}}}
  tipSend.delete(id);
  if(r.error){toast(rpcErr(r.error));return loadTip()}
  if(S.tip?.me)S.tip.me.tips={...S.tip.me.tips,[id]:{p,ta,tb}};setDraft(id,null);toast('Tipp abgegeben.');loadTip();
}
async function tipAdmin(){
  S.sheet=null;openD('Tippspiel auswerten','<p class="mut">Wird geladen.</p>');
  try{
    const l=chk(await sb.rpc('turnier_tipp_admin',{p_tid:S.id})),top=l.filter(x=>x.platz===1&&x.punkte>0);S.tl=l;
    openD('Tippspiel auswerten',`${R.champ?'':'<div class="note">Das Turnier läuft noch, die Punkte können sich ändern.</div>'}${top.length?`<h3>${top.length===1?'Auf Platz 1':`${top.length} Personen teilen sich Platz 1`}</h3><p style="font-size:20px;font-weight:600;overflow-wrap:anywhere" id="twin">${top.map(x=>e(x.discord)).join(', ')}</p>${top.length>1?'<button class="pri" data-a="tdraw">Unter ihnen einen Gewinner auslosen</button>':''}<hr>`:''}
    ${l.length?`<div class="list">${l.map(x=>`<div class="su"><div><strong>${x.platz}. ${e(x.discord)}</strong><div class="mut sm">${x.punkte} Punkte, ${x.richtig} richtig, ${x.tipps} Tipps</div></div><button class="mini" data-a="tkick" data-id="${e(x.id)}">${S.sure==='tk'+x.id?'Wirklich?':'Entfernen'}</button></div>`).join('')}</div>`:'<p class="mut">Noch tippt niemand mit.</p>'}<p class="mut sm" style="margin-top:12px">Diese Liste sehen nur Admins. Ob ein Discord-Name wirklich der Person gehört, prüfst du am besten mit einer Nachricht dort.</p>`);
  }catch(x){fail(x);D.close()}
}
async function dcList(){
  S.sheet=null;openD('Discord-Namen','<p class="mut">Wird geladen.</p>');
  try{const l=(await db.entries(S.id)).filter(a=>a.players&&a.dc&&a.ok),of=n=>T().teams.find(t=>(t.players||[]).some(p=>p.toLowerCase()===n.toLowerCase()))?.name||'';
    const rows=l.flatMap(a=>a.players.map((p,i)=>[p,a.dc[i],of(p)])).sort((a,b)=>a[2].localeCompare(b[2]));
    openD('Discord-Namen',rows.length?`<div class="list">${rows.map(([p,d,t])=>`<div class="su"><div><strong>${e(p)}</strong><div class="mut sm">${e(t)}</div></div><span style="overflow-wrap:anywhere">${e(d)}</span></div>`).join('')}</div><p class="mut sm" style="margin-top:12px">Diese Liste sehen nur Admins.</p>`:'<p class="mut">Zu diesem Turnier gibt es keine Anmeldungen mit Discord-Namen.</p>')}catch(x){fail(x);D.close()}
}
const V={
  tipp:tippView,
  live(){const L=R.list,lv=L.filter(m=>m.st==='live'),hm=R.champ?null:L.find(m=>m.st==='live')||L.find(m=>m.st==='open'),nx=L.filter(m=>m.st==='open'&&m!==hm).slice(0,6),dn=L.filter(m=>m.st==='done').sort((a,b)=>(b.ended||0)-(a.ended||0)).slice(0,6);
    return`${lv.length>1?`<h2>Läuft gerade</h2>${list(lv)}`:''}<div class="two"><section><h2>Als Nächstes</h2>${list(nx,hm&&!R.champ?'Danach kommt kein weiteres Spiel.':'Alle Spiele sind durch.')}${prBox()}</section><section>${dn.length?`<h2>Letzte Ergebnisse</h2>${list(dn,'')}`:`<h2>Teams</h2><div class="list tl">${T().teams.map(t=>`<div class="su">${emb(t.name)}<div><strong>${e(t.name)}</strong>${t.players?.length?`<div class="mut sm">${e(t.players.join(', '))}</div>`:''}</div></div>`).join('')}</div>`}</section></div>`},
  plan(){const f=ls.get('team-'+S.id)||'';const L=R.list.filter(m=>!f||R.res(m.a)===f||R.res(m.b)===f);let d='';let h='',open=false;
    for(const m of L){const x=m.at.slice(0,10);if(x!==d){if(open)h+='</div>';h+=`<h2>${day(m.at)}</h2><div class="list">`;open=true;d=x}h+=mrow(m)}
    return`<div class="f" style="max-width:340px;margin-top:20px"><label for="team">Mein Team</label><select id="team" data-c="team"><option value="">Alle Teams</option>${T().teams.map(t=>`<option value="${e(t.id)}" ${f===t.id?'selected':''}>${e(t.name)}</option>`).join('')}</select></div>${h?h+'</div>':'<p class="mut">Keine Spiele gefunden.</p>'}`},
  gruppen(){return`<div class="two">${R.tables.map(table).join('')}</div><p class="mut sm" style="margin-top:16px">Farbig markierte Plätze kommen weiter. Bei Punktgleichheit zählen Differenz, dann erzielte ${KIND[T().kindId][0]}, dann der direkte Vergleich, zuletzt die Setzreihenfolge.</p>`},
  baum(){return`<h2>Turnierbaum</h2><div class="scroll">${bracket()}</div>`},
  stats(){const t=T(),u=KIND[t.kindId][0],d=R.list.filter(m=>m.st==='done');
    const best=[...d].sort((a,b)=>{const x=score(t,a),y=score(t,b);return Math.abs(y[0]-y[1])-Math.abs(x[0]-x[1])})[0],most=[...d].sort((a,b)=>{const x=score(t,a),y=score(t,b);return y[0]+y[1]-x[0]-x[1]})[0];
    return`<h2>Teams</h2><table><thead><tr><th></th><th>Team</th><th>Sp.</th><th>S-U-N</th><th>${u}</th><th>Diff.</th></tr></thead><tbody>${R.stats.map((r,i)=>`<tr><td>${i+1}</td><td><span class="n">${emb(R.tm[r.id].name)}${e(R.tm[r.id].name)}</span></td><td>${r.n}</td><td>${r.w}-${r.d}-${r.l}</td><td>${r.f}:${r.a}</td><td>${r.f-r.a>0?'+':''}${r.f-r.a}</td></tr>`).join('')}</tbody></table>
    <div class="two">${t.kind==='sets'?'':`<section><h2>${mc()?'Meiste Kills':'Beste Spieler'}</h2>${R.scorers.length?`<table><thead><tr><th></th><th>Spieler</th><th>Team</th><th>${mc()?'Kills':u}</th></tr></thead><tbody>${R.scorers.slice(0,20).map((x,i)=>`<tr><td>${i+1}</td><td>${e(x.n)}</td><td>${R.tm[x.t]?`<span class="n" style="justify-content:end">${e(R.tm[x.t].name)}${emb(R.tm[x.t].name)}</span>`:''}</td><td>${x.c}</td></tr>`).join('')}</tbody></table>`:`<p class="mut">Noch keine ${mc()?'Kills':'Treffer'} eingetragen.</p>`}</section>`}
    <section><h2>Rekorde</h2>${best?`<p class="mut">Höchster Sieg</p><div class="list">${mrow(best)}</div><p class="mut" style="margin-top:16px">Meiste ${u} in einem Spiel</p><div class="list">${mrow(most)}</div>`:'<p class="mut">Kommt nach dem ersten Ergebnis.</p>'}</section></div>`}
};
/* Solange Maus oder Finger gedrückt sind, wird nichts neu gezeichnet. Sonst verschwindet der Knopf vor dem Loslassen und der Klick geht verloren. */
let held=false,later=false,heldT;
const release=()=>{clearTimeout(heldT);held=false;if(later){later=false;paint()}};
addEventListener('pointerdown',()=>{clearTimeout(heldT);held=true},true);
addEventListener('pointerup',()=>{clearTimeout(heldT);heldT=setTimeout(release,120)},true);
addEventListener('click',()=>{clearTimeout(heldT);held=false;if(later)setTimeout(()=>{if(!held)release()})},true);
for(const x of['pointercancel','contextmenu','dragend','blur'])addEventListener(x,v=>{if(x!=='blur'||v.target===window)release()},true);
function paint(){
  if(held){later=true;return}
  const t=T();R=t&&Object.keys(S.M).length?calc(t,S.M):null;if(R)R.likes=likeMap(t.likes);
  const app=$('#app');let h;document.body.classList.toggle('mc',mc());
  const note=S.late?'<div class="note">Die Live-Daten sind gerade nicht erreichbar. Die Seite versucht es automatisch weiter.'+(S.why?` <span class="sm">(${e(S.why)})</span>`:'')+'</div>':'';
  if(isSu(t)){R=null;suPaint(t,note);return}
  if(app._k){app._k=null;app._h=null}
  if(!t||!R){
    const msg=S.mode==='load'||(t&&!R)?['Turnier wird geladen','Einen Moment.']:S.mode==='setup'?['Fast fertig','Trag in der Datei config.js die Projekt-URL und den öffentlichen Schlüssel aus Supabase ein.']:S.admin?['Noch kein Turnier','Leg Teams, Modus und Plätze fest. Spielplan und Turnierbaum entstehen automatisch.']:['Noch kein Turnier','Sobald die Turnierleitung eins anlegt, erscheint es hier.'];
    h=`<header class="floor band">${FLOOR}<div class="in empty" style="padding-block:clamp(60px,14vw,150px)"><h1>${msg[0]}</h1><p style="margin:12px 0 22px">${msg[1]}</p>${S.mode==='live'&&S.admin&&!t?'<button data-a="new">Turnier anlegen</button>':''}</div></header><main class="band"><div class="in">${note}</div></main>`;
  }else{
    const dn=R.list.filter(m=>m.st==='done').length,tabs=[['live','Live'],['plan','Plan'],...(t.groups?[['gruppen','Gruppen']]:[]),['baum','Baum'],['stats','Statistik'],...(t.tipp?[['tipp','Tippen']]:[])];
    if(S.view==='gruppen'&&!t.groups||S.view==='tipp'&&!t.tipp)S.view='live';if(S.view==='tipp'&&S.tip?.tid!==t.id&&!tipBusy)setTimeout(loadTip);
    h=`<header class="floor band">${mc()?BLOCK:FLOOR}<div class="in"><div class="top"><div><h1>${e(t.name)}</h1><p>${dn} von ${R.list.length} Spielen gespielt</p>${info(t)}</div><div class="row">${S.ts.length>1?`<select id="tsel" data-c="tsel" aria-label="Turnier wählen">${S.ts.map(x=>`<option value="${e(x.id)}" ${x.id===t.id?'selected':''}>${e(x.name)}</option>`).join('')}</select>`:''}<button data-a="beam">Beamer</button>${S.admin&&S.mode==='live'?'<button data-a="manage">Verwalten</button>':''}</div></div>${S.view==='live'?hero():''}</div></header>
    <nav class="band"><div class="in">${tabs.map(([k,l])=>`<button data-a="tab" data-v="${k}" ${S.view===k?'aria-current="page"':''}>${l}</button>`).join('')}</div></nav><main class="band"><div class="in">${note}${['live','plan'].includes(S.view)?myCard():''}${V[S.view]()}</div></main>`;
  }
  if(app._h!==h){const sc=app.querySelector('.scroll')?.scrollLeft||0,f=document.activeElement?.id;app.innerHTML=h;app._h=h;const s=app.querySelector('.scroll');if(s)s.scrollLeft=sc;if(f&&app.querySelector('#'+CSS.escape(f)))$('#'+CSS.escape(f)).focus({preventScroll:true})}
  alertMe();if(S.sheet)sheet();if(!$('#beam').hidden)beam();
}

/* Spiel-Dialog */
const D=$('#dlg');
const openD=(title,body)=>{const h=`<div class="dh"><h3>${title}</h3><button data-a="close">Schließen</button></div><div class="db">${body}</div>`;if(!S.sheet||!D.open||D._h!==h)D.innerHTML=h;D._h=h;if(!D.open)D.showModal()};
D.addEventListener('close',()=>{S.sheet=null});
function sheet(){
  if(held){later=true;return}
  const m=S.M[S.sheet];if(!m||!R)return;
  if(D.open&&D.contains(document.activeElement)&&/INPUT|SELECT/.test(document.activeElement.tagName))return;
  const t=T(),sets=t.kind==='sets',s=score(t,m),adm=S.admin&&S.mode==='live',ok=ready(m);
  const when=`${roundName(t,m)}, Spiel ${m.no}`;
  if(!adm){
    const pl=(m.p||[]).filter(x=>x.c>0);
    return openD(e(when),`<div class="pad"><b>${emS(m,"a")}${e(R.label(m.a))}</b><b>${emS(m,"b")}${e(R.label(m.b))}</b></div><p class="big" style="font-size:72px;font-weight:700;text-align:center;margin:10px auto">${m.st==='open'?hhmm(m.at):res(m)}</p><p class="mut" style="text-align:center;margin:auto">${m.st==='live'?'<span class="lv">Live</span> ':''}${day(m.at)}, ${hhmm(m.at)} Uhr, ${e(t.courts[m.court])}${modeOf(m)?', '+e(modeOf(m)):''}${extra(m)}</p>${setTxt(m)?`<p style="text-align:center;margin:12px auto">Sätze: ${e(setTxt(m))}</p>`:''}${pl.length?`<hr>${pl.map(x=>`<p>${e(x.n)} (${e(R.tm[x.t]?.name)}): ${x.c}${mc()?' Kills':''}</p>`).join('')}`:''}`);
  }
  const cur=sets?(m.sets.at(-1)||[0,0]):[m.sa,m.sb];
  const dep=Object.values(S.M).some(x=>x.st!=='open'&&[x.a,x.b].some(q=>q.w===m.id||q.l===m.id||(m.k==='g'&&q.g===m.g)));
  let h='';
  if(!ok)h+=`<div class="note">${e(R.label(m.a))} gegen ${e(R.label(m.b))}. Ergebnisse kannst du eintragen, sobald beide Teams feststehen.</div>`;
  else{
    if(dep)h+='<div class="note">Achtung: Ein Folgespiel läuft schon oder ist beendet. Änderst du den Sieger, ändert sich dort die Paarung.</div>';
    h+=`<div class="pad">${['a','b'].map((k,i)=>`<div><b>${emS(m,k)}${e(R.label(m[k]))}</b><input id="s${k}" type="number" inputmode="numeric" min="0" value="${cur[i]}" data-c="sc" data-i="${i}" aria-label="Stand ${e(R.label(m[k]))}"><div class="pm"><button data-a="inc" data-i="${i}" data-d="-1" aria-label="Minus">−</button><button class="pri" data-a="inc" data-i="${i}" data-d="1" aria-label="Plus">+</button></div></div>`).join('')}</div>`;
    if(sets){h+=`<p style="text-align:center;margin:14px auto 0"><strong>Satz ${Math.max(1,m.sets.length)}</strong> · Sätze ${s[0]}:${s[1]} · Best of ${t.bestOf}</p>${m.sets.slice(0,-1).map((x,j)=>`<div class="set"><span>Satz ${j+1}</span>${[0,1].map(i=>`<input id="x${j}${i}" type="number" inputmode="numeric" min="0" value="${x[i]}" data-c="set" data-j="${j}" data-i="${i}" aria-label="Satz ${j+1}">`).join('')}<button data-a="delset" data-j="${j}" aria-label="Satz ${j+1} löschen">×</button></div>`).join('')}`}
    else if(mc())h+=`<p style="text-align:center;margin:14px auto 0">Runden · Wer zuerst ${Math.ceil(t.bestOf/2)} hat, gewinnt.</p>`;
    if(!sets&&['a','b'].some(k=>R.tm[R.res(m[k])].players?.length))h+=`${mc()?'<h3 style="margin-top:18px">Kills</h3>':''}<div class="pls">${['a','b'].map(k=>{const id=R.res(m[k]);return`<div>${(R.tm[id].players||[]).map(n=>{const c=(m.p||[]).find(x=>x.t===id&&x.n===n)?.c||0;return`<div class="pl"><button data-a="pl" data-k="${k}" data-n="${e(n)}" data-d="1">${e(n)}${c?` <strong>${c}</strong>`:''}</button>${c?`<button data-a="pl" data-k="${k}" data-n="${e(n)}" data-d="-1" aria-label="${mc()?'Kill':'Treffer'} von ${e(n)} zurücknehmen">−</button>`:''}</div>`}).join('')}</div>`}).join('')}</div>`;
    if(S.tie)h+=`<div class="note">Unentschieden. Wer kommt weiter?<div class="row act">${['a','b'].map(k=>`<button class="pri" data-a="win" data-k="${k}">${e(R.label(m[k]))}</button>`).join('')}</div></div>`;
    h+=`<div class="row act">${m.st==='open'?'<button data-a="golive">Spiel starten</button>':''}${sets&&m.st!=='done'&&m.sets.length<t.bestOf?'<button data-a="nextset">Satz fertig, nächster</button>':''}${m.st!=='done'?'<button class="pri" data-a="done">Spiel beenden</button>':'<button data-a="golive">Wieder öffnen</button>'}</div>${m.st==='done'?`<p class="mut" style="margin-top:10px">Beendet${extra(m)}. Korrekturen werden sofort gespeichert.</p>`:''}`;
  }
  h+=`<hr><div class="g2"><div class="f"><label for="mat">Beginn</label><input id="mat" type="datetime-local" value="${e(m.at)}" data-c="at"></div><div class="f"><label for="mco">${mc()?"Arena":"Platz"}</label><select id="mco" data-c="court">${t.courts.map((c,i)=>`<option value="${i}" ${i===m.court?'selected':''}>${e(c)}</option>`).join('')}</select></div></div>${mc()&&t.modes?.length>1&&ok?`<div class="f"><label for="mmo">PvP-Modus</label><select id="mmo" data-c="mmo">${[...new Set([...t.modes,modeOf(m)])].map(x=>`<option ${x===modeOf(m)?'selected':''}>${e(x)}</option>`).join('')}</select><span class="mut sm">Vorschlag nach den Lieblingsmodi beider Teams.</span></div>`:''}${m.st!=='open'?`<button class="red" data-a="reset">${S.sure==='reset'?'Wirklich alles löschen?':'Ergebnis zurücksetzen'}</button>`:''}`;
  openD(e(when),h);
}
const touch=m=>{if(m.st==='open'){m.ta=R.res(m.a);m.tb=R.res(m.b);m.tl=true}if(modeOf(m))m.mode=modeOf(m);if(m.st==='open'){m.st='live';m.started=Date.now()}if(T().kind==='sets'&&!m.sets.length)m.sets=[[0,0]]};
const need=()=>Math.ceil(T().bestOf/2);
const setCur=(m,i,v)=>{v=Math.max(0,Math.min(999,Math.round(+v)||0));if(mc()){const w=need();if(v>=w&&(i?m.sa:m.sb)>=w)return toast('Das andere Team hat schon gewonnen.');v=Math.min(w,v)}if(T().kind==='sets')m.sets[m.sets.length-1][i]=v;else m[i?'sb':'sa']=v};
const getCur=(m,i)=>T().kind==='sets'?m.sets.at(-1)[i]:m[i?'sb':'sa'];
const finish=(m,w)=>{m.st='done';m.ended=Date.now();m.win=w||null};
/* nach Korrektur eines beendeten Spiels: Gleichstand in der K.-o.-Runde braucht wieder einen Sieger */
const recheck=m=>{if(m.st==='done'){const[a,b]=score(T(),m);if(mc()&&Math.max(a,b)<need()){m.st='live';m.win=null;return toast('Noch kein Sieger: Spiel ist wieder offen.')}if(a!==b)m.win=null;else if((m.k==='k'||T().kind==='sets')&&!m.win){m.st='live';toast('Gleichstand: Spiel ist wieder offen.')}}};

/* Team-Editor: Karten mit Namen und antippbaren Spielern */
let TE=null,draft=null;
const newT=()=>({name:'',players:[],pend:''});
const teSplit=s=>s.split(/[,;\n]/).map(x=>x.trim().slice(0,40)).filter(Boolean);
const teAdd=(t,s)=>{t.players=[...new Set([...t.players,...teSplit(s)])].slice(0,30)};
const teCard=(t,i)=>`<div class="tc"><div class="th"><input id="tn${i}" data-tn="${i}" value="${e(t.name)}" maxlength="40" placeholder="Team ${i+1}" aria-label="Name von Team ${i+1}" enterkeyhint="next" autocomplete="off">${TE.fixed?'':`<button type="button" data-a="tdel" data-i="${i}" aria-label="Team ${i+1} entfernen">×</button>`}</div><div class="chips">${t.players.map((p,j)=>`<button type="button" class="chip" data-a="pdel" data-i="${i}" data-j="${j}" aria-label="${e(p)} entfernen">${e(p)} ×</button>`).join('')}<input id="tp${i}" data-tp="${i}" value="${e(t.pend)}" placeholder="${t.players.length?'Noch ein Spieler':'Spieler eintippen, dann Enter'}" aria-label="Spieler für Team ${i+1}" enterkeyhint="enter" autocomplete="off" autocapitalize="off" spellcheck="false"></div>${TE.likes?.size&&t.players.length>1?(c=>c?`<p class="sm mut" style="margin:8px 0 0">${c.length?`Gemeinsam: ${e(c.join(', '))}`:'Kein gemeinsamer Lieblingsmodus'}</p>`:'')(both(t.players,TE.likes)):''}</div>`;
function teDraw(focus){$('#te').innerHTML=TE.list.map(teCard).join('');if(focus){const x=$('#'+focus);x?.focus();x?.scrollIntoView({block:'nearest'})}if($('#pv'))preview()}
const teTeams=()=>TE.list.map((t,i)=>{const c={...t};teAdd(c,c.pend);const name=c.name.trim();return{name:name||(c.players.length||TE.fixed?`Team ${i+1}`:''),players:c.players}}).filter(t=>t.name).map((t,i)=>({id:'x'+i,...t}));
const teNext=i=>{if(TE.list[i+1])return $('#tn'+(i+1)).focus();if(TE.fixed)return;TE.list.push(newT());teDraw('tn'+(i+1))};
const teFill=l=>{const o=TE.list.filter(t=>t.name.trim()||t.players.length||t.pend.trim());TE.list=[...o,...l.map(t=>({name:t.name,players:t.players,pend:''}))]};
document.addEventListener('input',v=>{const d=v.target.dataset;if(d.tn)TE.list[d.tn].name=v.target.value;
  if(d.tp){const t=TE.list[d.tp];t.pend=v.target.value;if(/[,;]/.test(t.pend)){teAdd(t,t.pend);t.pend='';teDraw('tp'+d.tp)}}});
document.addEventListener('keydown',v=>{const d=v.target.dataset||{};if(v.isComposing)return;
  if(v.target.id==='mon'&&v.key==='Enter'){v.preventDefault();return A.moadd()}
  if(d.tn&&v.key==='Enter'){v.preventDefault();$('#tp'+d.tn).focus()}
  if(d.tp){const i=+d.tp,t=TE.list[i];if(v.key==='Enter'){v.preventDefault();if(!t.pend.trim())return teNext(i);teAdd(t,t.pend);t.pend='';teDraw('tp'+i)}
    if(v.key==='Backspace'&&!v.target.value&&t.players.length){v.preventDefault();t.pend=t.players.pop();teDraw('tp'+i)}}});
document.addEventListener('paste',v=>{const d=v.target.dataset||{},s=v.clipboardData?.getData('text')||'';if(!s.trim().includes('\n'))return;
  if(d.tp){v.preventDefault();const t=TE.list[d.tp];teAdd(t,s);teDraw('tp'+d.tp)}
  else if(d.tn&&!TE.fixed){v.preventDefault();teFill(parseTeams(s));teDraw()}});

/* Anlegen */
function form(st,entries){
  S.st=st?{t:st,entries}:null;
  const d=new Date;d.setMinutes(0,0,0);d.setHours(d.getHours()+1);
  openD(st?'Turnier starten':'Turnier anlegen',`<form id="f"><div class="f"><label for="n">Name</label><input id="n" required maxlength="60" placeholder="z. B. Hallencup 2027"></div>
  <div class="g2"><div class="f"><label for="kd">Was wird gespielt?</label><select id="kd"><option value="goals">Fußball, Tischfußball (Tore)</option><option value="sets">Tennis, Tischtennis, Darts (Sätze)</option><option value="mc">Minecraft PvP (Team gegen Team, Best of 3)</option><option value="maps">E-Sports (Maps)</option><option value="pts">Etwas anderes (Punkte)</option></select></div><div class="f" id="bow" hidden><label for="bo">Best of</label><select id="bo"><option>1</option><option selected>3</option><option>5</option><option>7</option><option>9</option></select></div>
  <div class="f"><label for="md">Modus</label><select id="md"><option value="group">Gruppenphase + K.-o.</option><option value="ko">Nur K.-o.</option></select></div>
  <div class="f" ${st?'hidden':''}><label for="sr">Wie kommen die Teams rein?</label><select id="sr"><option value="signup" ${st?'':'selected'}>Über eine Anmeldeseite</option><option value="self" ${st?'selected':''}>Ich trage sie selbst ein</option></select></div></div>
  <div class="g2" id="suw"><div class="f"><label for="sz">Spieler pro Team</label><input id="sz" type="number" min="1" max="10" value="2"></div><div class="f"><label for="mx">Maximale Anzahl an Teams</label><input id="mx" type="number" min="2" max="256" value="16"></div></div>
  <div class="f" id="mow" hidden><strong>PvP-Modi</strong><span class="mut sm">Aus diesen wählen die Spieler bei der Anmeldung ihre Favoriten. Nur einen auswählen heißt: Alle Matches laufen in diesem Modus.</span><div class="pick" id="mol"></div><div class="row" style="flex-wrap:nowrap"><input id="mon" maxlength="24" placeholder="Eigener Modus" aria-label="Eigener Modus" autocomplete="off"><button type="button" data-a="moadd">Hinzufügen</button></div></div>
  <div id="mcw" hidden><div class="f"><label for="sv">Server-Adresse (optional)</label><input id="sv" maxlength="80" autocapitalize="off" spellcheck="false" placeholder="play.beispiel.net"><span class="mut sm">Sehen alle Zuschauer.</span></div></div>
  <div class="f" id="tew"><strong>Teams und Spieler</strong>${st?`<div class="row"><button type="button" data-a="remix">Einzelspieler neu auslosen</button></div>`:''}<span class="mut sm">Spieler mit Enter hinzufügen, zum Entfernen antippen. Zweimal Enter springt zum nächsten Team.</span><div id="te"></div><div class="row"><button type="button" class="pri" data-a="tadd">Team hinzufügen</button>${st?'':'<button type="button" data-a="sample">Beispiele einfügen</button>'}</div>
  <details><summary>Fertige Liste einfügen</summary><textarea id="tm" rows="5" aria-label="Teamliste" placeholder="Obsidian: Blockbert, Kiesel_7&#10;Redstoner: Funke99, Kabelsalat"></textarea><span class="mut sm">Ein Team pro Zeile, Spieler nach dem Doppelpunkt.</span><div><button type="button" data-a="paste">Übernehmen</button></div></details></div>
  <div class="g2" id="gw"><div class="f"><label for="gr">Gruppen</label><input id="gr" type="number" min="1" max="64" value="2"></div><div class="f"><label for="ad">Weiter pro Gruppe</label><input id="ad" type="number" min="1" max="8" value="2"></div><div class="f"><label for="wp">Punkte pro Sieg</label><input id="wp" type="number" min="1" max="5" value="3"></div></div>
  <div class="f"><label for="co">Plätze, Tische oder Arenen, mit Komma getrennt</label><input id="co" value="Platz 1, Platz 2"></div>
  <div class="g2"><div class="f"><label for="st">Beginn</label><input id="st" type="datetime-local" value="${stamp(d.getTime())}"></div><div class="f"><label for="du">Minuten pro Spiel</label><input id="du" type="number" min="1" max="600" value="12"></div><div class="f"><label for="pa">Minuten Pause</label><input id="pa" type="number" min="0" max="240" value="3"></div></div>
  <label class="row f" id="shw" style="display:flex"><input type="checkbox" id="sh" checked>Reihenfolge der Teams auslosen</label><label class="row f" style="display:flex"><input type="checkbox" id="th" checked>Spiel um Platz 3</label><label class="row f" style="display:flex"><input type="checkbox" id="ti" checked>Tippspiel für Zuschauer</label>${prFields(st?.prize||null)}
  <div class="note" id="pv"></div><button class="pri" style="width:100%" id="go">${st?'Turnier starten':'Turnier anlegen'}</button></form>`);
  if(st){
    const list=assemble(entries,st.signup.size),n=list.length,g=Math.max(1,Math.min(64,Math.floor(n/4)));TE={list};
    const V={n:st.name,kd:st.kindId,bo:st.bestOf,md:st.mode,sv:st.server||'',wp:st.winPts,co:st.courts.join(', '),st:st.start,du:st.dur,pa:st.pause,gr:g,ad:Math.max(1,Math.min(2,Math.floor(n/g)))};
    for(const k in V)$('#'+k).value=V[k];$('#th').checked=st.third;$('#ti').checked=st.tipp!==false;S.fm=[...(st.modes||(st.kit?[st.kit]:[]))];TE.likes=likeMap(likesOf(entries));
  }else{TE=draft??={list:[newT(),newT()]};if(!S.fd)S.fm=[...(S.fd=['Sword','Axe','Crystal'])];else S.fm=[...S.fd]}
  moDraw();
  teDraw();
}
const parseTeams=s=>s.split('\n').map(l=>l.trim()).filter(Boolean).map((l,i)=>{const k=l.indexOf(':');return{id:'x'+i,name:(k>0?l.slice(0,k):l).trim().slice(0,40),players:k>0?[...new Set(l.slice(k+1).split(',').map(x=>x.trim().slice(0,40)).filter(Boolean))].slice(0,30):[]}});
function read0(){
  const v=i=>$('#'+i).value,n=(i,a,b)=>Math.max(a,Math.min(b,Math.round(+v(i))||a)),k=v('kd');
  const c={name:v('n').trim(),kindId:k,kind:k==='sets'?'sets':'score',bestOf:k==='mc'?3:+v('bo'),mode:v('md'),groups:n('gr',1,64),adv:n('ad',1,8),winPts:n('wp',1,5),courts:v('co').split(',').map(x=>x.trim()).filter(Boolean).slice(0,20),kit:'',modes:k==='mc'?[...S.fm]:[],server:k==='mc'?v('sv').trim():'',start:v('st'),dur:n('du',1,600),pause:n('pa',0,240),third:$('#th').checked,tipp:$('#ti').checked};const pr=prRead();c.prize=pr.prize;
  const su=v('sr')==='signup';if(su)c.signup={open:true,size:n('sz',1,10),max:n('mx',2,256)};
  const teams=su?[]:teTeams();let err='';
  if(su)err=!c.courts.length?'Trag mindestens einen Platz ein.':!c.start?'Wähl einen Beginn.':'';
  else if(teams.length<2)err='Trag mindestens zwei Teams ein.';else if(teams.length>256)err='Mehr als 256 Teams gehen nicht.';
  else if(new Set(teams.map(t=>t.name.toLowerCase())).size<teams.length)err='Zwei Teams heißen gleich.';
  else if(k==='mc'&&(()=>{const p=teams.flatMap(t=>t.players.map(x=>x.toLowerCase()));return new Set(p).size<p.length})())err='Ein Spieler steht in zwei Teams.';
  else if(!c.courts.length)err='Trag mindestens einen Platz ein.';else if(!c.start)err='Wähl einen Beginn.';
  else if(c.mode==='group'){const mn=Math.floor(teams.length/c.groups);if(mn<2)err='Zu viele Gruppen: Jede braucht mindestens zwei Teams.';else if(c.adv>mn)err=`Es können höchstens ${mn} pro Gruppe weiterkommen.`;else if(c.groups*c.adv<2)err='Mindestens zwei Teams müssen weiterkommen.'}
  if(!err&&countM(teams.length,c)>1000)err=`Das wären ${countM(teams.length,c)} Spiele, möglich sind 1000. Nimm mehr Gruppen, zum Beispiel ${Math.min(64,Math.ceil(teams.length/4))}.`;
  return{c,teams,err};
}
const moDraw=()=>{$('#mol').innerHTML=`<div>${[...new Set([...MODES,...S.fm])].map(x=>`<label><input type="checkbox" data-c="mo" value="${e(x)}" ${S.fm.includes(x)?'checked':''}><span>${e(x)}</span></label>`).join('')}</div>`};
const moSet=l=>{S.fm=l.slice(0,12);if(!S.st)S.fd=[...S.fm]};
function preview(){
  const mk=$('#kd').value==='mc',co=$('#co');$('#bow').hidden=$('#kd').value!=='sets';$('#mcw').hidden=$('#mow').hidden=!mk;
  if(mk&&co.value==='Platz 1, Platz 2')co.value='Arena 1, Arena 2';else if(!mk&&co.value==='Arena 1, Arena 2')co.value='Platz 1, Platz 2';const su=$('#sr').value==='signup';$('#suw').hidden=!su;$('#tew').hidden=$('#shw').hidden=su;$('#shw').style.display=su?'none':'flex';$('#gw').hidden=su||$('#md').value!=='group';
  prDraw($('#th').checked);const{c,teams,err}=read(),p=$('#pv');$('#go').disabled=!!err;
  if(err)return p.textContent=err;
  if(c.signup)return p.textContent=`Platz für ${c.signup.max} Teams mit ${c.signup.size===1?'einem Spieler':`je ${c.signup.size} Spielern`}. ${c.mode==='group'?'Die Gruppen legst du beim Start fest.':'Den Spielplan gibt es beim Start.'}`;
  const z=S.st?.t.signup.size,odd=z?teams.filter(t=>t.players.length!==z):[];
  const b=build(c,teams);p.textContent=(odd.length?`Achtung, nicht ${z} Spieler: ${odd.slice(0,5).map(t=>`${t.name} (${t.players.length})`).join(', ')}${odd.length>5?' und weitere':''}. `:'')+`${teams.length} Teams, ${b.matches.length} Spiele, Ende gegen ${hhmm(stamp(b.end))} Uhr${stamp(b.end).slice(0,10)!==c.start.slice(0,10)?' ('+day(stamp(b.end))+')':''}.`;
}
/* Preispool im Formular prüfen */
const read=()=>{const x=read0();if(!x.err)x.err=prRead().err||(x.c.signup?'':prFit(x.c.prize,x.c.mode==='group'?x.c.groups*x.c.adv:x.teams.length));return x};
async function create(){
  const{c,teams,err}=read();if(err)return;if(!c.name)return $('#n').focus();
  if(c.signup){const id=rid(),go=$('#go');go.disabled=true;try{await db.doc('t/'+id).set({...c,phase:'signup',teams:[],groups:null,created:Date.now()});D.close();location.hash=id;toast('Anmeldung ist offen. Den Link findest du unter Verwalten.')}catch(x){fail(x);go.disabled=false}return}
  const old=S.st?.t;
  if($('#sh').checked)for(let i=teams.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[teams[i],teams[j]]=[teams[j],teams[i]]}
  const b=build(c,teams),id=old?old.id:rid(),go=$('#go');go.disabled=true;let n=0;
  try{
    go.textContent='Speichere …';await db.bulk(id,b.matches);
    await db.doc('t/'+id).set({...c,teams,groups:b.groups&&b.groups.map(ids=>({ids})),size:b.size,rounds:b.rounds,likes:old?likesOf(S.st.entries):[],created:old?old.created:Date.now()});
    if(!old)draft=null;S.st=null;D.close();S.view='live';location.hash=id+'-live';
  }catch(x){fail(x);go.disabled=false;go.textContent='Nochmal versuchen'}
}
function manage(){
  if(isSu(T()))return suManage();
  const t=T();S.sheet=null;
  openD('Verwalten',`<h3>Zeitplan verschieben</h3><p class="mut">Gilt für alle Spiele, die noch nicht begonnen haben.</p><div class="row">${[-10,-5,5,10,15].map(n=>`<button data-a="shift" data-n="${n}">${n>0?'+':'−'}${Math.abs(n)} Min.</button>`).join('')}</div><hr>
  <h3>Zuschauer einladen</h3><p>Schick einfach den Link. Zuschauer brauchen kein Konto.</p><button data-a="link">Link kopieren</button><hr>
  ${prManage()}<h3>Tippspiel</h3><p>${t.tipp?'Läuft. Zuschauer tippen im Reiter „Tippen“.':'Ist ausgeschaltet.'}</p><div class="row">${t.tipp?'<button data-a="tipAdmin">Auswerten</button>':''}<button data-a="tipOn">${t.tipp?'Ausschalten':'Einschalten'}</button></div><hr>
  <h3>Discord-Namen der Spieler</h3><button data-a="dcList">Liste anzeigen</button><hr>
  <h3>Weitere Admins</h3><p>In Supabase unter Authentication einen Benutzer anlegen und dann im SQL Editor <code>select public.turnier_make_admin('mail@beispiel.at');</code> ausführen.</p><hr>
  <div class="f"><label for="en">Turniername</label><input id="en" maxlength="60" value="${e(t.name)}"></div>${mc()?`<div class="g2">${t.modes?.length?'':`<div class="f"><label for="ek">Kit oder Spielmodus</label><input id="ek" maxlength="40" value="${e(t.kit)}"></div>`}<div class="f"><label for="es">Server-Adresse</label><input id="es" maxlength="80" value="${e(t.server)}"></div></div>`:''}<div class="f"><strong>Teams und Spieler</strong><div id="te"></div></div><button class="pri" data-a="savet">Änderungen speichern</button><hr>
  <div class="row"><button data-a="new">Neues Turnier</button><button class="red" data-a="del">Turnier löschen</button></div>`);TE={fixed:true,list:t.teams.map(x=>({name:x.name,players:[...(x.players||[])],pend:''}))};teDraw();
}
/* Beamer */
function slides(){
  const L=R.list,lv=L.filter(m=>m.st==='live'),nx=L.filter(m=>m.st==='open').slice(0,4),o=[];
  if(R.champ)o.push(`<div class="sl" style="text-align:center"><h2>Turniersieger</h2><div class="big" style="font-size:120px;font-weight:800"><span class="huge">${emb(R.tm[R.champ].name)}</span>${e(R.tm[R.champ].name)}</div></div>`);
  if(lv.length)o.push(`<div class="sl"><h2>Läuft gerade</h2>${list(lv.slice(0,5))}</div>`);
  if(nx.length)o.push(`<div class="sl"><h2>Als Nächstes</h2>${list(nx)}</div>`);
  if(T().groups&&!L.some(m=>m.k==='k'&&m.st==='done'))for(let i=0;i<R.tables.length;i+=2)o.push(`<div class="sl"><div class="two">${R.tables.slice(i,i+2).map((g,j)=>table(g,i+j)).join('')}</div></div>`);
  if(T().prize)o.push(`<div class="sl">${prBox()}</div>`);
  o.push(`<div>${bracket(Math.max(0,T().rounds-4))}</div>`);return o;
}
function beam(){
  if(!R)return;const o=slides();beamI%=o.length;const b=$('#beam');
  if(!$('#stage'))b.innerHTML=`<header><h1></h1><div class="row"><button data-a="bnext">Weiter</button><button data-a="bclose">Beenden</button></div></header><div id="stage"><div id="fit"></div></div>`;
  b.querySelector('h1').textContent=T().name;const f=$('#fit');f.style.transform='none';f.innerHTML=o[beamI];
  const s=$('#stage');f.style.transform=`scale(${Math.min(1.8,(s.clientWidth-8)/f.offsetWidth,(s.clientHeight-20)/f.offsetHeight)})`;
}
const tick=()=>{clearInterval(beamT);beamT=setInterval(()=>{beamI++;beam()},12000)};
const bclose=()=>{$('#beam').hidden=true;clearInterval(beamT);if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})};

/* Bedienung */
const A={
  tab(b){S.view=b.dataset.v;history.replaceState(null,'','#'+S.id+'-'+S.view);paint();if(S.view==='tipp')loadTip()},
  open(b){if(!$('#beam').hidden)return;S.sheet=b.dataset.id;S.tie=false;S.sure=null;sheet()},
  close(){D.close()},
  tadd(){TE.list.push(newT());teDraw('tn'+(TE.list.length-1))},
  tdel(b){TE.list.splice(+b.dataset.i,1);teDraw()},
  pdel(b){TE.list[b.dataset.i].players.splice(+b.dataset.j,1);teDraw()},
  paste(){const l=parseTeams($('#tm').value);if(!l.length)return toast('Die Liste ist leer.');teFill(l);$('#tm').value='';teDraw();toast(`${l.length} Teams übernommen.`)},ip(){const s=T().server;Promise.resolve().then(()=>navigator.clipboard.writeText(s)).then(()=>toast('Server-Adresse kopiert.'),()=>toast(s))},new(){S.sheet=null;form()},manage,
  sample(){teFill(parseTeams(($('#kd').value==='mc'?['Obsidian: Blockbert, Kiesel_7','Redstoner: Funke99, Kabelsalat','Netherkinder: Lavalars, Glutkeks','Spitzhacken: Tiefbauer, Erzengel_X','Schildwache: Konterkim, Blockade','Endstein: Perlentaucher, Leerlauf','Kritische Treffer: Sprungsina, Axtaxel','Letztes Herz: Goldapfel_, Halbtot']:['Kellerkinder: Ali, Ben, Cem','Rote Socken: Dana, Emil, Finn','Querpass: Gina, Hugo, Ida','Bolzplatzhelden: Jan, Kim, Leo','Eckball: Mia, Nico, Olga','Nachspielzeit: Paul, Rosa, Sami','Doppelpack: Tom, Uli, Vera','Abseitsfalle: Willi, Yara, Zoe']).join('\n')));teDraw()},
  inc(b){edit(m=>{touch(m);const i=+b.dataset.i;setCur(m,i,getCur(m,i)+ +b.dataset.d);recheck(m)})},
  pl(b){edit(m=>{touch(m);const k=b.dataset.k,t=R.res(m[k]),n=b.dataset.n,d=+b.dataset.d;m.p??=[];let x=m.p.find(x=>x.t===t&&x.n===n);if(!x)m.p.push(x={t,n,c:0});if(x.c+d<0)return;x.c+=d;const f=k==='a'?'sa':'sb';if(!mc())m[f]=Math.max(0,m[f]+d);recheck(m)})},
  golive(){S.tie=false;edit(m=>{const was=m.st;m.st='open';touch(m);if(was==='done')m.started=S.M[m.id].started||m.started;m.win=null;m.ended=null})},
  nextset(){const m0=S.M[S.sheet],c=m0.sets.at(-1);if(!c||c[0]===c[1])return toast('Der Satz hat noch keinen Sieger.');edit(m=>{touch(m);m.sets.push([0,0])})},
  delset(b){edit(m=>{m.sets.splice(+b.dataset.j,1);recheck(m)})},
  done(){const m=clone(S.M[S.sheet]),t=T();touch(m);
    if(t.kind==='sets'){while(m.sets.length>1&&m.sets.at(-1).every(x=>!x))m.sets.pop();if(m.sets.some(s=>s[0]===s[1]))return toast('Ein Satz hat noch keinen Sieger.');finish(m);if(!winSide(t,m))return toast('Es steht unentschieden nach Sätzen. Spielt noch einen.')}
    else{if(mc()&&Math.max(m.sa,m.sb)<need())return toast(`Ein Team braucht ${need()} gewonnene Runden.`);if(m.k==='k'&&m.sa===m.sb){S.tie=true;return sheet()}finish(m)}
    S.tie=false;save(m)},
  win(b){S.tie=false;edit(m=>{touch(m);if(m.sa!==m.sb)return finish(m);finish(m,b.dataset.k)})},
  reset(){if(S.sure!=='reset'){S.sure='reset';return sheet()}S.sure=null;edit(m=>Object.assign(m,{st:'open',sa:0,sb:0,sets:[],p:[],win:null,started:null,ended:null}))},
  async shift(b){const n=+b.dataset.n,L=R.list.filter(m=>m.st==='open');D.querySelectorAll('[data-a=shift]').forEach(x=>x.disabled=true);await pool(L,m=>save({...clone(m),at:stamp(ms(m.at)+n*6e4)}));D.querySelectorAll('[data-a=shift]').forEach(x=>x.disabled=false);toast(`${L.length} Spiele um ${n>0?'+':'−'}${Math.abs(n)} Minuten verschoben.`)},
  moadd(){const i=$('#mon'),x=i.value.trim().replace(/\s+/g,' ');if(!x)return i.focus();const o=[...MODES,...S.fm].find(y=>y.toLowerCase()===x.toLowerCase())||x;if(!S.fm.includes(o))moSet([...S.fm,o]);i.value='';moDraw();i.focus()},
  prEdit,pset(b){b.dataset.s.split(',').forEach((x,i)=>$('#pp'+i).value=x);b.closest('#f')?preview():prDraw(T().third)},
  tip(b){setDraft(b.dataset.id,b.dataset.p)},tipgo(b){const d=getDraft(b.dataset.id);if(d)tipSet(b.dataset.id,d)},tipAdmin,dcList,
  tdraw(b){const l=S.tl.filter(x=>x.platz===1);const w=l[crypto.getRandomValues(new Uint32Array(1))[0]%l.length];$('#twin').textContent='Gewinner: '+w.discord;b.textContent='Nochmal auslosen'},
  async tkick(b){const id=b.dataset.id;if(S.sure!=='tk'+id){S.sure='tk'+id;b.textContent='Wirklich?';return}S.sure=null;b.disabled=true;try{chk(await sb.rpc('turnier_tipp_weg',{p_tid:S.id,p_id:id}));loadTip();await tipAdmin()}catch(x){fail(x)}},
  async tipOn(b){b.disabled=true;const t=T();try{await suSave(t,{tipp:!t.tipp});manage()}catch(x){fail(x);b.disabled=false}},
  login:auth,launch,
  ping(){const on=ls.get('ping')!=='1';ls.set('ping',on?'1':'0');if(on){beep();try{window.Notification?.permission==='default'&&Notification.requestPermission()?.catch?.(()=>{})}catch{}}paint()},
  remix(){TE.list=assemble(S.st.entries,S.st.t.signup.size);teDraw();toast('Neu ausgelost.')},
  sumore(){S.more=true;paint();$('#su0').focus()},
  async suopen(b){const t=T();b.disabled=true;try{await suSave(t,{signup:{...t.signup,open:!t.signup.open}});suManage()}catch(x){fail(x);b.disabled=false}},
  suhide(b){setMine(mine().filter(x=>x.id!==b.dataset.id));delete S.own[b.dataset.id];paint()},
  async suok(b){b.disabled=true;try{await okay([b.dataset.id])}catch(x){fail(x);b.disabled=false}},
  async suall(){if(S.sure!=='all'){S.sure='all';return paint()}S.sure=null;try{await okay(suList().filter(a=>!a.ok).map(a=>a.id))}catch(x){fail(x)}},
  async sudel(b){const id=b.dataset.id;if(S.sure!=='del'+id){S.sure='del'+id;return paint()}S.sure=null;try{await db.doc(`t/${S.id}/a/${id}`).set({gone:true})}catch(x){fail(x)}},
  async suout(b){const id=b.dataset.id;if(S.sure!=='out'+id){S.sure='out'+id;return paint()}S.sure=null;b.disabled=true;const r=await sb.rpc('turnier_abmelden',{p_tid:S.id,p_id:id,p_code:mine().find(x=>x.id===id)?.code||''});
    if(r.error){b.disabled=false;return toast(rpcErr(r.error))}setMine(mine().filter(x=>x.id!==id));delete S.own[id];paint();toast('Du bist abgemeldet.')},
  link(){const l=location.origin+location.pathname+'#'+S.id;Promise.resolve().then(()=>navigator.clipboard.writeText(l)).then(()=>toast('Link kopiert.'),()=>toast(l))},
  async savet(){const t=clone(T()),n=teTeams(),nn=$('#en').value.trim();if(new Set(n.map(x=>x.name.toLowerCase())).size<n.length)return toast('Zwei Teams heißen gleich.');if(!nn)return toast('Der Name fehlt.');t.name=nn;if(mc()){if($('#ek'))t.kit=$('#ek').value.trim();t.server=$('#es').value.trim()}t.teams=t.teams.map((x,i)=>({...x,name:n[i].name,players:n[i].players}));const{id,...body}=t;try{await db.doc('t/'+id).set(body);D.close();toast('Gespeichert.')}catch(x){fail(x)}},
  async del(b){if(S.sure!=='del'){S.sure='del';b.textContent='Wirklich löschen? Das geht nicht rückgängig.';return}S.sure=null;b.disabled=true;const id=S.id,L=Object.keys(S.M);try{await db.doc('t/'+id).delete();D.close();toast('Turnier gelöscht.')}catch(x){fail(x)}},
  beam(){beamI=0;$('#beam').hidden=false;beam();tick();$('#beam').requestFullscreen?.().catch(()=>{})},bnext(){beamI++;beam();tick()},bclose
};
const C={
  team(x){ls.set('team-'+S.id,x.value);paint()},
  tsg(x){setDraft('_sieger',x.value)},
  tsel(x){S.id=x.value;history.replaceState(null,'','#'+S.id+'-'+S.view);if(db)sub();paint()},
  sc(x){edit(m=>{touch(m);setCur(m,+x.dataset.i,x.value);recheck(m)})},
  set(x){edit(m=>{m.sets[+x.dataset.j][+x.dataset.i]=Math.max(0,Math.min(999,Math.round(+x.value)||0));recheck(m)})},
  at(x){if(x.value)edit(m=>m.at=x.value.slice(0,16))},court(x){edit(m=>m.court=+x.value)},mo(x){moSet(x.checked?[...S.fm,x.value]:S.fm.filter(y=>y!==x.value));if(x.checked&&!S.fm.includes(x.value)){x.checked=false;toast('Mehr als 12 Modi gehen nicht.')}},mmo(x){edit(m=>m.mode=x.value)}
};
document.addEventListener('click',v=>{if(v.target===D)return D.close();const b=v.target.closest('[data-a]');if(b)A[b.dataset.a](b)});
for(const x of['input','change'])document.addEventListener(x,v=>{if(v.target.closest('#pf'))prDraw(T().third)});
document.addEventListener('input',v=>{if(v.target.id==='td')S.tn=v.target.value});
document.addEventListener('change',v=>{if(v.target.id==='suSolo')return suSolo();const c=v.target.dataset.c;if(c)C[c](v.target);else if(v.target.closest('#f'))preview()});
document.addEventListener('input',v=>{if(v.target.closest('#f'))preview()});
document.addEventListener('focusout',v=>{if(S.sheet&&D.contains(v.target))setTimeout(()=>S.sheet&&sheet())});
document.addEventListener('submit',v=>{v.preventDefault();({pf:prSave,lf:doLogin,su:suSend,tf:tipJoin}[v.target.id]||create)()});
addEventListener('keydown',v=>{if($('#beam').hidden)return;if(v.key==='Escape')bclose();if(v.key==='ArrowRight')A.bnext()});
addEventListener('resize',()=>{if(!$('#beam').hidden)beam()});
addEventListener('hashchange',()=>{pick();sub();paint()});
setInterval(()=>{if(R&&!document.hidden||ls.get('ping')==='1'&&R)paint()},30000);
/* Supabase-Anbindung */
let sb=null;const CFG=window.CONFIG||{},SRC=new Set;
const bad=x=>({code:x?.code==='42501'||x?.code==='PGRST301'||x?.status===401||x?.status===403?'invalid_argument':x?.code&&/^(22|23)/.test(x.code)?'bad_data':'unavailable',message:x?.message});
const chk=r=>{if(r.error)throw bad({...r.error,message:r.error.message,status:r.status});return r.data};
const seg=p=>p.split('/'),TAB={m:'turnier_spiele',a:'turnier_anmeldungen',s:'turnier_stand'};
const snapOf=s=>({docs:[...s.rows.values()].map(r=>({id:r.id,exists:true,data:()=>r.data})),empty:!s.rows.size,metadata:{fromCache:false}});
function take(s,row){const o=s.rows.get(row.id);if(o&&Date.parse(row.updated_at)<Date.parse(o.updated_at))return false;s.rows.set(row.id,row);return true}
const ack=(tid,row,table)=>SRC.forEach(s=>{if(s.tid===tid&&s.table===table&&s.ready&&take(s,row))s.f(snapOf(s))});
function source(tid,f,sub){
  const table=tid?TAB[sub]:'turnier_liste',s={tid,table,f,rows:new Map,ready:false,live:false,busy:false,off:false};SRC.add(s);
  const pull=async full=>{
    if(s.busy||s.off)return;s.busy=true;
    try{
      let q=sb.from(table).select('id,data,updated_at').limit(1000);if(tid)q=q.eq('tid',tid);
      const part=tid&&s.ready&&!full;
      if(part){const last=Math.max(0,...[...s.rows.values()].map(r=>Date.parse(r.updated_at)));q=q.gte('updated_at',new Date(last-5000).toISOString())}
      const rows=chk(await q);if(s.off)return;
      let ch=!s.ready;
      if(!part)for(const k of[...s.rows.keys()])if(!rows.some(r=>r.id===k)){s.rows.delete(k);ch=true}
      for(const r of rows){const o=s.rows.get(r.id);if(o?.updated_at!==r.updated_at&&take(s,r))ch=true}
      s.ready=true;if(S.late){S.late=false;paint()}if(ch)f(snapOf(s));
    }catch(x){console.error(x);S.why=x?.message||'';if(!S.late){S.late=true;paint()}}finally{s.busy=false}
  };
  pull(true);
  // Live-Kanal; solange er nicht steht (oder voll ist), wird regelmäßig nachgeladen
  const ch=sb.channel(`${table}-${tid||'alle'}`).on('postgres_changes',{event:'*',schema:'public',table,...(tid?{filter:'tid=eq.'+tid}:{})},p=>{
    if(!s.ready||s.off)return;
    if(p.eventType==='DELETE'){if(!tid&&p.old?.id&&s.rows.delete(p.old.id))f(snapOf(s));return}
    if(p.new?.data&&take(s,p.new))f(snapOf(s));else pull(true);
  }).subscribe(st=>{s.live=st==='SUBSCRIBED';if(s.live)pull(false)});
  const iv=setInterval(()=>{if(!document.hidden&&(!s.live||!s.ready||sub==='a'))pull(false)},CFG.poll||30000);
  const wake=()=>{if(!document.hidden)pull(false)};
  document.addEventListener('visibilitychange',wake);addEventListener('online',wake);
  return()=>{s.off=true;SRC.delete(s);clearInterval(iv);document.removeEventListener('visibilitychange',wake);removeEventListener('online',wake);sb.removeChannel(ch)};
}
const makeDb=()=>({
  collection:p=>({onSnapshot:f=>source(seg(p)[1]||null,f,seg(p)[2])}),
  doc:p=>{const[,t,k,m]=seg(p),tb=TAB[k];return{
    set:async d=>{const row=chk(await(m?sb.from(tb).upsert({tid:t,id:m,data:d}):sb.from('turnier_liste').upsert({id:t,data:d})).select('id,data,updated_at').single());ack(m?t:null,row,m?tb:'turnier_liste')},
    delete:async()=>{const r=chk(await(m?sb.from(tb).delete().eq('tid',t).eq('id',m):sb.from('turnier_liste').delete().eq('id',t)).select('id'));
      if(!r.length)throw{code:'invalid_argument'};if(!m)SRC.forEach(s=>{if(!s.tid&&s.rows.delete(t))s.f(snapOf(s))})}}},
  // alle Spiele eines Turniers auf einmal
  entries:async t=>chk(await sb.from('turnier_anmeldungen').select('id,data').eq('tid',t).limit(1000)).map(r=>({...r.data,id:r.id})),
  bulk:async(t,list)=>{await put(async()=>chk(await sb.from('turnier_spiele').delete().eq('tid',t).select('id')));for(let i=0;i<list.length;i+=200)await put(async()=>chk(await sb.from('turnier_spiele').upsert(list.slice(i,i+200).map(m=>({tid:t,id:m.id,data:m})))))}
});
async function who(){
  const{data}=await sb.auth.getSession(),ses=data?.session;S.mail=ses?.user?.email||'';
  if(!ses)S.admin=false;else{const r=await sb.rpc('turnier_is_admin');if(!r.error)S.admin=r.data===true}
  sub();  $('#auth').textContent=ses?`Abmelden (${S.mail})`:'Admin-Login';paint();return!!ses;
}
function login(){
  S.sheet=null;openD('Admin-Login',`<form id="lf"><div class="f"><label for="lm">E-Mail</label><input id="lm" type="email" required autocomplete="username"></div><div class="f"><label for="lp">Passwort</label><input id="lp" type="password" required autocomplete="current-password"></div><div class="note" id="lerr" role="alert" hidden></div><button class="pri" id="lgo" style="width:100%">Anmelden</button></form><p class="mut sm" style="margin-top:14px">Nur für die Turnierleitung. Zum Zuschauen brauchst du kein Konto.</p>`);$('#lm').focus();
}
async function doLogin(){
  const b=$('#lgo'),say=t=>{const n=$('#lerr');if(n){n.textContent=t;n.hidden=false}};b.disabled=true;
  try{
    const{error}=await sb.auth.signInWithPassword({email:$('#lm').value.trim(),password:$('#lp').value});
    if(error)say(error.code==='email_not_confirmed'?'Die E-Mail ist noch nicht bestätigt. Leg den Benutzer in Supabase mit „Auto Confirm User“ an.':error.status===400?'E-Mail oder Passwort stimmt nicht.':'Anmelden hat nicht geklappt. Prüf die Verbindung.');
    else{await who();if(S.admin){D.close();toast('Angemeldet.')}else say('Du bist angemeldet, aber noch kein Admin. Führ in Supabase turnier_make_admin mit deiner E-Mail aus.')}
  }catch(x){console.error(x);say('Anmelden hat nicht geklappt. Prüf die Verbindung.')}
  if($('#lgo'))$('#lgo').disabled=false;
}
async function auth(){if(!sb)return;if(!S.mail)return login();await sb.auth.signOut({scope:'local'});await who();if(D.open)D.close();toast('Abgemeldet.')}
async function start(){
  if(!CFG.url||!CFG.key){S.mode='setup';$('#auth').hidden=true;return paint()}
  paint();
  try{sb=supabase.createClient(CFG.url.trim().replace(/\/(rest\/v1\/?)?$/,''),CFG.key.trim(),{auth:{storageKey:'turnierleitung-auth'},global:{fetch:(a,o={})=>{const c=new AbortController,t=setTimeout(()=>c.abort(),15000);o.signal?.addEventListener('abort',()=>c.abort());return fetch(a,{...o,signal:c.signal}).finally(()=>clearTimeout(t))}}})}catch(x){console.error(x);S.mode='setup';return paint()}
  db=makeDb();
  sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'||ev==='SIGNED_IN')setTimeout(who)});who().catch(console.error);
  setTimeout(()=>{if(S.mode==='load'){S.late=true;paint()}},10000);
  db.collection('t').onSnapshot(s=>{S.mode='live';S.ts=s.docs.map(d=>({...clone(d.data()),id:d.id}));pick();sub();paint()});
}
$('#ver')&&($('#ver').textContent='Version 13');
start();
}
