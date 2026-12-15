import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, setDoc, deleteDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";
import { DAYS, PERIODS, PERIOD_NAME, INFO, OPT, SPRINTS, SPRINT_RULE, GYM, TESTS, TEST_NAMES, DATA, TEMPLATE_KEYS, mdLabel, sessionFor, weekLayout, planYear, GYM_STRUCTURE, PLIO_TYPES, PLIO_LEVELS, PLIO_RULES, est1RM, GYM_ZONES, RES_MIX, RES_RULES, RES_WEEK, SUBS, SUBS_NOTE, RES_TOGETHER, RES_CONT, RC_PRESETS, rcDist, rcTime, SSG, SSG_VARS, SSG_NOTE, SPEED_DOSE, SPEED_MEANS, SPEED_NOTE, SPEED_TECH, SPEED_MULTI, SPEED_BALL, SPEED_PRINCIPLES, WARMUP, WARMUP_RULES, COOL_STRETCH, SHORT_PRE, PREV } from "./guide.js?v=4";
import { LIB, LIB_PATTERNS, LEVELS } from "./library.js?v=2";

const COLS=['players','sessions','tests','injuries','routines','matches','mesos','micros','gymlogs','checkins','exercises','protocols','sanctions','events'];
const NEW_COLS=['mesos','micros','gymlogs','checkins','exercises','protocols','sanctions','events']; // necesitan las reglas nuevas de Firestore
const S={};COLS.forEach(c=>S[c]=[]);S.exPlayers=[];
const R={};COLS.forEach(c=>R[c]=[]);
const SQUAD_COLS=['sessions','matches','mesos','micros','sanctions','events'];
let club={name:''}, access=null, members={}, me=null, tab='resumen', testFilter='', injFilter='activas', attRange='30', attFrom='', attTo='', attView='tabla', gymFilter='', unsubs=[], rulesOld=false;
const pubMatch=location.hash.match(/^#r-([A-Za-z0-9]{12,40})(?:\.([A-Za-z0-9]{12,40}))?$/);
const plMatch=location.hash.match(/^#j-([A-Za-z0-9]{12,40})$/);
const publicMode=!!(pubMatch||plMatch);
let wellDate='', wellView='dia', wellSpan=14, guideTab=(()=>{try{return localStorage.getItem('ct_gtab')||'year'}catch(_){return 'year'}})();
const $=s=>document.querySelector(s);

/* ---------- Firebase ---------- */
if(!firebaseConfig.apiKey||firebaseConfig.apiKey.startsWith('PEGAR')){
  gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club"><h1>Falta configurar</h1><p>Esta copia de la app todavía no está conectada a su base de datos. Completá <code>config.js</code> con los datos del proyecto de Firebase.</p>`);
  throw new Error('Sin configuración de Firebase');
}
const fb=initializeApp(firebaseConfig);
const auth=getAuth(fb);
let db;
try{db=initializeFirestore(fb,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})})}
catch(e){db=initializeFirestore(fb,{})}

/* ---------- utilidades ---------- */
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const parse=s=>{if(!s)return null;const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const daysBetween=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
const DOW=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
const fd=s=>{const d=parse(s);return d?String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0'):'—'};
const fdy=s=>{const d=parse(s);return d?fd(s)+'/'+String(d.getFullYear()).slice(2):'—'};
const dateCell=s=>{const d=parse(s);return `<div class="date">${d?DOW[d.getDay()]:''}<b>${fd(s)}</b></div>`};
const age=s=>{const d=parse(s);if(!d)return null;const n=new Date();let a=n.getFullYear()-d.getFullYear();if(n<new Date(n.getFullYear(),d.getMonth(),d.getDate()))a--;return a};
const ago=iso=>{if(!iso)return'';const m=Math.round((Date.now()-new Date(iso))/6e4);if(m<1)return'recién';if(m<60)return`hace ${m} min`;const h=Math.round(m/60);if(h<24)return`hace ${h} h`;const d=Math.round(h/24);return d<30?`hace ${d} d`:new Date(iso).toLocaleDateString('es-AR')};
const pl=id=>R.players.find(p=>p.id===id);
/* planteles o categorías */
const squads=()=>{const l=(club.squads||[]).filter(x=>x&&x.id&&x.name);return l.length?l:[{id:'main',name:club.name||'Primera'}]};
let curSquad=(()=>{try{return localStorage.getItem('ct_squad')||''}catch(_){return ''}})();
const sq=()=>{const l=squads();return l.some(x=>x.id===curSquad)?curSquad:l[0].id};
const sqName=id=>{const x=squads().find(v=>v.id===(id||sq()));return x?x.name:''};
const inSq=d=>squads().length<2||(d.squad||squads()[0].id)===sq();
const LOADED=new Set();
function derive(){
 const all=R.players.filter(inSq);S.players=all.filter(p=>!p.baja);S.exPlayers=all.filter(p=>p.baja);
 const ids=new Set(all.map(p=>p.id));
 COLS.forEach(c=>{if(c==='players')return;S[c]=SQUAD_COLS.includes(c)?R[c].filter(inSq):['tests','injuries','gymlogs','checkins','protocols'].includes(c)&&squads().length>1?R[c].filter(d=>!d.player||ids.has(d.player)):R[c]});
}
const plName=id=>{const p=pl(id);return p?p.name:'Jugador eliminado'};
const pname=id=>{if(!id)return'Alguien';if(me&&id===me.uid)return'Vos';const m=members[id];return (m&&m.name)||'Alguien del cuerpo técnico'};
const COLORS=['#1E6A44','#2563A8','#8A4FB0','#B5482A','#7A6A12','#0F7B7B','#A33B6B','#4B5BA6'];
const avatar=id=>{const m=members[id]||{};const n=(m.name||m.email||'?').trim();const ini=n.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();let h=0;for(const c of String(id||n))h=(h*31+c.charCodeAt(0))>>>0;return `<span class="av" style="background:${COLORS[h%COLORS.length]}" aria-hidden="true">${esc(ini)}</span>`};
const isNum=v=>v!==''&&v!=null&&!isNaN(v);
const load=s=>{if(s.cancel)return null;const d=sessDuration(s);return (isNum(s.rpe)&&d)?Math.round(s.rpe*d):null};
const byDateDesc=(a,b)=>(b.date||'').localeCompare(a.date||'')||(b.at||'').localeCompare(a.at||'');
const activeInj=()=>S.injuries.filter(i=>i.status!=='Alta');
const ST_CL={Suspendido:'warn','Con permiso':'acc',Enfermo:'amber'};
const availability=id=>{const inj=activeInj().filter(i=>i.player===id);if(inj.length)return inj.some(i=>i.status==='Activa')?['Lesionado','warn']:['Readaptación','amber'];
 const p=pl(id);if(p&&p.status&&(!p.statusUntil||p.statusUntil>=today()))return [p.status,ST_CL[p.status]||'amber'];return['Disponible','ok']};
const sortedPlayers=()=>[...S.players].sort((a,b)=>(+a.number||999)-(+b.number||999)||(a.name||'').localeCompare(b.name||''));
const isAdmin=()=>!!(access&&me&&access.owner===me.email.toLowerCase());
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const longDate=s=>{const d=parse(s);return d?d.toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'—'};
const lines=v=>String(v||'').split('\n').map(x=>x.trim()).filter(Boolean);
const memberName=id=>(members[id]&&members[id].name)||(me&&id===me.uid?(me.displayName||''):'');
const randId=n=>{const a='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';const r=crypto.getRandomValues(new Uint8Array(n));return [...r].map(x=>a[x%a.length]).join('')};

/* asistencia */
const ATT=[['P','Presente','ok'],['D','Diferenciado','ok'],['T','Llegó tarde','amber'],['JE','Justificada · enfermedad','acc'],['JT','Justificada · trabajo','acc'],['JS','Justificada · estudio','acc'],['JP','Justificada · permiso del CT','acc'],['JV','Justificada · viaje','acc'],['JN','Justificada · selección','acc'],['JO','Justificada · otra','acc'],['I','Injustificada','warn'],['L','Lesionado','']];
const isPres=v=>v==='P'||v==='T'||v==='D';
const isAbs=v=>!!v&&!isPres(v)&&v!=='L';
const ATT_LABEL=Object.fromEntries(ATT.map(a=>[a[0],a[1]]));
const attMap=s=>{if(s.att&&typeof s.att==='object')return s.att;if(Array.isArray(s.attendance)){const m={};s.attendance.forEach(id=>m[id]='P');return m}return null};
const hasAtt=s=>{const m=attMap(s);return !!(m&&Object.keys(m).length)};
function attStats(pid,sessions){
 const c={P:0,D:0,T:0,JE:0,JT:0,JS:0,JP:0,JV:0,JN:0,JO:0,I:0,L:0,n:0,J:0,late:0};
 sessions.forEach(s=>{if(s.cancel)return;const m=attMap(s);if(!m||!m[pid])return;c[m[pid]]=(c[m[pid]]||0)+1;c.n++;if(m[pid][0]==='J')c.J++;if(m[pid]==='T'&&s.late&&isNum(s.late[pid]))c.late+= +s.late[pid]});
 const base=c.n-c.L;c.pct=base>0?Math.round((c.P+c.D+c.T)/base*100):null;return c;
}
function sessGroupPct(s){if(s.cancel)return null;const m=attMap(s);if(!m)return null;const v=Object.values(m);const base=v.filter(x=>x!=='L').length;if(!base)return null;return v.filter(x=>isPres(x)).length/base}
const inLastDays=(d,n)=>{const t=today();return d&&daysBetween(d,t)>=0&&daysBetween(d,t)<n};

/* planificación */
const sortStart=a=>[...a].sort((x,y)=>(x.start||'').localeCompare(y.start||''));
const inRange=(d,x)=>!!(d&&x.start&&x.end&&d>=x.start&&d<=x.end);
const microOf=d=>sortStart(S.micros).find(m=>inRange(d,m));
const mesoOf=d=>sortStart(S.mesos).find(m=>inRange(d,m));
const microNum=m=>m?sortStart(S.micros).findIndex(x=>x.id===m.id)+1:0;
const mesoNum=m=>m?sortStart(S.mesos).findIndex(x=>x.id===m.id)+1:0;
const sessOrder=()=>[...S.sessions].sort((a,b)=>((a.date||'')+(a.time||'')).localeCompare((b.date||'')+(b.time||''))||(a.at||'').localeCompare(b.at||''));
const sessNums=()=>{const m={};sessOrder().filter(s=>!s.cancel).forEach((s,i)=>m[s.id]=i+1);return m};
const sNo=(NUM,s)=>s.cancel?'Suspendida':'N° '+NUM[s.id];
const sessTasks=s=>(Array.isArray(s.tasks)?s.tasks:[]).filter(t=>t&&t.name);
const sessDuration=s=>{if(isNum(s.duration))return +s.duration;const t=sessTasks(s).reduce((a,x)=>a+(isNum(x.time)?+x.time:0),0);return t||null};
const isGym=r=>r.kind==='Gimnasio';
const rEx=r=>{const L=(r.exercises||[]).filter(x=>x&&x.name);return L.length?L:String(r.content||'').split('\n').map(x=>x.trim()).filter(Boolean).map(name=>({name}))};
const rPhases=r=>(r.phases||[]).filter(p=>p&&p.name);

/* bienestar y RPE que carga cada jugador desde su link */
const WELL=[['sleep','Sueño','Dormí muy mal','Dormí muy bien'],['fatigue','Cansancio','Muy cansado','Muy fresco'],['soreness','Dolor muscular','Mucho dolor','Sin dolor'],['stress','Estrés','Muy estresado','Muy tranquilo']];
const wellTotal=c=>WELL.reduce((a,w)=>a+(isNum(c[w[0]])?+c[w[0]]:0),0);
const wellOf=(pid,date)=>S.checkins.filter(c=>c.kind==='well'&&c.player===pid&&c.date===date).sort((a,b)=>(b.at||'').localeCompare(a.at||''))[0];
const rpesOf=date=>S.checkins.filter(c=>c.kind==='rpe'&&c.date===date);
const gymAll=()=>[...S.gymlogs,...S.checkins.filter(c=>c.kind==='rpe'&&c.activity==='Gimnasio').map(c=>({...c,duration:c.minutes,done:c.note,self:true})),...S.checkins.filter(c=>c.kind==='gym').map(c=>{const r=S.routines.find(x=>x.shareId&&x.shareId===c.routine);return {...c,routine:r?r.id:'',rname:c.activity,duration:c.minutes,done:[(c.ex||[]).filter(e=>e&&e.n).map(e=>`${e.n}: ${[e.s&&e.r?e.s+'×'+e.r:'',e.kg?e.kg+' kg':''].filter(Boolean).join(' ')}`).join(' · '),c.note].filter(Boolean).join('\n'),self:true}})];
const playerUrl=t=>location.origin+location.pathname+'#j-'+t;

function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>t.hidden=true,2800)}
function errMsg(e){const c=e&&e.code;
 if(c==='permission-denied')return'No tenés permiso para hacer ese cambio.';
 if(c==='resource-exhausted')return'Se alcanzó el límite de uso de la base de datos por hoy.';
 return'No se pudo guardar. Revisá la conexión y probá de nuevo.'}
function authMsg(e){const c=(e&&e.code)||'';
 if(['auth/invalid-credential','auth/wrong-password','auth/user-not-found','auth/invalid-login-credentials'].includes(c))return'Mail o contraseña incorrectos.';
 if(c==='auth/email-already-in-use')return'Ese mail ya tiene una cuenta. Ingresá con tu contraseña o recuperala.';
 if(c==='auth/weak-password')return'La contraseña tiene que tener al menos 6 caracteres.';
 if(c==='auth/invalid-email')return'Ese mail no es válido.';
 if(c==='auth/too-many-requests')return'Demasiados intentos. Esperá unos minutos y probá de nuevo.';
 if(c==='auth/network-request-failed')return'Sin conexión. Revisá el wifi o los datos.';
 return'Algo falló. Probá de nuevo.'}

/* ---------- pantallas de ingreso ---------- */
function gateScreen(html){$('#app').hidden=true;$('#gate').hidden=false;$('#gateCard').innerHTML=html}
function showLogin(mode='login',msg=''){
 const reg=mode==='register', reset=mode==='reset';
 gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club">
 <div><div class="eyebrow">Cuaderno del cuerpo técnico</div><h1>${reg?'Crear cuenta':reset?'Recuperar contraseña':'Ingresar'}</h1></div>
 <p>${reg?'Usá el mail que le pasaste al administrador del equipo.':reset?'Te mandamos un mail con un link para elegir una contraseña nueva.':'Ingresá con el mail y la contraseña de tu cuenta.'}</p>
 <form id="authFrm" data-mode="${mode}" novalidate>
  ${reg?`<div class="fld"><label for="a_name">Nombre y apellido</label><input id="a_name" autocomplete="name" required></div>`:''}
  <div class="fld"><label for="a_mail">Mail</label><input id="a_mail" type="email" autocomplete="email" inputmode="email" autocapitalize="off" required></div>
  ${reset?'':`<div class="fld"><label for="a_pass">Contraseña</label><input id="a_pass" type="password" autocomplete="${reg?'new-password':'current-password'}" minlength="6" required>${reg?'<span class="hint">Mínimo 6 caracteres.</span>':''}</div>`}
  <p class="err" id="authErr" ${msg?'':'hidden'}>${esc(msg)}</p>
  <button class="btn primary block" type="submit">${reg?'Crear cuenta':reset?'Mandar mail':'Ingresar'}</button>
 </form>
 <div class="links">${mode==='login'?`<button class="linkbtn" type="button" data-act="mode" data-mode="register">Crear cuenta</button><button class="linkbtn" type="button" data-act="mode" data-mode="reset">Olvidé mi contraseña</button>`:`<button class="linkbtn" type="button" data-act="mode" data-mode="login">Volver a ingresar</button>`}</div>`);
}
function showVerify(){
 gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club"><h1>Confirmá tu mail</h1>
 <p>Te mandamos un mail a <b>${esc(me.email)}</b>. Abrí el link que llega (revisá también Spam) y después tocá el botón de abajo.</p>
 <button class="btn primary block" type="button" data-act="verified">Ya lo confirmé</button>
 <div class="links"><button class="linkbtn" type="button" data-act="resend">Reenviar mail</button><button class="linkbtn" type="button" data-act="logout">Salir</button></div>`);
}
function showDenied(){
 gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club"><h1>Sin acceso todavía</h1>
 <p>Tu cuenta <b>${esc(me.email)}</b> está creada, pero el administrador del equipo todavía no la habilitó. Pedile que agregue este mail en la sección Accesos.</p>
 <button class="btn primary block" type="button" data-act="retry">Volver a intentar</button>
 <div class="links"><button class="linkbtn" type="button" data-act="logout">Salir</button></div>`);
}

async function onAuthForm(e){
 e.preventDefault();const f=e.target, mode=f.dataset.mode, err=$('#authErr');
 const mail=$('#a_mail').value.trim(), pass=$('#a_pass')?$('#a_pass').value:'', name=$('#a_name')?$('#a_name').value.trim():'';
 const fail=m=>{err.textContent=m;err.hidden=false};
 if(!mail)return fail('Escribí tu mail.');
 if(mode==='register'&&!name)return fail('Escribí tu nombre.');
 const btn=f.querySelector('button[type=submit]');btn.disabled=true;
 try{
  if(mode==='login')await signInWithEmailAndPassword(auth,mail,pass);
  else if(mode==='register'){const c=await createUserWithEmailAndPassword(auth,mail,pass);await updateProfile(c.user,{displayName:name});await sendEmailVerification(c.user);showVerify()}
  else{await sendPasswordResetEmail(auth,mail);showLogin('login','');toast('Listo. Revisá tu mail para elegir una contraseña nueva.')}
 }catch(ex){btn.disabled=false;fail(authMsg(ex))}
}

/* ---------- sesión y datos ---------- */
function stopData(){unsubs.forEach(u=>{try{u()}catch(_){}});unsubs=[];access=null;members={};COLS.forEach(c=>{S[c]=[];R[c]=[]});S.exPlayers=[];club={name:''}}
onAuthStateChanged(auth,user=>{
 if(publicMode)return;
 stopData();me=user;
 if(!user)return showLogin();
 if(!user.emailVerified)return showVerify();
 startAccess();
});
function startAccess(){
 gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club"><h1>Cargando…</h1><p>Conectando con la base de datos del equipo.</p>`);
 const ref=doc(db,'config','access');
 let first=true;
 const u=onSnapshot(ref,snap=>{
  if(!snap.exists()){
   if(snap.metadata.fromCache)return;
   // Solo el administrador puede leer este documento cuando todavía no existe: lo crea.
   setDoc(ref,{owner:me.email.toLowerCase(),emails:[me.email.toLowerCase()]}).catch(()=>showDenied());
   return;
  }
  access=snap.data();
  if(first){first=false;startData()}
  render();
 },err=>{if(err.code==='permission-denied')showDenied();else gateScreen(`<h1>Sin conexión</h1><p>No se pudo conectar con la base de datos. Revisá la conexión.</p><button class="btn primary block" type="button" data-act="retry">Volver a intentar</button>`)});
 unsubs.push(u);
}
function startData(){
 $('#gate').hidden=true;$('#app').hidden=false;
 const nm=me.displayName||me.email.split('@')[0];
 setDoc(doc(db,'members',me.uid),{name:nm,email:me.email.toLowerCase(),seen:new Date().toISOString()}).catch(()=>{});
 rulesOld=false;
 COLS.forEach(col=>unsubs.push(onSnapshot(collection(db,col),s=>{R[col]=s.docs.map(d=>({...d.data(),id:d.id}));LOADED.add(col);derive();render();autoPlinks()},err=>{if(err&&err.code==='permission-denied'&&NEW_COLS.includes(col)){rulesOld=true;render()}})));
 unsubs.push(onSnapshot(collection(db,'members'),s=>{members={};s.docs.forEach(d=>members[d.id]=d.data());render()},()=>{}));
 unsubs.push(onSnapshot(doc(db,'config','club'),s=>{club=s.exists()?s.data():{name:''};derive();render()},()=>{}));
}
window.addEventListener('online',()=>render());window.addEventListener('offline',()=>render());

/* ---------- formularios: esquema ---------- */
const LOADS=['Baja','Media','Alta','Muy alta'];
const POS=['Arquero','Defensor central','Lateral derecho','Lateral izquierdo','Volante central','Volante interno','Enganche','Extremo','Delantero centro'];
const SCHEMA={
 players:{one:'jugador',fields:[
  {k:'name',l:'Nombre y apellido',t:'text',req:1,full:1},
  {k:'squad',l:'Plantel o categoría',t:'squad'},
  {k:'number',l:'Dorsal',t:'number',min:1,max:99},
  {k:'position',l:'Posición',t:'select',opts:POS},
  {k:'position2',l:'Posición secundaria',t:'select',opts:POS},
  {k:'birth',l:'Fecha de nacimiento',t:'date'},
  {k:'dni',l:'DNI',t:'text',ph:'Sin puntos'},
  {k:'foot',l:'Pie hábil',t:'select',opts:['Derecho','Izquierdo','Ambos']},
  {k:'height',l:'Altura (cm)',t:'number',min:120,max:230},
  {k:'weight',l:'Peso (kg)',t:'number',step:'0.1',min:30,max:150},
  {k:'photo',l:'Foto',t:'image',full:1},
  {t:'sec',l:'Estado'},
  {k:'status',l:'Estado (además de las lesiones)',t:'select',opts:['Suspendido','Con permiso','Enfermo'],blank:'Normal'},
  {k:'statusUntil',l:'Hasta',t:'date',hint:'Vacío: hasta que lo cambies.'},
  {t:'sec',l:'Contacto y salud'},
  {k:'phone',l:'Celular del jugador',t:'tel'},
  {k:'contact',l:'Contacto de emergencia',t:'text',ph:'Nombre y parentesco'},
  {k:'contactPhone',l:'Teléfono de emergencia',t:'tel'},
  {k:'health',l:'Obra social o prepaga',t:'text'},
  {k:'healthNum',l:'Número de afiliado',t:'text'},
  {k:'apto',l:'Vencimiento del apto médico',t:'date',hint:'Avisa en Pendientes 15 días antes.'},
  {t:'sec',l:'Gimnasio'},
  {k:'gym',l:'¿Hace gimnasio?',t:'select',opts:['Sí','No']},
  {k:'gymDays',l:'Días de gimnasio por semana',t:'number',min:0,max:7},
  {k:'gymPlace',l:'Dónde hace gimnasio',t:'text',full:1,ph:'Gimnasio del club, gimnasio externo, en casa…'},
  {k:'notes',l:'Observaciones',t:'textarea',full:1}]},
 sessions:{one:'sesión',fields:[
  {k:'date',l:'Fecha',t:'date',req:1,def:'today'},
  {k:'time',l:'Hora',t:'time'},
  {k:'type',l:'Tipo',t:'select',opts:['Campo','Táctico','Técnico','Físico','Gimnasio','Regenerativo','Readaptación','Pre-partido','Amistoso'],req:1},
  {k:'group',l:'Para quién',t:'sgroup',full:1},
  {k:'duration',l:'Duración total (min)',t:'number',min:5,max:300,hint:'Si lo dejás vacío, se suma el tiempo de las tareas.'},
  {k:'meters',l:'Metros totales (aprox.)',t:'number',min:0,max:30000,hint:'Opcional: volumen de carrera de la sesión.'},
  {k:'metMeters',l:'Metros metabólicos',t:'number',min:0,max:30000,hint:'Opcional: lo que fue trabajo de resistencia o intermitente.'},
  {k:'space',l:'Espacio',t:'text',full:1,ph:'Ej: cancha 1 completa, media cancha, gimnasio',list:()=>spaceNames()},
  {k:'focus',l:'Objetivo general',t:'text',full:1,ph:'Ej: salida desde el fondo ante presión alta'},
  {k:'objectives',l:'Objetivos específicos',t:'textarea',full:1,hint:'Uno por línea.',ph:'Mejorar la circulación por fuera\nAtaque al espacio del 9'},
  {k:'materials',l:'Materiales',t:'textarea',full:1,hint:'Uno por línea.',ph:'20 conos\n12 pelotas\n2 juegos de pecheras'},
  {k:'tasks',l:'Tareas',t:'rows',full:1},
  {k:'routine',l:'Rutina de campo vinculada',t:'routine'},
  {k:'notes',l:'Observaciones',t:'textarea',full:1}]},
 tests:{one:'medición',fields:[
  {k:'date',l:'Fecha',t:'date',req:1,def:'today'},
  {k:'player',l:'Jugador',t:'player',req:1},
  {k:'test',l:'Prueba',t:'text',req:1,list:TEST_NAMES,ph:'Elegí o escribí una'},
  {k:'value',l:'Marca',t:'number',step:'any',req:1},
  {k:'unit',l:'Unidad',t:'select',opts:['s','m','cm','kg','%','km/h','rep','mm','N','mmHg','grados','nivel']},
  {k:'notes',l:'Notas',t:'text',full:1}]},
 injuries:{one:'lesión',fields:[
  {k:'player',l:'Jugador',t:'player',req:1,full:1},
  {k:'date',l:'Fecha de la lesión',t:'date',req:1,def:'today'},
  {k:'context',l:'Ocurrió en',t:'select',opts:['Entrenamiento','Partido','Fuera del club']},
  {k:'zone',l:'Zona',t:'text',req:1,list:['Isquiotibiales','Cuádriceps','Aductores','Gemelo','Tobillo','Rodilla','Cadera','Espalda','Hombro','Pie','Cabeza'],ph:'Ej: Isquiotibiales'},
  {k:'side',l:'Lado',t:'select',opts:['Derecho','Izquierdo','No aplica']},
  {k:'kind',l:'Tipo',t:'select',opts:['Muscular','Ligamentaria','Tendinosa','Ósea','Contusión','Otra']},
  {k:'severity',l:'Gravedad',t:'select',opts:['Leve (1–7 días)','Moderada (8–28 días)','Grave (más de 28 días)']},
  {k:'status',l:'Estado',t:'select',opts:['Activa','En readaptación','Alta'],req:1},
  {k:'eta',l:'Vuelta estimada',t:'date'},
  {k:'returned',l:'Fecha de alta',t:'date'},
  {k:'rehab',l:'Rutina de readaptación',t:'routine'},
  {k:'phase',l:'Fase actual',t:'select',opts:['','Fase 1','Fase 2','Fase 3','Fase 4','Fase 5'],blank:'Sin fase'},
  {k:'notes',l:'Diagnóstico y tratamiento',t:'textarea',full:1}]},
 routines:{one:'rutina',fields:[
  {k:'name',l:'Nombre',t:'text',req:1,full:1,ph:'Ej: Prevención isquios – martes'},
  {k:'category',l:'Categoría',t:'select',opts:['Activación','Fuerza','Prevención','Velocidad','Resistencia','Movilidad','Técnico-táctico','Readaptación','Plan de vacaciones']},
  {k:'duration',l:'Duración (min)',t:'number',min:1,max:240},
  {k:'freq',l:'Veces por semana',t:'number',min:1,max:7,hint:'Para avisarte si pasa mucho tiempo sin hacerla.'},
  {k:'target',l:'Para',t:'text',full:1,ph:'Todo el plantel, arqueros, lesionados…'},
  {k:'indications',l:'Indicaciones generales',t:'textarea',full:1,ph:'Cuándo se hace, cómo progresar'},
  {k:'exercises',l:'Ejercicios',t:'rows',full:1},
  {t:'sec',l:'Fases (para readaptación, opcional)'},
  {k:'phases',l:'Fases',t:'rows',full:1,hint:'Poné el nombre de la fase (Fase 1, Fase 2…) también en el “Bloque” de cada ejercicio.'},
  {t:'sec',l:'Jugadores'},
  {k:'assigned',l:'La reciben en su link',t:'players',full:1}]},
 gymroutines:{col:'routines',one:'rutina de gimnasio',fixed:{kind:'Gimnasio'},fields:[
  {k:'name',l:'Nombre',t:'text',req:1,full:1,ph:'Ej: Fuerza tren inferior – semana 1'},
  {k:'category',l:'Objetivo',t:'select',opts:['Fuerza','Hipertrofia','Potencia','Prevención','Core','Movilidad','Readaptación','Resistencia']},
  {k:'duration',l:'Duración (min)',t:'number',min:1,max:240},
  {k:'target',l:'Para',t:'text',full:1,ph:'Todo el plantel, defensores, jugadores en readaptación…'},
  {k:'indications',l:'Indicaciones generales',t:'textarea',full:1,ph:'Entrada en calor, técnica, cómo progresar la carga'},
  {k:'exercises',l:'Ejercicios',t:'rows',full:1},
  {t:'sec',l:'Progresión por semanas (opcional)'},
  {k:'start',l:'Empieza el',t:'date',hint:'Con esta fecha el jugador ve qué semana le toca.'},
  {k:'weeks',l:'Semanas',t:'rows',full:1,hint:'Se aplica a los ejercicios marcados “Sigue la progresión”. Si la carga va en %, el jugador ve los kilos según su máximo.'},
  {k:'assigned',l:'Asignada a',t:'players',full:1}]},
 mesos:{one:'mesociclo',fields:[
  {k:'name',l:'Nombre',t:'text',req:1,full:1,ph:'Ej: Pretemporada 2027'},
  {k:'phase',l:'Etapa',t:'select',opts:['Pretemporada','Precompetitivo','Competitivo','Transición']},
  {k:'start',l:'Inicio',t:'date',req:1},
  {k:'end',l:'Fin',t:'date',req:1},
  {k:'objective',l:'Objetivos del mesociclo',t:'textarea',full:1},
  {k:'notes',l:'Notas',t:'textarea',full:1}]},
 micros:{one:'microciclo',fields:[
  {k:'start',l:'Inicio',t:'date',req:1,hint:'En competencia: el día después del partido.'},
  {k:'end',l:'Fin',t:'date',req:1,hint:'En competencia: el día del próximo partido.'},
  {k:'type',l:'Tipo',t:'select',opts:['Ordinario','Carga','Impacto','Recuperación','Competitivo','Ajuste']},
  {k:'plannedLoad',l:'Carga planificada',t:'select',opts:LOADS},
  {k:'focus',l:'Objetivo general',t:'text',full:1},
  {t:'sec',l:'Objetivos por área'},
  {k:'objFis',l:'Físico',t:'textarea'},
  {k:'objTec',l:'Técnico',t:'textarea'},
  {k:'objTac',l:'Táctico',t:'textarea'},
  {k:'objABP',l:'Pelota parada',t:'textarea'},
  {k:'notes',l:'Notas',t:'textarea',full:1}]},
 gymlogs:{one:'registro de gimnasio',fields:[
  {k:'date',l:'Fecha',t:'date',req:1,def:'today'},
  {k:'player',l:'Jugador',t:'player',req:1},
  {k:'routine',l:'Rutina de gimnasio',t:'routine',kind:'Gimnasio'},
  {k:'place',l:'Dónde',t:'select',opts:['Gimnasio del club','Gimnasio externo','En casa']},
  {k:'duration',l:'Duración (min)',t:'number',min:1,max:300},
  {k:'rpe',l:'RPE (1–10)',t:'number',min:1,max:10,step:'0.5'},
  {k:'done',l:'Qué hizo',t:'textarea',full:1,ph:'Ejercicios, cargas, sensaciones'}]},
 matches:{one:'partido',fields:[
  {k:'date',l:'Fecha',t:'date',req:1,def:'today'},
  {k:'time',l:'Hora',t:'time'},
  {k:'rival',l:'Rival',t:'text',req:1,full:1},
  {k:'venue',l:'Condición',t:'select',opts:['Local','Visitante','Neutral']},
  {k:'competition',l:'Competencia',t:'text',ph:'Liga, copa, amistoso'},
  {k:'gf',l:'Goles a favor',t:'number',min:0,max:30},
  {k:'ga',l:'Goles en contra',t:'number',min:0,max:30},
  {k:'squad',l:'Convocados',t:'players',full:1},
  {t:'sec',l:'Convocatoria'},
  {k:'meet',l:'Hora de citación',t:'time',hint:'Si la dejás vacía, se propone 1 h 30 antes.'},
  {k:'place',l:'Lugar',t:'text',ph:'Cancha, dirección o punto de encuentro'},
  {k:'bring',l:'Qué llevar',t:'text',full:1,ph:'Ropa de juego, canilleras y documento'},
  {t:'sec',l:'Después del partido'},
  {k:'rpe',l:'RPE promedio del partido',t:'number',min:1,max:10,step:'0.5',hint:'Para la carga de los que no cargaron su RPE. La planilla de cada jugador se carga con el botón Planilla.'},
  {k:'notes',l:'Notas del partido',t:'textarea',full:1,ph:'Observaciones del cuerpo técnico'},
  {k:'video',l:'Video del partido (link de YouTube)',t:'url',full:1,ph:'https://youtu.be/…',hint:'Después, en la ficha del partido, marcás las jugadas con el minuto del video.'}]}
};
const TABS=[['resumen','Resumen'],['players','Plantel'],['plan','Planificación'],['guide','Guía'],['sessions','Sesiones'],['att','Asistencia'],['well','Bienestar'],['gym','Gimnasio'],['lib','Ejercicios'],['routines','Rutinas'],['tests','Tests'],['injuries','Lesiones'],['matches','Partidos'],['cal','Calendario']];
const NAV_G=[['Inicio',['resumen']],['Plantel',['players','att']],['Entrenamiento',['plan','sessions','lib','routines','gym','guide']],['Rendimiento',['well','tests','injuries']],['Competencia',['matches']],['Gestión',['cal','config']]];
const NAV_I={resumen:'<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',players:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.4.2 4 1.7 4.5 4.3"/>',att:'<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 2.5v3M16 2.5v3M8 13l2.5 2.5L16 10"/>',plan:'<path d="M4 19V9M10 19V5M16 19v-7M21 19H3"/>',sessions:'<path d="M5 4h14v16H5z"/><path d="M9 8h6M9 12h6M9 16h4"/>',lib:'<path d="M4 5c3-1 5-1 8 1v14c-3-2-5-2-8-1zM20 5c-3-1-5-1-8 1v14c3-2 5-2 8-1z"/>',routines:'<path d="M4 6h11M4 12h16M4 18h9"/><circle cx="18" cy="6" r="2"/>',gym:'<path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12"/>',guide:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',well:'<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',tests:'<path d="M12 13l4-4"/><path d="M4.5 17a8.5 8.5 0 1 1 15 0"/>',injuries:'<rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="M10.5 10.5l3 3"/>',matches:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5l4 2.9-1.5 4.7h-5L8 10.4z"/>',cal:'<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',config:'<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>'};
const navIco=k=>`<svg class="ti" viewBox="0 0 24 24" aria-hidden="true">${NAV_I[k]||''}</svg>`;
const PARTS=['Entrada en calor','Parte principal','Vuelta a la calma'];
const CONCEPTS=['Ataque','Defensa','Transición ofensiva','Transición defensiva','Posesión','Pelota parada','Juego (reducidos y partido)','Técnica','Resistencia','Fuerza y potencia','Velocidad','Prevención','Activación y movilidad','Recuperación'];
const ROWDEF={
 tasks:{add:'+ Agregar tarea',label:'Tarea',cols:[
  {c:'part',l:'Parte',t:'select',opts:PARTS},
  {c:'time',l:'Tiempo (min)',t:'number'},
  {c:'name',l:'Nombre de la tarea',t:'text',w:'full',ph:'Ej: Rondo 4v2'},
  {c:'space',l:'Espacio',t:'text',ph:'Ej: Cancha 3 o 30×20 m'},
  {c:'org',l:'Organización',t:'text',ph:'Ej: 3 grupos de 6'},
  {c:'np',l:'Jugadores de campo',t:'number',ph:'Para los m² por jugador'},
  {c:'spec',l:'Parecido al partido (1 a 10)',t:'select',opts:['','1','2','3','4','5','6','7','8','9','10'],blank:'Estimar solo'},
  {c:'concept',l:'Concepto que trabaja',t:'select',opts:['',...CONCEPTS],blank:'Estimar por el nombre'},
  {c:'mat',l:'Materiales',t:'text',w:'full',ph:'Ej: 12 conos, 6 pecheras'},
  {c:'desc',l:'Desarrollo y consignas',t:'textarea',w:'full'},
  {c:'video',l:'Video (link de YouTube)',t:'url',w:'full',ph:'https://youtu.be/…'},
  {c:'board',l:'Pizarra',t:'board',w:'full'},
  {c:'img',l:'Imagen o gráfico',t:'image',w:'full'}]},
 exercises:{add:'+ Agregar ejercicio',label:'Ejercicio',cols:[
  {c:'block',l:'Bloque de la sesión',t:'select',w:'full',opts:['',...GYM_STRUCTURE.map(v=>v[0]),'Anti-extensión','Anti-rotación','Anti-flexión lateral','Glúteos y estabilidad de cadera','Isla 1','Isla 2']},
  {c:'name',l:'Ejercicio',t:'text',w:'full',ph:'Ej: Sentadilla búlgara'},
  {c:'sets',l:'Series',t:'text',w:'q',ph:'4'},
  {c:'reps',l:'Reps o tiempo',t:'text',w:'q',ph:'8 c/pierna'},
  {c:'load',l:'Carga',t:'text',w:'q',ph:'20 kg / 70%'},
  {c:'prog',l:'Sigue la progresión semanal',t:'select',w:'h',opts:['','Sí']},
  {c:'rest',l:'Pausa',t:'text',w:'q',ph:'90 s'},
  {c:'notes',l:'Indicaciones',t:'text',w:'full',ph:'Técnica, tempo, progresión'},
  {c:'video',l:'Video (link de YouTube)',t:'url',w:'full',ph:'https://youtu.be/…'},
  {c:'img',l:'Imagen del ejercicio',t:'image',w:'full'}]},
 phases:{add:'+ Agregar fase',label:'Fase',cols:[
  {c:'name',l:'Fase',t:'text',w:'q',ph:'Fase 1'},
  {c:'criteria',l:'Criterio para pasar a la siguiente',t:'text',w:'full',ph:'Ej: trota sin dolor'}]},
 weeks:{add:'+ Agregar semana',label:'Semana',cols:[
  {c:'sets',l:'Series',t:'text',w:'q',ph:'3'},
  {c:'reps',l:'Repeticiones',t:'text',w:'q',ph:'10'},
  {c:'pct',l:'% del máximo',t:'text',w:'q',ph:'65'},
  {c:'notes',l:'Nota',t:'text',w:'q',ph:'Descarga'}]}
};

/* ---------- render ---------- */
let raf=0; function render(){cancelAnimationFrame(raf);raf=requestAnimationFrame(doRender)}
function doRender(){
 if($('#app').hidden)return;
 $('#clubName').textContent=club.name||'Mi equipo';applyClubLook();
 const tabs=[...TABS,['config','Configuración']];
 if(!tabs.some(t=>t[0]===tab))tab='resumen';
 $('#menuCur').textContent=(tabs.find(t=>t[0]===tab)||tabs[0])[1];
 const cnt=k=>k==='routines'?S.routines.filter(r=>!isGym(r)).length:['players','sessions','tests','injuries','matches'].includes(k)?S[k].length:null;
 const lab=Object.fromEntries(tabs);$('#tabs').innerHTML=NAV_G.map(([g,ks])=>`<div class="tg"><div class="tg-h">${g}</div>${ks.map(k=>{const c=cnt(k);return `<button class="tab" type="button" ${tab===k?'aria-current="page"':''} data-act="tab" data-k="${k}">${navIco(k)}<span class="tl">${lab[k]}</span>${c!=null?`<span class="c">${c}</span>`:''}</button>`}).join('')}</div>`).join('');
 const conn=navigator.onLine?'<span class="pill ok"><span class="dot"></span>En línea</span>':'<span class="pill amber"><span class="dot"></span>Sin conexión · se guarda y sincroniza después</span>';
 const SQ=squads();$('#who').innerHTML=`${SQ.length>1?`<select id="squadSel" class="sq-sel" aria-label="Plantel">${SQ.map(x=>`<option value="${x.id}" ${x.id===sq()?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`:''}${conn}<button class="btn ghost sm me-btn" type="button" data-act="tab" data-k="config" aria-label="Abrir configuración">${me?avatar(me.uid):''}<span>${esc(me?(me.displayName||me.email):'')}</span></button>`;
 // No re-dibujar Configuración mientras se escribe en uno de sus campos.
 if(tab==='config'&&document.activeElement&&document.activeElement.closest('#view form'))return;
 const banner=rulesOld&&['plan','gym','well','resumen'].includes(tab)?`<div class="banner">Falta actualizar las reglas de Firebase para usar Planificación, Gimnasio, Bienestar y los links de los jugadores. Pedile al administrador que las actualice.</div>`:'';
 if(tab!=='plan')planScrolled=false;
 $('#view').innerHTML=banner+({resumen:vResumen,players:vPlayers,plan:vPlan,guide:vGuide,sessions:vSessions,att:vAtt,well:vWell,gym:vGym,lib:vLib,tests:vTests,injuries:vInjuries,routines:vRoutines,matches:vMatches,config:vConfig,cal:vCalendar}[tab])();
 hydrateMedia($('#view'));
 if(tab==='plan'&&!planScrolled){planScrolled=true;requestAnimationFrame(()=>{const c=document.querySelector('#view .mc.cur');if(c)c.scrollIntoView({block:'center'})})}
}
const addBtn=(key,label,extra='')=>`<button class="btn primary" type="button" data-act="add" data-col="${key}" ${extra}>+ ${label}</button>`;
const colOf=key=>(SCHEMA[key]&&SCHEMA[key].col)||key;
const rowActs=(key,id)=>`<div class="acts"><button class="btn ghost sm" type="button" data-act="edit" data-col="${key}" data-id="${id}">Editar</button><button class="btn ghost sm danger" type="button" data-act="del" data-col="${colOf(key)}" data-id="${id}">Borrar</button></div>`;
const empty=(title,text,col,label)=>`<div class="empty"><strong>${title}</strong><p>${text}</p>${col?addBtn(col,label):''}</div>`;
const byline=d=>`<span>${d.editBy?'Editado por ':'Cargado por '}${esc(pname(d.editBy||d.by))} · ${ago(d.editAt||d.at)}</span>`;

/* ---------- resumen ---------- */
const DOWL=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const plural=(n,a,b)=>n===1?a:b;
const nextMatch=()=>{const t=today();return [...S.matches].filter(m=>m.date>=t&&!isNum(m.gf)).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')))[0]};
function todayPlan(){
 const g=gset(),t=today(),wd=parse(t).getDay();
 const per=gP();if(per==='T')return {wd,code:'',train:false,trans:true};
 const nm=nextMatch();const md=nm&&daysBetween(t,nm.date)<=6?parse(nm.date).getDay():g.matchDay;
 const lay=weekLayout({period:per,matchDay:md,match2:md===g.matchDay?g.match2:-1,trainDays:g.trainDays,gweek:2,model:g.model});
 return lay.find(x=>x.wd===wd)||{wd,code:'',train:false};
}
function birthdays(){
 const t=today(),y=parse(t).getFullYear();
 return S.players.filter(p=>p.birth&&parse(p.birth)).map(p=>{const b=parse(p.birth);let d=iso(new Date(y,b.getMonth(),b.getDate()));if(d<t)d=iso(new Date(y+1,b.getMonth(),b.getDate()));return {p,d,n:daysBetween(t,d),turns:parse(d).getFullYear()-b.getFullYear()}}).sort((a,b)=>a.n-b.n||(a.p.name||'').localeCompare(b.p.name||''));
}
function weekLoads(n=6){
 const t=today(),mon=addDays(t,-((parse(t).getDay()+6)%7));
 return Array.from({length:n},(_,i)=>{const st=addDays(mon,-7*(n-1-i)),en=addDays(st,6);return {st,v:S.sessions.filter(s=>s.date>=st&&s.date<=en).reduce((a,s)=>a+(load(s)||0),0),cur:i===n-1}});
}
const isGK=p=>/arquer/i.test(p.position||'');
function pendings(NUM){
 const t=today(),out=[];const sd=s=>`${DOW[parse(s.date).getDay()]} ${fd(s.date)}`;
 sessOrder().filter(s=>s.date&&s.date<t&&daysBetween(s.date,t)<=14&&!hasAtt(s)&&!s.cancel).forEach(s=>out.push({txt:`Falta la asistencia de la sesión N° ${NUM[s.id]} (${esc(s.type||'Sesión')} del ${sd(s)})`,act:'att',id:s.id,btn:'Tomar asistencia'}));
 const lastS=sessOrder().filter(s=>s.date&&s.date<t&&daysBetween(s.date,t)<=7&&!s.cancel).pop();
 if(lastS){
  const got=rpesOf(lastS.date).filter(c=>c.activity!=='Gimnasio');
  if(S.checkins.length){
   const m=attMap(lastS);const exp=m?Object.keys(m).filter(id=>(isPres(m[id]))&&pl(id)):S.players.filter(p=>availability(p.id)[0]==='Disponible'&&(!sGroup(lastS)||sGroup(lastS).includes(p.id))).map(p=>p.id);
   const have=new Set(got.map(c=>c.player));const miss=exp.filter(id=>!have.has(id));
   if(miss.length)out.push({txt:`${miss.length} ${plural(miss.length,'jugador no cargó','jugadores no cargaron')} el RPE de la sesión del ${sd(lastS)}`,names:miss.map(plName),act:'tab',k:'well',btn:'Ir a Bienestar'});
  }else if(!isNum(lastS.rpe))out.push({txt:`Falta el RPE de la sesión del ${sd(lastS)}`,act:'att',id:lastS.id,btn:'Cargar RPE'});
 }
 {const AS=sessOrder().filter(s=>!s.cancel&&hasAtt(s)).reverse();const mo=t.slice(0,7);const strk=[],lates=[];
  sortedPlayers().forEach(p=>{let n=0;for(const s of AS){const v=attMap(s)[p.id];if(!v)continue;if(isAbs(v))n++;else break}if(n>=2)strk.push(`${p.name} (${n} seguidas)`);
   const lt=AS.filter(s=>s.date.slice(0,7)===mo&&attMap(s)[p.id]==='T').length;if(lt>=3)lates.push(`${p.name} (${lt})`)});
  if(strk.length)out.push({txt:`${strk.length} ${plural(strk.length,'jugador faltó','jugadores faltaron')} a 2 o más sesiones seguidas`,names:strk,act:'tab',k:'att',btn:'Ir a Asistencia'});
  if(lates.length)out.push({txt:`${lates.length} ${plural(lates.length,'jugador llegó','jugadores llegaron')} tarde 3 veces o más este mes`,names:lates,act:'tab',k:'att',btn:'Ir a Asistencia'});}
 {const wl=[],up=[];sortedPlayers().forEach(p=>{const w=wellOf(p.id,t);const f=wellFlags(p.id,t,w);if(f.length)wl.push(`${p.name} (${f.map(x=>x[1].toLowerCase()).join(', ')})`);const r=acwr(p.id,t).r;const mo=monoStrain(p.id,t).m;if(r!=null&&r>1.5)up.push(`${p.name} (×${r.toFixed(1).replace('.',',')})`);else if(mo!=null&&mo>2)up.push(`${p.name} (semana muy pareja)`)});
  if(wl.length)out.push({txt:`${wl.length} ${plural(wl.length,'alerta','alertas')} de bienestar hoy`,names:wl,act:'tab',k:'well',btn:'Ir a Bienestar'});
  if(up.length)out.push({txt:`${up.length} ${plural(up.length,'jugador está','jugadores están')} en rojo por la carga (subida de golpe o semana sin días suaves)`,names:up,act:'tab',k:'well',btn:'Ir a Bienestar'});}
 {const late=S.routines.map(r=>({r,d:rDue(r)})).filter(x=>x.d&&x.d.late&&x.d.last);if(late.length)out.push({txt:`${late.length} ${plural(late.length,'rutina','rutinas')} sin hacer hace rato`,names:late.map(x=>`${x.r.name} (hace ${x.d.d} días, ${x.r.freq} por semana)`),act:'tab',k:'routines',btn:'Ir a Rutinas'});}
 {const due=testsCatState().filter(x=>x.last&&x.due);if(due.length)out.push({txt:`Toca evaluar: ${due.map(x=>x.cat.toLowerCase()).join(', ')}`,names:due.map(x=>`${x.cat}: última el ${fd(x.last)}`),act:'tab',k:'tests',btn:'Ir a Tests'});}
 {const sp=[],nr=[];sortedPlayers().forEach(p=>{const y=suspInfo(p.id);if(y.susp)sp.push(`${p.name} (${y.susp.why})`);else if(S.sanctions.some(x=>x.player===p.id&&sancInfo(x).st!=='Cumplida'))sp.push(`${p.name} (sanción del tribunal)`);else if(y.near)nr.push(`${p.name} (${y.mod} amarillas)`)});
  if(sp.length)out.push({txt:`${sp.length} ${plural(sp.length,'suspendido','suspendidos')} para el próximo partido`,names:sp,act:'tab',k:'matches',btn:'Ir a Partidos'});
  if(nr.length)out.push({txt:`${nr.length} al límite de amarillas`,names:nr,act:'tab',k:'matches',btn:'Ir a Partidos'});
  const miss=S.matches.filter(m=>hasRes(m)&&!m.sheet&&daysBetween(m.date,t)<=10);if(miss.length)out.push({txt:`Falta la planilla de ${miss.length} partido${miss.length>1?'s':''}`,names:miss.map(m=>`vs ${m.rival} (${fd(m.date)})`),act:'tab',k:'matches',btn:'Ir a Partidos'});}
 const apt=sortedPlayers().filter(p=>p.apto&&daysBetween(t,p.apto)<=15);
 if(apt.length)out.push({txt:`${apt.length} ${plural(apt.length,'apto médico vencido o por vencer','aptos médicos vencidos o por vencer')}`,names:apt.map(p=>`${p.name} (${daysBetween(t,p.apto)<0?'venció':'vence'} ${fd(p.apto)})`),act:'tab',k:'players',btn:'Ir a Plantel'});
 const noIft=sortedPlayers().filter(p=>!isGK(p)&&!lastTest(p.id,['30-15 IFT','30-15']));
 if(noIft.length&&S.players.length)out.push({txt:`${noIft.length} ${plural(noIft.length,'jugador','jugadores')} sin 30-15 IFT (lo usa la calculadora de Resistencia)`,names:noIft.map(p=>p.name),act:'tab',k:'tests',btn:'Ir a Tests'});
 const off=club.alertsOff||[];return out.filter(x=>!off.includes(alertKey(x.txt)));
}
const ALERTS=[['att','Asistencia sin tomar',/asistencia/i],['rpe','RPE sin cargar',/\bRPE\b/],['streak','Faltas seguidas y llegadas tarde',/seguidas|tarde/i],['well','Alertas de bienestar',/bienestar/i],['load','Jugadores en rojo por la carga',/carga de golpe|en rojo por la carga/i],['routine','Rutinas sin hacer',/rutina/i],['tests','Evaluaciones que tocan',/evaluar/i],['cards','Suspensiones y amarillas',/suspendid|amarillas/i],['sheet','Planillas de partido',/planilla/i],['apto','Aptos médicos',/apto/i],['ift','Jugadores sin 30-15 IFT',/30-15/]];
const alertKey=t=>(ALERTS.find(a=>a[2].test(t))||['otro'])[0];
let feedAll=false;
function vResumen(){
 const n=S.players.length, inj=activeInj(), injPlayers=[...new Set(inj.map(i=>i.player))].filter(id=>pl(id));
 const t=today(); const wk=S.sessions.filter(s=>s.date&&daysBetween(s.date,t)>=0&&daysBetween(s.date,t)<7);
 const wkLoad=wk.reduce((a,s)=>a+(load(s)||0),0);
 const prev=S.sessions.filter(s=>s.date&&daysBetween(s.date,t)>=7&&daysBetween(s.date,t)<14).reduce((a,s)=>a+(load(s)||0),0);
 const next=nextMatch();
 const last=[...S.matches].filter(m=>isNum(m.gf)&&isNum(m.ga)).sort(byDateDesc)[0];
 const todayS=sessOrder().filter(s=>s.date===t);
 const lastS=sessOrder().filter(s=>s.date<t&&!s.cancel).pop();
 const nextS=sessOrder().find(s=>s.date>t&&!s.cancel);
 const att=wk.map(sessGroupPct).filter(x=>x!=null);
 const attPct=att.length?Math.round(att.reduce((a,b)=>a+b,0)/att.length*100):null;
 const NUM=sessNums();
 const trend=prev?Math.round((wkLoad-prev)/prev*100):null;
 const bds=birthdays();const bdToday=bds.filter(b=>b.n===0);
 const sessBtns=(s,td)=>`<div class="tools"><button class="btn sm" type="button" data-act="sheet" data-id="${s.id}">Hoja de sesión</button><button class="btn sm" type="button" data-act="big" data-id="${s.id}">Pantalla grande</button><button class="btn sm" type="button" data-act="att" data-id="${s.id}">Asistencia</button>${td?`<button class="btn ghost sm" type="button" data-act="smove" data-id="${s.id}">Pasar de día</button><button class="btn ghost sm" type="button" data-act="scx" data-id="${s.id}">Suspender</button>`:''}</div>`;
 let h=`<div class="bar"><div><h2>Resumen</h2><p>Estado del plantel al ${new Date().toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long'})}.</p></div></div>`;
 if(!n)h+=empty('Empecemos por el plantel','Cargá los jugadores primero. Después vas a poder registrar asistencia, tests, lesiones y convocatorias para cada uno.','players','Agregar jugador');
 /* hoy toca */
 {const e=todayPlan(),i=e.key?INFO[e.key]:null;const dTo=next?daysBetween(t,next.date):null;
  let title,goal='';
  if(e.trans){title='Transición';goal='Descanso activo y plan individual de cada jugador.'}
  else if(e.code==='MD'||dTo===0){title=next&&dTo===0?`Partido vs ${esc(next.rival)}`:'Día de partido';goal='Bienestar antes del partido, convocados, minutos jugados y RPE después.'}
  else if(!e.train){title=e.rest?'Día libre después del partido':'Sin entrenamiento'}
  else{title=esc(i?i.t:'Entrenamiento')+(e.last?' + previa del partido':'');goal=i?esc(i.goal):''}
  const matchLine=next?(dTo===0?`Hoy${next.time?' a las '+esc(next.time)+' h':''} · ${esc(next.venue||'')}`:`${dTo===1?'Mañana':'Faltan '+dTo+' días para'} el partido vs <b>${esc(next.rival)}</b> (${DOW[parse(next.date).getDay()]} ${fd(next.date)}${next.time?' · '+esc(next.time)+' h':''})`):'No hay partidos próximos cargados.';
  const btns=todayS.length?todayS.map(s=>s.cancel?`<div class="today-s"><span><span class="eyebrow">Sesión de hoy · Suspendida</span><br><b class="cx-t">${esc(s.type||'Sesión')}</b>${s.time?' · '+esc(s.time)+' h':''} · ${esc(cxLong(s.cancel))}${s.cancelNote?' · '+esc(s.cancelNote):''}</span><div class="tools"><button class="btn sm" type="button" data-act="cxundo" data-id="${s.id}">Reactivar</button></div></div>`:`<div class="today-s"><span><span class="eyebrow">Sesión de hoy · N° ${NUM[s.id]}</span><br><b>${esc(s.type||'Sesión')}</b>${s.time?' · '+esc(s.time)+' h':''}${s.focus?' · '+esc(s.focus):''}</span>${sessBtns(s,1)}</div>`).join(''):e.train&&!e.trans?`<div class="tools"><button class="btn primary sm" type="button" data-act="todaytpl">Crear la sesión de hoy desde la guía</button></div>`:'';
  h+=`<div class="panel today"><div class="body"><div class="today-top"><span class="eyebrow">Hoy toca · ${DOWL[e.wd]}</span>${e.code&&!e.trans?mdPill(e):''}</div><div class="today-t">${title}</div>${goal?`<div class="today-g">${goal}</div>`:''}<div class="today-m">${matchLine}</div>${bdToday.length?`<div class="today-bd">Hoy ${plural(bdToday.length,'cumple','cumplen')} años: <b>${bdToday.map(b=>esc(b.p.name)).join(', ')}</b></div>`:''}${btns}</div></div>`;}
 h+=n?preCountdownHTML():'';
 /* pendientes */
 {const P=n?pendings(NUM):[];
  h+=`<div class="panel"><h3>Pendientes <small>${P.length?P.length+' '+plural(P.length,'cosa','cosas'):'al día'}</small></h3><div class="body">${P.length?`<div class="pend">${P.map(x=>`<div class="pend-it"><div class="pend-t">${x.txt}${x.names?`<details><summary>Ver quiénes</summary><div class="g-sub">${x.names.map(esc).join(', ')}</div></details>`:''}</div><button class="btn sm" type="button" data-act="${x.act}" ${x.id?`data-id="${x.id}"`:''} ${x.k?`data-k="${x.k}"`:''}>${x.btn}</button></div>`).join('')}</div>`:`<p style="margin:0;color:var(--muted)">No hay nada pendiente.</p>`}</div></div>`;}
 h+=`<div class="stats">
  <div class="stat"><div class="k">Plantel</div><div class="v">${n}</div><div class="s">jugadores cargados</div></div>
  <div class="stat"><div class="k">Disponibles</div><div class="v">${S.players.filter(p=>availability(p.id)[0]==='Disponible').length}</div><div class="s">${attPct!=null?`asistencia semanal ${attPct} %`:'sin sesiones esta semana'}</div></div>
  <div class="stat"><div class="k">Lesionados</div><div class="v ${injPlayers.length?'warn':''}">${injPlayers.length}</div><div class="s">${inj.filter(i=>i.status==='En readaptación').length} en readaptación${(a=>a.L.length?` · disponibilidad de la temporada ${a.avg} %`:'')(availData())}</div></div>
  <div class="stat"><div class="k">Carga 7 días</div><div class="v">${wkLoad.toLocaleString('es-AR')}</div><div class="s">RPE × minutos${trend!=null?` · ${trend>0?'+':''}${trend} % vs los 7 anteriores`:''}</div></div>
 </div><div class="cols"><div class="col">`;
 h+=`<div class="panel"><h3>Próximo partido</h3><div class="body">${next?`<div class="match-card"><span class="eyebrow">${esc(next.competition||'Partido')}${next.venue?' · '+esc(next.venue):''}</span><div class="rival">vs ${esc(next.rival)}</div><div class="mono" style="color:var(--muted);font-size:13px">${DOW[parse(next.date).getDay()]} ${fdy(next.date)}${next.time?' · '+esc(next.time)+' h':''} · ${daysBetween(t,next.date)===0?'hoy':daysBetween(t,next.date)===1?'mañana':'faltan '+daysBetween(t,next.date)+' días'}</div></div>`:`<p style="margin:0;color:var(--muted)">No hay partidos próximos cargados.</p>`}
 ${last?`<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap"><span><span class="eyebrow">Último resultado</span><br>vs ${esc(last.rival)} · ${fd(last.date)}</span><span class="score">${+last.gf} – ${+last.ga}</span></div>`:''}</div></div>`;
 h+=`<div class="panel"><h3>Fuera por lesión <small>${inj.length} ${plural(inj.length,'activa','activas')}</small></h3><div class="body">${inj.length?`<div class="mini">${[...inj].sort((a,b)=>(a.eta||'9').localeCompare(b.eta||'9')).map(i=>`<div><span><b>${esc(plName(i.player))}</b> · ${esc(i.zone||'')}</span><span class="pill ${i.status==='Activa'?'warn':'amber'}">${i.eta?'Vuelve '+fd(i.eta):esc(i.status)}</span></div>`).join('')}</div>`:`<p style="margin:0;color:var(--muted)">Todo el plantel está disponible.</p>`}</div></div>`;
 {const ans=sortedPlayers().map(p=>({p,w:wellOf(p.id,t)})).filter(r=>r.w);const al=ans.filter(r=>WELL.some(w=>+r.w[w[0]]<=2));
  const missing=sortedPlayers().filter(p=>!wellOf(p.id,t));
  const avg=k=>{const v=ans.map(r=>+r.w[k]).filter(x=>x>0);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null};
  h+=`<div class="panel"><h3>Bienestar de hoy <small>${ans.length} de ${n} respondieron</small></h3><div class="body">${ans.length?`<div class="wavg">${(()=>{const a=avg('tqr');return a!=null?`<div><span class="k">Recuperación</span><b class="num ${a<5?'lo':''}">${a.toFixed(1).replace('.',',')}</b></div>`:''})()}${WELL.map(w=>{const a=avg(w[0]);return `<div><span class="k">${w[1]}</span><b class="num ${a!=null&&a<3?'lo':''}">${a!=null?a.toFixed(1).replace('.',','):'—'}</b></div>`}).join('')}</div><p class="g-sub" style="margin:6px 0 10px">Promedio del plantel, de 1 (mal) a 5 (muy bien). La recuperación va de 1 a 10.</p>${al.length?`<div class="mini">${al.map(r=>`<div><span><b>${esc(r.p.name)}</b>${r.w.painZone?' · dolor: '+esc(r.w.painZone):''}</span><span class="pill warn">${WELL.filter(w=>+r.w[w[0]]<=2).map(w=>w[1]).join(', ')}</span></div>`).join('')}</div>`:`<p style="margin:0;color:var(--muted)">Sin alertas: nadie marcó valores bajos.</p>`}${missing.length?`<details class="miss"><summary>Faltan responder ${missing.length}</summary><div class="g-sub">${missing.map(p=>esc(p.name)).join(', ')}</div></details>`:''}`:`<p style="margin:0;color:var(--muted)">Todavía nadie cargó cómo llegó hoy. Cada jugador lo carga desde su link (pestaña Bienestar).</p>`}</div></div>`;}
 h+=`</div><div class="col">`;
 const sessBox=(s,label)=>`<div style="display:grid;gap:8px"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><span><span class="eyebrow">${label} · Sesión N° ${NUM[s.id]}</span><br><b>${esc(s.type||'Sesión')}</b> · ${DOW[parse(s.date).getDay()]} ${fdy(s.date)}${s.time?' · '+esc(s.time)+' h':''}<br><span style="color:var(--muted)">${esc(s.focus||'Sin objetivo cargado')}</span></span><span class="mono">${sessDuration(s)?sessDuration(s)+' min':''}${load(s)!=null?' · carga '+load(s):''}</span></div>${sessBtns(s)}</div>`;
 h+=`<div class="panel"><h3>Sesiones</h3><div class="body" style="display:grid;gap:14px">${nextS?sessBox(nextS,'Próxima'):''}${lastS?(nextS?'<div style="border-top:1px solid var(--line)"></div>':'')+sessBox(lastS,'Última'):''}${!nextS&&!lastS?`<p style="margin:0;color:var(--muted)">${todayS.length?'La sesión de hoy está arriba.':'Todavía no hay sesiones cargadas.'}</p>`:''}</div></div>`;
 {const W=weekLoads(6),mx=Math.max(...W.map(w=>w.v),1);
  h+=`<div class="panel"><h3>Carga por semana <small>RPE × minutos</small></h3><div class="body">${W.some(w=>w.v)?`<div class="wk">${W.map(w=>`<div class="wk-c ${w.cur?'cur':''}"><span class="num wk-n">${w.v?w.v.toLocaleString('es-AR'):'—'}</span><span class="wk-f" style="height:${Math.round(w.v/mx*100)}%"></span><span class="wk-l">${w.cur?'Esta':fd(w.st)}</span></div>`).join('')}</div><p class="g-sub" style="margin:8px 0 0">Semanas de lunes a domingo. Solo suma las sesiones con RPE cargado; la de esta semana está en curso.</p>`:`<p style="margin:0;color:var(--muted)">Aparece cuando las sesiones tienen el RPE cargado (desde Asistencia).</p>`}</div></div>`;}
 {const soon=bds.filter(b=>b.n<=7);
  h+=`<div class="panel"><h3>Cumpleaños</h3><div class="body">${!bds.length?`<p style="margin:0;color:var(--muted)">Cargá la fecha de nacimiento de cada jugador en Plantel y acá aparecen los cumpleaños de la semana.</p>`:soon.length?`<div class="mini">${soon.map(b=>`<div><span><b>${esc(b.p.name)}</b> · cumple ${b.turns}</span><span class="pill ${b.n===0?'acc':''}">${b.n===0?'¡Hoy!':b.n===1?'Mañana':DOW[parse(b.d).getDay()]+' '+fd(b.d)}</span></div>`).join('')}</div>`:`<p style="margin:0;color:var(--muted)">Nadie cumple esta semana. El próximo es <b>${esc(bds[0].p.name)}</b>, el ${fd(bds[0].d)}.</p>`}</div></div>`;}
 h+=`<div class="panel"><h3>Actividad del cuerpo técnico</h3><div class="body">${feed(feedAll?40:5)}</div></div></div></div>`;
 return h;
}
function feed(max=14){
 const L={players:'agregó a',sessions:'cargó la sesión',tests:'registró un test de',injuries:'registró una lesión de',routines:'creó la rutina',matches:'cargó el partido vs',mesos:'creó el mesociclo',micros:'creó el microciclo del',gymlogs:'registró gimnasio de'};
 const E={players:'editó a',sessions:'editó la sesión',tests:'editó un test de',injuries:'actualizó la lesión de',routines:'editó la rutina',matches:'editó el partido vs',mesos:'editó el mesociclo',micros:'editó el microciclo del',gymlogs:'editó el gimnasio de'};
 const items=[];COLS.filter(c=>L[c]).forEach(c=>S[c].forEach(d=>{const ed=!!d.editAt;const when=d.editAt||d.at;if(!when)return;
  const obj=c==='players'||c==='routines'||c==='mesos'?d.name:c==='tests'||c==='injuries'||c==='gymlogs'?plName(d.player):c==='matches'?d.rival:c==='micros'?fd(d.start):(d.type||'')+' del '+fd(d.date);
  items.push({when,by:d.editBy||d.by,txt:c==='sessions'&&d.cancel&&d.cancelAt===when?'suspendió la sesión':c==='sessions'&&d.movedAt&&d.movedAt===when?'pasó de día la sesión':(ed?E:L)[c],obj})}));
 items.sort((a,b)=>b.when.localeCompare(a.when));
 if(!items.length)return`<p style="margin:0;color:var(--muted)">Acá vas a ver quién cargó o cambió cada dato.</p>`;
 return `<div class="feed">${items.slice(0,max).map(i=>`<div class="it">${avatar(i.by)}<div><b>${esc(pname(i.by))}</b> ${i.txt} <b>${esc(i.obj||'')}</b><div class="when">${ago(i.when)}</div></div></div>`).join('')}</div>${items.length>5&&max<=5?`<button class="btn sm" type="button" data-act="feedall" style="margin-top:10px">Ver todo</button>`:max>5&&tab==='resumen'?`<button class="btn sm" type="button" data-act="feedall" style="margin-top:10px">Ver menos</button>`:''}`;
}
function attPctFor(id){return attStats(id,S.sessions.filter(s=>inLastDays(s.date,30))).pct}
function sessRow(s,NUM){
 if(s.cancel)return `<div class="row r-std click cx" data-act="sheet" data-id="${s.id}">${dateCell(s.date)}<div class="main"><div class="t"><span class="pill">Suspendida</span> <span class="cx-t">${esc(s.type||'Sesión')}</span>${s.time?` <span class="mono" style="color:var(--muted);font-weight:400">${esc(s.time)}</span>`:''}</div><div class="m"><span>${esc(cxLong(s.cancel))}</span>${s.cancelNote?`<span>${esc(s.cancelNote)}</span>`:''}<span>Suspendida por ${esc(pname(s.cancelBy))} · ${ago(s.cancelAt)}</span></div></div>
 <div class="side"><div class="acts"><button class="btn ghost sm" type="button" data-act="cxundo" data-id="${s.id}">Reactivar</button></div></div></div>`;
 const L=load(s);const m=attMap(s);const v=m?Object.values(m):[];const pres=v.filter(x=>isPres(x)).length;const mc=microOf(s.date);const dur=sessDuration(s);const nt=sessTasks(s).length;
 return `<div class="row r-std click" data-act="sheet" data-id="${s.id}">${dateCell(s.date)}<div class="main"><div class="t"><span class="snum">N° ${NUM[s.id]}</span> ${esc(s.type||'Sesión')}${mdCode(s.date)?` <span class="pill ${mdCode(s.date).startsWith('MD+')?'':'acc'} md-tag">${mdCode(s.date)}</span>`:''}${s.time?` <span class="mono" style="color:var(--muted);font-weight:400">${esc(s.time)}</span>`:''}</div><div class="m">${s.focus?`<span>${esc(s.focus)}</span>`:''}${mc?`<span>MC ${microNum(mc)}${mc.type?' · '+esc(mc.type):''}</span>`:''}${nt?`<span>${nt} tarea${nt>1?'s':''}</span>`:''}${sGroup(s)?`<span>Grupo de ${sGroup(s).length}</span>`:''}${s.movedFrom?`<span>Pasada del ${DOW[parse(s.movedFrom).getDay()]} ${fd(s.movedFrom)}</span>`:''}${byline(s)}</div></div>
 <div class="side"><div class="figs">${dur?`<div class="fig"><div class="n">${dur}</div><div class="l">min</div></div>`:''}${isNum(s.rpe)?`<div class="fig"><div class="n">${+s.rpe}</div><div class="l">RPE</div></div>`:''}${L!=null?`<div class="fig"><div class="n">${L}</div><div class="l">carga</div></div>`:''}${(x=>x?`<div class="fig" title="Parecido al partido, de 1 a 10"><div class="n">${nf1(x.v)}</div><div class="l">esp.</div></div>`:'')(sessSpec(s))}${v.length?`<div class="fig"><div class="n">${pres}/${v.length}</div><div class="l">presentes</div></div>`:''}</div>
 <div class="acts"><button class="btn ghost sm" type="button" data-act="att" data-id="${s.id}">Asistencia</button><button class="btn ghost sm" type="button" data-act="big" data-id="${s.id}">Pantalla grande</button></div></div></div>`;
}
let sesQ='';
const sesMatch=(s,q)=>!q||[s.type,s.focus,s.space,fd(s.date),mdCode(s.date),...sessTasks(s).map(t=>t.name)].join(' ').toLowerCase().includes(q);
function sesLists(){
 const t=today();const NUM=sessNums();const q=sesQ.trim().toLowerCase();const all=sessOrder().filter(s=>sesMatch(s,q));
 if(!all.length)return `<p class="g-note">No hay sesiones que coincidan con “${esc(sesQ)}”.</p>`;
 const next=all.filter(s=>s.date>=t&&!hasAtt(s)&&!s.cancel);
 const past=all.filter(s=>!(s.date>=t&&!hasAtt(s))&&!s.cancel).reverse();
 const cx=all.filter(s=>s.cancel).reverse();
 const list=L=>`<div class="list" style="border:0;border-radius:0 0 12px 12px">${L.map(s=>sessRow(s,NUM)).join('')}</div>`;
 const groups=[];past.forEach(s=>{const c=microOf(s.date);const k=c?c.id:'_';let g=groups.find(x=>x.k===k);if(!g){g={k,c,L:[]};groups.push(g)}g.L.push(s)});
 const cur=microOf(t);
 return (next.length?`<div class="panel"><h3>Próximas <small>${next.length}</small></h3>${list(next)}</div>`:'')
  +(past.length?`<h3 class="g-h">Realizadas <small class="g-sub" style="font-family:var(--f-body);text-transform:none;letter-spacing:0">${past.length}</small></h3>`+groups.map((g,i)=>{const ld=g.L.reduce((a,s)=>a+(load(s)||0),0);const open=q||(g.c&&cur&&g.c.id===cur.id)||(!cur&&i===0);
   return `<details class="panel cx-panel" ${open?'open':''}><summary><h3>${g.c?`MC ${microNum(g.c)} · ${fd(g.c.start)}–${fd(g.c.end)}${g.c.type?' · '+esc(g.c.type):''}`:'Fuera de los microciclos'} <small>${g.L.length} sesi${g.L.length===1?'ón':'ones'}${ld?' · carga '+ld.toLocaleString('es-AR'):''}</small></h3></summary>${list(g.L)}</details>`}).join(''):'')
  +(cx.length?`<details class="panel cx-panel" ${q?'open':''}><summary><h3>Suspendidas <small>${cx.length}</small></h3></summary>${list(cx)}</details>`:'');
}
let sView='lista';
function vSessions(){
 const nm=sModels().length;
 const h=`<div class="bar"><div><h2>Sesiones</h2><p>Tocá una sesión para ver la hoja, mandarla, editarla, pasarla a otro día o suspenderla. Carga = RPE × minutos.</p></div><div class="tools"><button class="btn" type="button" data-act="smodels">Mis modelos${nm?` (${nm})`:''}</button>${addBtn('sessions','Sesión')}</div></div>`;
 if(!S.sessions.length)return h+empty('Sin sesiones cargadas','Planificá la sesión con objetivos, materiales y tareas. El día del entrenamiento la proyectás en pantalla grande y después tomás asistencia.','sessions','Crear sesión');
 const seg=`<div class="seg2">${[['lista','Lista'],['semana','Semana en grilla'],['conc','Conceptos']].map(([k,l])=>`<label><input type="radio" name="sview" value="${k}" ${sView===k?'checked':''}><span>${l}</span></label>`).join('')}</div>`;
 if(sView==='semana')return h+seg+weekGridHTML();
 if(sView==='conc')return h+seg+conceptsHTML();
 return h+seg+`<div class="pl-ctl"><input class="flt" id="sesQ" type="search" placeholder="Buscar por tipo, objetivo, tarea o fecha" value="${esc(sesQ)}" aria-label="Buscar sesiones" autocomplete="off"></div><div id="sesList" style="display:grid;gap:18px">${sesLists()}</div>`;
}
/* ---------- tests: referencias, unidades y categorías ---------- */
// [patrón, unidad, menor es mejor, categoría, umbrales bajo|medio|bueno (orientativos, fútbol amateur adulto)]
const TMETA=[
 [/^peso\b/,'kg',null,'Composición',null],[/talla/,'cm',null,'Composición',null],[/pliegues/,'mm',true,'Composición',[70,55,45]],[/grasa/,'%',true,'Composición',[14,12,9]],
 [/sentadilla|trap bar/,'kg',false,'Fuerza',null],[/hip thrust/,'kg',false,'Fuerza',null],[/nordic|n[oó]rdic/,'rep',false,'Fuerza',null],[/aductor/,'mmHg',false,'Fuerza',null],
 [/^cmj/,'cm',false,'Saltos',[32,38,43]],[/^sj/,'cm',false,'Saltos',[30,36,41]],[/una pierna/,'cm',false,'Saltos',null],[/salto horizontal/,'cm',false,'Saltos',[210,230,250]],
 [/sprint 10/,'s',true,'Velocidad',[1.9,1.8,1.72]],[/sprint 20/,'s',true,'Velocidad',[3.2,3.05,2.95]],[/sprint 30/,'s',true,'Velocidad',[4.4,4.2,4.05]],[/velocidad m[aá]x/,'km/h',false,'Velocidad',[28,31,33]],[/5-0-5|505/,'s',true,'Velocidad',[2.5,2.4,2.3]],[/t-test/,'s',true,'Velocidad',[10.5,10,9.5]],
 [/30-15/,'km/h',false,'Resistencia',[18,19,20]],[/^vam/,'km/h',false,'Resistencia',[15,16,17]],[/cooper/,'m',false,'Resistencia',[2800,3000,3200]],[/yo-yo ir1/,'m',false,'Resistencia',[1600,2000,2400]],[/yo-yo ir2/,'m',false,'Resistencia',[600,800,1000]],[/rsa/,'s',true,'Resistencia',[4.6,4.45,4.3]],
 [/1000 ?m/,'s',true,'Resistencia',[240,225,210]],
 [/tobillo|rodilla a la pared/,'cm',false,'Movilidad',[9,10,12]]];
const tmeta=n=>{const x=noAcc(n).trim();const m=TMETA.find(r=>r[0].test(x));return m?{unit:m[1],low:m[2],cat:m[3],b:m[4]}:null};
const tLow=(name,unit)=>{const m=tmeta(name);if(m&&m.low!=null)return m.low;return unit==='s'||/sprint|agilidad|grasa|rsa|pliegue/i.test(name||'')};
const BANDS=[['Bajo','warn'],['Medio','amber'],['Bueno','ok'],['Muy bueno','ok']];
function tBand(name,v){const m=tmeta(name);if(!m||!m.b||!isNum(v))return null;const x=+v,[b1,b2,b3]=m.b;let i;if(m.low)i=x>b1?0:x>b2?1:x>b3?2:3;else i=x<b1?0:x<b2?1:x<b3?2:3;return BANDS[i]}
const bandPill=(name,v)=>{const b=tBand(name,v);return b?`<span class="pill ${b[1]} tb">${b[0]}</span>`:''};
const tcatDays=c=>+((club.testDays||{})[c])||TCAT_DAYS[c];
const TCAT_DAYS={Composición:49,Fuerza:56,Saltos:7,Velocidad:49,Resistencia:56,Movilidad:84};
const TBAT=[['Cierre de temporada',['Peso','% grasa','CMJ','Sprint 10 m','Sprint 30 m','30-15 IFT']],['Pretemporada',['Peso','CMJ','Sprint 10 m','Sprint 30 m','5-0-5','30-15 IFT']],['Control semanal',['CMJ','Aductores (apretar)']],['Velocidad',['Sprint 10 m','Sprint 30 m','Velocidad máxima','5-0-5']],['Composición',['Peso','Suma de 6 pliegues','% grasa']],['Fuerza',['Sentadilla (máximo estimado)','Hip thrust (máximo estimado)','Nordic']]];
const nf=v=>String(Math.round(v*100)/100).replace('.',',');
function tSeries(pid,name){return S.tests.filter(t=>t.player===pid&&tnorm(t.test)===tnorm(name)&&isNum(t.value)).sort((a,b)=>a.date.localeCompare(b.date))}
function spark(vals,low,W=90,H=26){if(vals.length<2)return '';const mn=Math.min(...vals),mx=Math.max(...vals);const xy=vals.map((v,i)=>[i*(W-6)/(vals.length-1)+3,mx>mn?(low?3+(v-mn)/(mx-mn)*(H-6):H-3-(v-mn)/(mx-mn)*(H-6)):H/2]);return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${xy.map(p=>p.join(',')).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2"/><circle cx="${xy[xy.length-1][0]}" cy="${xy[xy.length-1][1]}" r="2.5" fill="var(--accent)"/></svg>`}
function deltaHTML(a,b,low){if(b==null)return '';const d=Math.round((a-b)*100)/100;if(!d)return '<span class="trend">=</span>';const good=low?d<0:d>0;return `<span class="trend ${good?'up':'down'}">${d>0?'+':''}${nf(d)}</span>`}
const avg=L=>L.length?L.reduce((a,b)=>a+b,0)/L.length:null;
let testView='ranking',cmpA='',cmpB='';
function vTests(){
 const types=[...new Set(S.tests.map(t=>t.test).filter(Boolean))].sort();
 if(testFilter&&!types.includes(testFilter))testFilter='';
 let h=`<div class="bar"><div><h2>Tests y tiempos</h2><p>Mediciones físicas por jugador. Las referencias (bajo, medio, bueno, muy bueno) son orientativas para fútbol amateur adulto.</p></div><div class="tools"><button class="btn" type="button" data-act="lvopen">Tomar test en vivo</button><button class="btn primary" type="button" data-act="tsheet">Cargar planilla</button>${addBtn('tests','Medición')}${S.tests.length?'<button class="btn" type="button" data-act="txls">Excel</button>':''}</div></div>`;
 if(!S.tests.length)return h+empty('Sin mediciones','Con “Cargar planilla” elegís una o varias pruebas y anotás las marcas de todo el plantel de corrido. Cada marca queda guardada con fecha para ver la evolución.','tests','Cargar medición');
 h+=testsDue();
 h+=`<div class="pl-ctl lib-ctl"><select class="flt" id="testFilter" aria-label="Prueba"><option value="">Todas las pruebas</option>${types.map(t=>`<option ${t===testFilter?'selected':''}>${esc(t)}</option>`).join('')}</select><div class="seg2">${[['ranking','Ranking'],['cmp','Comparar evaluaciones'],['perfil','Perfil de un jugador']].map(([k,l])=>`<label><input type="radio" name="testview" value="${k}" ${testView===k?'checked':''}><span>${l}</span></label>`).join('')}</div></div>`;
 if(testView==='perfil')h+=testProfileView();
 else if(testFilter)h+=testView==='cmp'?testCompare(testFilter):testRanking(testFilter);
 else h+=`<p class="g-note">Elegí una prueba arriba para ver el ranking o comparar dos evaluaciones.</p>`;
 const list=S.tests.filter(t=>!testFilter||t.test===testFilter).sort(byDateDesc);
 return h+`<h3 class="g-h">Todas las mediciones <small class="g-sub" style="font-family:var(--f-body);text-transform:none;letter-spacing:0">${list.length}</small></h3><div class="tablewrap"><table><thead><tr><th>Fecha</th><th>Jugador</th><th>Prueba</th><th class="r">Marca</th><th></th><th>Notas</th><th>Cargó</th><th></th></tr></thead><tbody>${list.slice(0,200).map(t=>`<tr><td class="num">${fdy(t.date)}</td><td><button class="linkbtn" type="button" data-act="tcard" data-id="${t.player}">${esc(plName(t.player))}</button></td><td>${esc(t.test)}</td><td class="r num">${esc(String(t.value).replace('.',','))} ${esc(t.unit||'')}</td><td>${bandPill(t.test,t.value)}</td><td style="white-space:normal;min-width:120px">${esc(t.notes||'')}</td><td style="color:var(--muted)">${esc(pname(t.editBy||t.by))}</td><td>${rowActs('tests',t.id)}</td></tr>`).join('')}</tbody></table></div>${list.length>200?'<p class="g-note">Se muestran las 200 más recientes. El Excel tiene todas.</p>':''}`;
}
function testRanking(name){
 const rows=S.tests.filter(t=>t.test===name&&isNum(t.value)&&pl(t.player));const unit=(rows[0]||{}).unit||'';const low=tLow(name,unit);const G=testGroup(name);const zOk=zUsable(name)&&G.n>=4;
 const latest={};[...rows].sort(byDateDesc).forEach(t=>{if(!latest[t.player])latest[t.player]=t});const L=Object.values(latest);
 const grp=avg(L.map(t=>+t.value));const byLine={};L.forEach(t=>{const k=lineOf(pl(t.player));(byLine[k]=byLine[k]||[]).push(+t.value)});
 const rk=L.sort((a,b)=>low?a.value-b.value:b.value-a.value);
 const worse=(v,ref)=>ref!=null&&(low?v>ref:v<ref);
 return `<div class="stats"><div class="stat"><div class="k">Promedio del grupo</div><div class="v">${grp!=null?nf(grp):'–'}</div><div class="s">${esc(unit)} · ${L.length} jugadores</div></div>${Object.entries(byLine).filter(([k])=>+k<4).map(([k,v])=>`<div class="stat"><div class="k">${LINES[k]}</div><div class="v">${nf(avg(v))}</div><div class="s">${v.length} jugador${v.length>1?'es':''}</div></div>`).join('')}</div>
 <div class="panel"><h3>Ranking · última marca <small>${low?'menor es mejor':'mayor es mejor'}</small></h3><div class="tablewrap" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>#</th><th>Jugador</th><th class="r">Marca</th><th>Nivel</th>${zOk?'<th class="r" title="Porcentaje del plantel que supera">Percentil</th><th class="r" title="Distancia al promedio del plantel, en desvíos">Z</th>':''}<th class="r">Cambio</th><th>Evolución</th><th>Fecha</th></tr></thead><tbody>${rk.map((t,i)=>{const p=pl(t.player);const ser=tSeries(t.player,name);const prev=ser.length>1?+ser[ser.length-2].value:null;const la=avg(byLine[lineOf(p)]||[]);const z=zOk?zOf(G,t.player):null,pc=zOk?pctlOf(G,t.player):null;
  return `<tr><td><span class="rk">${i+1}</span></td><td><button class="linkbtn" type="button" data-act="tcard" data-id="${t.player}">${esc(p.name)}</button>${worse(+t.value,la)&&(byLine[lineOf(p)]||[]).length>2?`<div class="g-sub">Debajo del promedio de ${LINES[lineOf(p)].toLowerCase()}</div>`:''}</td><td class="r num"><b>${nf(+t.value)}</b> ${esc(t.unit||'')}</td><td>${bandPill(name,t.value)}</td>${zOk?`<td class="r num">${pc!=null?'P'+pc:''}</td><td class="r"><span class="zv ${zCl(z)}">${zTxt(z)}</span></td>`:''}<td class="r">${deltaHTML(+t.value,prev,low)}</td><td>${spark(ser.map(x=>+x.value),low)}</td><td class="num">${fdy(t.date)}</td></tr>`}).join('')}</tbody></table></div>${zOk?'<div class="body" style="padding-top:8px"><p class="g-note" style="margin:0">Percentil: P80 supera al 80 % del plantel. Z: cuántos desvíos está del promedio del plantel (+1 claramente mejor, −1 claramente peor), ya corregido para las pruebas donde menos es mejor.</p></div>':''}</div>${/30-15/.test(noAcc(name))?iftPanel():''}`;
}
function testCompare(name){
 const rows=S.tests.filter(t=>t.test===name&&isNum(t.value)&&pl(t.player));const dates=[...new Set(rows.map(t=>t.date))].sort();const low=tLow(name,(rows[0]||{}).unit);
 if(dates.length<2)return `<div class="empty"><strong>Hace falta una segunda evaluación</strong><p>Cuando haya marcas de ${esc(name)} en dos fechas distintas, acá ves cuánto cambió cada jugador.</p></div>`;
 if(!dates.includes(cmpA))cmpA=dates[0];if(!dates.includes(cmpB)||cmpB===cmpA)cmpB=dates[dates.length-1];
 const at=(pid,d)=>{const L=rows.filter(t=>t.player===pid&&t.date===d);return L.length?+L[L.length-1].value:null};
 const ps=sortedPlayers().map(p=>({p,a:at(p.id,cmpA),b:at(p.id,cmpB)})).filter(x=>x.a!=null||x.b!=null);const both=ps.filter(x=>x.a!=null&&x.b!=null);
 const better=both.filter(x=>low?x.b<x.a:x.b>x.a).length,worse_=both.filter(x=>low?x.b>x.a:x.b<x.a).length;const ga=avg(both.map(x=>x.a)),gb=avg(both.map(x=>x.b));
 const opt=v=>dates.map(d=>`<option value="${d}" ${d===v?'selected':''}>${fdy(d)}</option>`).join('');
 return `<div class="g-ctl"><div class="fld"><label for="cmpA">Evaluación A</label><select class="flt" id="cmpA">${opt(cmpA)}</select></div><div class="fld"><label for="cmpB">Evaluación B</label><select class="flt" id="cmpB">${opt(cmpB)}</select></div></div>
 <div class="stats"><div class="stat"><div class="k">Promedio A → B</div><div class="v">${ga!=null?nf(ga)+' → '+nf(gb):'–'}</div><div class="s">${both.length} con las dos marcas</div></div><div class="stat"><div class="k">Mejoraron</div><div class="v ok">${better}</div><div class="s">de ${both.length}</div></div><div class="stat"><div class="k">Empeoraron</div><div class="v ${worse_?'warn':''}">${worse_}</div><div class="s">de ${both.length}</div></div></div>
 <div class="tablewrap"><table><thead><tr><th>Jugador</th><th class="r">${fd(cmpA)}</th><th class="r">${fd(cmpB)}</th><th class="r">Cambio</th><th class="r">%</th></tr></thead><tbody>${ps.sort((x,y)=>{const dx=x.a!=null&&x.b!=null?(x.b-x.a)*(low?-1:1):-1e9,dy=y.a!=null&&y.b!=null?(y.b-y.a)*(low?-1:1):-1e9;return dy-dx}).map(x=>`<tr><td>${esc(x.p.name)}</td><td class="r num">${x.a!=null?nf(x.a):'–'}</td><td class="r num">${x.b!=null?nf(x.b):'–'}</td><td class="r">${x.a!=null&&x.b!=null?deltaHTML(x.b,x.a,low):''}</td><td class="r num">${x.a&&x.b!=null?(x.b>x.a?'+':'')+nf((x.b-x.a)/x.a*100)+' %':''}</td></tr>`).join('')}</tbody></table></div>`;
}
/* próxima evaluación */
function testsCatState(){const t=today();return Object.keys(TCAT_DAYS).map(cat=>{const L=S.tests.filter(x=>pl(x.player)&&(tmeta(x.test)||{}).cat===cat);if(!L.length)return {cat,last:null};const last=L.map(x=>x.date).sort().pop();const d=daysBetween(last,t);const ev=tcatDays(cat);return {cat,last,d,due:d>ev,every:ev}})}
function testsDue(){const st=testsCatState();if(!st.some(x=>x.last))return '';
 return `<div class="panel"><h3>Próximas evaluaciones <small>según la guía</small></h3><div class="body"><div class="tdue">${st.map(x=>`<div class="tdue-i"><b>${x.cat}</b><span class="g-sub">${x.last?`última ${fd(x.last)} · ${x.every===7?'todas las semanas':'cada '+Math.round(x.every/7)+' semanas'}`:'nunca evaluado'}</span>${x.last?`<span class="pill ${x.due?'amber':'ok'}">${x.due?'Toca evaluar':'Al día'}</span>`:'<span class="pill">—</span>'}</div>`).join('')}</div></div></div>`}
/* planilla de carga */
let TS=null;
function openTestSheet(){
 TS=TS&&TS.open?TS:{date:today(),tests:['CMJ'],vals:{},open:true};renderTestSheet();showModal();
}
function renderTestSheet(){
 const ps=sortedPlayers();const known=[...new Set([...TEST_NAMES,...S.tests.map(t=>t.test)])];
 $('#mTitle').textContent='Planilla de evaluación';
 $('#mBody').innerHTML=`<form class="form" id="tsFrm" novalidate>
 <div class="fld"><label for="ts_date">Fecha</label><input id="ts_date" type="date" value="${TS.date}" max="${today()}"></div>
 <div class="fld"><label for="ts_add">Sumar una prueba</label><select id="ts_add"><option value="">Elegí…</option>${known.filter(n=>!TS.tests.includes(n)).map(n=>`<option>${esc(n)}</option>`).join('')}</select></div>
 <div class="fld full"><span class="lb">Baterías</span><div class="cx-days">${TBAT.map(([n,L])=>`<button type="button" class="chip" data-act="tsbat" data-k="${esc(n)}"><b>${esc(n)}</b>${L.length} pruebas</button>`).join('')}</div></div>
 <div class="fld full"><span class="lb">Pruebas de esta planilla</span><div class="cx-days">${TS.tests.map(n=>`<span class="chip on">${esc(n)} <span class="g-sub">${esc((tmeta(n)||{}).unit||'')}</span> <button type="button" class="linkbtn" data-act="tsdel" data-k="${esc(n)}" aria-label="Sacar ${esc(n)}">✕</button></span>`).join('')||'<span class="g-sub">Elegí al menos una</span>'}</div></div>
 <div class="fld full"><div class="tablewrap ts-grid"><table><thead><tr><th>Jugador</th>${TS.tests.map(n=>`<th>${esc(n)}<div class="g-sub">${esc((tmeta(n)||{}).unit||'')}</div></th>`).join('')}</tr></thead><tbody>${ps.map(p=>`<tr><td>${esc(p.name)}${availability(p.id)[0]!=='Disponible'?` <span class="pill ${availability(p.id)[1]}" style="font-size:10px">${availability(p.id)[0]}</span>`:''}</td>${TS.tests.map(n=>{const ser=tSeries(p.id,n);const last=ser[ser.length-1];const k=p.id+'|'+n;return `<td><input data-ts="${esc(k)}" type="text" inputmode="decimal" value="${esc(TS.vals[k]??'')}" placeholder="${last?nf(+last.value):''}" aria-label="${esc(p.name)} ${esc(n)}"></td>`}).join('')}</tr>`).join('')}</tbody></table></div><span class="hint">En gris, la última marca de cada uno. Podés dejar casilleros vacíos.</span></div>
 <div class="formacts"><button type="button" class="btn" data-act="tsclose">Cancelar</button><button type="submit" class="btn primary">Guardar marcas</button></div></form>`;
}
function saveTestSheet(){
 const date=$('#ts_date').value||today();const now=new Date().toISOString();let n=0,bad=0;
 Object.entries(TS.vals).forEach(([k,v])=>{const [pid,name]=[k.slice(0,k.indexOf('|')),k.slice(k.indexOf('|')+1)];if(!TS.tests.includes(name)||!pl(pid))return;const x=parseFloat(String(v).replace(',','.'));if(String(v).trim()==='')return;if(isNaN(x)){bad++;return}
  setDoc(doc(collection(db,'tests')),{date,player:pid,test:name,value:x,unit:(tmeta(name)||{}).unit||'',notes:'',by:me.uid,at:now}).catch(err=>toast(errMsg(err)));n++});
 if(bad){toast(`Hay ${bad} marca${bad>1?'s':''} que no son números. Revisalas.`);return}
 if(!n){toast('No anotaste ninguna marca.');return}
 TS=null;closeModal();toast(`Se guardaron ${n} marca${n>1?'s':''}.`);
}
/* ficha de evaluación del jugador */
function openTestCard(pid){
 const p=pl(pid);if(!p)return;closeModal();const names=[...new Set(S.tests.filter(t=>t.player===pid).map(t=>t.test))];
 const cats={};names.forEach(n=>{const c=(tmeta(n)||{}).cat||'Otras';(cats[c]=cats[c]||[]).push(n)});
 const order=['Composición','Fuerza','Saltos','Velocidad','Resistencia','Movilidad','Otras'];
 openDoc(sheetHead('Ficha de evaluación')+`<div class="sh-meta">${[['Jugador',p.name],['Puesto',p.position],['Edad',p.birth?String(Math.floor(daysBetween(p.birth,today())/365.25)):''],['Pruebas',String(names.length)]].filter(x=>x[1]).map(m=>`<div><div class="k">${m[0]}</div><div class="v">${esc(m[1])}</div></div>`).join('')}</div>`
 +(names.length?order.filter(c=>cats[c]).map(c=>`<div class="sh-sec"><h3>${c}</h3><div class="tablewrap sh-table"><table><thead><tr><th>Prueba</th><th class="r">Última</th><th>Nivel</th><th class="r">Cambio</th><th class="r">Promedio del grupo</th><th>Evolución</th></tr></thead><tbody>${cats[c].sort().map(n=>{const ser=tSeries(pid,n);const a=ser[ser.length-1];if(!a)return '';const low=tLow(n,a.unit);const prev=ser.length>1?+ser[ser.length-2].value:null;const latest={};S.tests.filter(t=>t.test===n&&isNum(t.value)&&pl(t.player)).sort(byDateDesc).forEach(t=>{if(!latest[t.player])latest[t.player]=+t.value});const g=avg(Object.values(latest));
  return `<tr><td><b>${esc(n)}</b><div class="g-sub">${fdy(a.date)}${ser.length>1?' · '+ser.length+' marcas':''}</div></td><td class="r num"><b>${nf(+a.value)}</b> ${esc(a.unit||'')}</td><td>${bandPill(n,a.value)}</td><td class="r">${deltaHTML(+a.value,prev,low)}</td><td class="r num">${g!=null?nf(g):''}</td><td>${spark(ser.map(x=>+x.value),low,110,30)}</td></tr>`}).join('')}</tbody></table></div></div>`).join(''):'<p>Todavía no tiene mediciones.</p>')
 +(profileData(pid).length?`<div class="sh-sec"><h3>Respecto del plantel</h3>${profileHTML(pid)}</div>`:'')
 +(()=>{const sp=playerSpeed(pid,'ift');return sp?`<div class="sh-sec"><h3>Pasadas según su 30-15 IFT (${nf(sp.v)} km/h)</h3><p style="margin:0">${IFT_F.map(f=>`${f[0]} al ${f[1]}: <b>${rcRound(rcDist(sp.v,f[3],f[2],0))} m</b>`).join(' · ')}</p></div>`:''})()
 +`<p style="font-size:12px;color:var(--muted)">Niveles orientativos para fútbol amateur adulto. Cambio: diferencia con la marca anterior (verde si mejoró).</p>`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`);
}
function testsXls(){
 const L=S.tests.filter(t=>(!testFilter||t.test===testFilter)&&pl(t.player)).sort((a,b)=>a.date.localeCompare(b.date)||plName(a.player).localeCompare(plName(b.player)));const q=v=>{const x=String(v??'');return /[;"\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x};
 const csv='﻿'+[['Fecha','Jugador','Puesto','Prueba','Marca','Unidad','Nivel','Notas'],...L.map(t=>[fdy(t.date),plName(t.player),(pl(t.player)||{}).position||'',t.test,String(t.value).replace('.',','),t.unit||'',(tBand(t.test,t.value)||[''])[0],t.notes||''])].map(r=>r.map(q).join(';')).join('\r\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`tests-${today()}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}
}
/* ---------- lesiones ---------- */
const INJ_STEPS=[['medical','Alta médica'],['rehab','Completó la readaptación'],['nocontact','Entrenó con el grupo sin contacto'],['contact','Entrenó con el grupo con contacto'],['available','Disponible para jugar']];
const INJ_DID=['Kinesiología','Gimnasio','Campo','Descanso'];
let injView='lista';
const injDays=i=>{if(!i.date)return null;const end=i.status==='Alta'&&i.returned?i.returned:today();return Math.max(0,daysBetween(i.date,end))};
const zKey=z=>noAcc(z).split(/[^a-zñ]+/).filter(x=>x.length>2)[0]||'';
function injRelapse(i){if(!i.date)return null;return S.injuries.filter(o=>o.id!==i.id&&o.player===i.player&&o.returned&&o.returned<=i.date&&zKey(o.zone)===zKey(i.zone)&&daysBetween(o.returned,i.date)<=60).sort((a,b)=>b.returned.localeCompare(a.returned))[0]||null}
function seasonStart(){if(club.season&&club.season.start)return club.season.start;const ms=sortStart(S.mesos);return ms.length?ms[0].start:addDays(today(),-365)}
function injStatsData(){const from=seasonStart();const L=S.injuries.filter(i=>i.date&&i.date>=from&&pl(i.player));const grp=k=>{const m={};L.forEach(i=>{const key=(typeof k==='function'?k(i):i[k])||'Sin dato';(m[key]=m[key]||{n:0,d:0}).n++;m[key].d+=injDays(i)||0});return Object.entries(m).sort((a,b)=>b[1].d-a[1].d||b[1].n-a[1].n)};return {from,L,zone:grp(i=>(i.zone||'').trim()||'Sin dato'),kind:grp('kind'),ctx:grp('context'),month:grp(i=>i.date.slice(0,7)).sort((a,b)=>a[0].localeCompare(b[0])),days:L.reduce((a,i)=>a+(injDays(i)||0),0)}}
function injStepsHTML(i,small){const st=i.steps||{};const n=INJ_STEPS.filter(x=>st[x[0]]).length;return small?`<span class="inj-steps" title="${esc(INJ_STEPS.map(x=>(st[x[0]]?'✓ ':'○ ')+x[1]).join('\n'))}">${INJ_STEPS.map(x=>`<span class="isd ${st[x[0]]?'on':''}"></span>`).join('')}<span class="g-sub">${n}/5 para volver</span></span>`:''}
function vInjuries(){
 const h=`<div class="bar"><div><h2>Lesiones</h2><p>Seguimiento médico: días de baja, readaptación por fases, pasos para volver y estadísticas de la temporada.</p></div><div class="tools"><select class="flt" id="injFilter" aria-label="Filtrar lesiones"><option value="activas" ${injFilter==='activas'?'selected':''}>Activas y en readaptación</option><option value="todas" ${injFilter==='todas'?'selected':''}>Todas</option></select>${S.injuries.length?'<button class="btn" type="button" data-act="injxls">Excel</button><button class="btn" type="button" data-act="injpdf">PDF</button>':''}${addBtn('injuries','Lesión')}</div></div>`;
 const t=today();const act=S.injuries.filter(i=>i.status!=='Alta'&&pl(i.player));const st=injStatsData();const nextBack=act.filter(i=>i.eta&&i.eta>=t).sort((a,b)=>a.eta.localeCompare(b.eta))[0];
 let out=h+(S.injuries.length?`<div class="stats"><div class="stat"><div class="k">Lesionados hoy</div><div class="v ${act.filter(i=>i.status==='Activa').length?'warn':''}">${act.filter(i=>i.status==='Activa').length}</div><div class="s">activas</div></div><div class="stat"><div class="k">En readaptación</div><div class="v">${act.filter(i=>i.status==='En readaptación').length}</div><div class="s">${act.filter(i=>i.phase).map(i=>esc(plName(i.player).split(' ')[0])+' '+esc(i.phase.replace('Fase ','F'))).join(' · ')||'—'}</div></div><div class="stat"><div class="k">Días de baja</div><div class="v">${st.days}</div><div class="s">${st.L.length} lesiones desde el ${fd(st.from)}</div></div><div class="stat"><div class="k">Próxima vuelta</div><div class="v" style="font-size:20px">${nextBack?fd(nextBack.eta):'—'}</div><div class="s">${nextBack?esc(plName(nextBack.player)):'sin fecha estimada'}</div></div></div>`:'')+`<div class="seg2"><label><input type="radio" name="injview" value="lista" ${injView==='lista'?'checked':''}><span>Lista</span></label>${S.injuries.length?`<label><input type="radio" name="injview" value="stats" ${injView==='stats'?'checked':''}><span>Estadísticas de la temporada</span></label>`:''}<label><input type="radio" name="injview" value="prot" ${injView==='prot'?'checked':''}><span>Protocolos ante dolor${S.protocols.filter(x=>x.status==='act'||x.status==='seg').length?' ('+S.protocols.filter(x=>x.status==='act'||x.status==='seg').length+')':''}</span></label></div>`;
 if(injView==='prot')return out+protocolsHTML();
 if(injView==='stats'&&S.injuries.length)return out+injStatsHTML(st);
 const list=S.injuries.filter(i=>injFilter==='todas'||i.status!=='Alta').sort((a,b)=>(a.status==='Alta')-(b.status==='Alta')||byDateDesc(a,b));
 if(!list.length)return out+empty(S.injuries.length?'No hay lesionados':'Sin lesiones registradas',S.injuries.length?'Todo el plantel está disponible. Cambiá el filtro para ver el historial.':'Cuando un jugador se lesione, registrá zona, tipo y gravedad. Los días de baja se cuentan solos.','injuries','Registrar lesión');
 return out+`<div class="list">${list.map(i=>{const days=injDays(i);const cl=i.status==='Activa'?'warn':i.status==='Alta'?'ok':'amber';const rl=injRelapse(i);const lg=(i.log||[]).slice().sort((a,b)=>b.date.localeCompare(a.date))[0];const rr=i.rehab&&S.routines.find(r=>r.id===i.rehab);
  return `<div class="row r-std click" data-act="injview" data-id="${i.id}">${dateCell(i.date)}<div class="main"><div class="t">${esc(plName(i.player))}${rl?' <span class="pill warn">Recaída</span>':''}</div><div class="m"><span>${esc([i.zone,i.side&&i.side!=='No aplica'?i.side.toLowerCase():''].filter(Boolean).join(' '))}${i.kind?' · '+esc(i.kind):''}</span>${i.severity?`<span>${esc(i.severity)}</span>`:''}${i.context?`<span>En ${esc(i.context.toLowerCase())}</span>`:''}</div>
  <div class="m">${i.status!=='Alta'?injStepsHTML(i,1):''}${rr&&i.status!=='Alta'?`<span>Readaptación: ${esc(rr.name)}${i.phase?' · '+esc(i.phase):''}</span>`:''}${lg?`<span>Último parte ${fd(lg.date)}: dolor ${lg.pain}/10${lg.did&&lg.did.length?' · '+esc(lg.did.join(', ').toLowerCase()):''}</span>`:''}</div></div>
  <div class="side"><div class="figs"><span class="pill ${cl}"><span class="dot"></span>${esc(i.status||'Activa')}</span>${days!=null?`<div class="fig"><div class="n">${days}</div><div class="l">días</div></div>`:''}${i.status!=='Alta'&&i.eta?`<div class="fig"><div class="n">${fd(i.eta)}</div><div class="l">vuelta est.</div></div>`:''}</div>${rowActs('injuries',i.id)}</div></div>`}).join('')}</div>`;
}
function injStatsHTML(st){
 if(!st.L.length)return `<div class="empty"><strong>Sin lesiones esta temporada</strong><p>Se cuentan desde el ${fdy(st.from)} (inicio del primer mesociclo).</p></div>`;
 const tbl=(title,rows,lab=x=>x)=>{const mx=Math.max(...rows.map(r=>r[1].d),1);return `<div class="panel"><h3>${title}</h3><div class="body"><div class="istat">${rows.map(([k,v])=>`<div class="istat-r"><span>${esc(lab(k))}</span><span class="istat-b"><span style="width:${Math.max(4,Math.round(v.d/mx*100))}%"></span></span><span class="num">${v.n} · ${v.d} días</span></div>`).join('')}</div></div></div>`};
 const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
 return `<p class="g-note">Desde el ${fdy(st.from)}: ${st.L.length} lesiones y ${st.days} días de baja. Las barras muestran los días de baja; al lado, cuántas lesiones.</p><div class="istat-grid">${tbl('Por zona',st.zone)}${tbl('Por tipo',st.kind)}${tbl('Dónde ocurrió',st.ctx)}${tbl('Por mes',st.month,k=>{const [y,m]=k.split('-');return MES[+m-1]+' '+y.slice(2)})}</div>`;
}
/* detalle y seguimiento de una lesión */
function injBefore(i){
 const pid=i.player,end=addDays(i.date,-1),from=addDays(i.date,-14);const out=[];
 const r=acwr(pid,end);if(r.r!=null)out.push([r.r>1.5?'warn':r.r<0.8?'amber':'ok',`Carga de la semana previa: ${r.a.toLocaleString('es-AR')} (×${r.r.toFixed(2).replace('.',',')} su promedio)${r.r>1.5?' · había subido de golpe':''}`]);else out.push(['',r.a?`Carga de la semana previa: ${r.a.toLocaleString('es-AR')} (pocos datos para comparar)`:'Sin RPE individual cargado en esas semanas']);
 const W=S.checkins.filter(c=>c.kind==='well'&&c.player===pid&&c.date>=from&&c.date<=end);
 if(W.length){const av=W.reduce((a,c)=>a+wellTotal(c),0)/W.length;const b=wellBase(pid,from);const low=W.filter(c=>WELL.some(x=>+c[x[0]]<=2)).length;out.push([b!=null&&b-av>=2||low>=2?'amber':'ok',`Bienestar: promedio ${av.toFixed(1).replace('.',',')} de 20${b!=null?` (su promedio de antes: ${b.toFixed(1).replace('.',',')})`:''}${low?` · ${low} día${low>1?'s':''} con valores en 1–2`:''}`])}else out.push(['','No cargó bienestar en esas 2 semanas']);
 const pains=W.filter(c=>c.painZone);if(pains.length)out.push([pains.some(c=>zKey(c.painZone)===zKey(i.zone))?'warn':'amber',`Avisó dolor ${pains.length} ${plural(pains.length,'vez','veces')}: ${[...new Set(pains.map(c=>c.painZone))].join(', ')}`]);
 const ss=S.sessions.filter(x=>!x.cancel&&hasAtt(x)&&x.date>=from&&x.date<=end);const c=attStats(pid,ss);if(c.n)out.push([c.pct!=null&&c.pct<70?'amber':'ok',`Asistencia: ${c.pct??'–'} % (${c.n} sesiones)`]);
 const m=S.matches.filter(x=>x.date>=from&&x.date<=end).length;if(m)out.push(['',`${m} partido${m>1?'s':''} en esas 2 semanas`]);
 return out;
}
function injMsg(i,who){const p=pl(i.player)||{};const st=i.steps||{};const nx=INJ_STEPS.find(x=>!st[x[0]]);
 if(who==='player')return `Hola ${String(p.name||'').split(/\s+/)[0]}! Parte de tu lesión (${[i.zone,i.side&&i.side!=='No aplica'?i.side.toLowerCase():''].filter(Boolean).join(' ')}):\n- Estado: ${i.status}${i.phase?' · '+i.phase:''}\n${i.rehab?'- Tu rutina de readaptación está en tu link.\n':''}${nx?'- Próximo paso: '+nx[1].toLowerCase()+'\n':''}${i.eta?'- Vuelta estimada: '+dayLong(i.eta)+'\n':''}Ante cualquier dolor, avisá antes de seguir. ¡Fuerza!`;
 return `Parte de lesión · ${p.name||''}\n${[i.zone,i.side&&i.side!=='No aplica'?i.side.toLowerCase():'',i.kind?'('+i.kind.toLowerCase()+')':''].filter(Boolean).join(' ')}${i.severity?' · '+i.severity:''}\nEstado: ${i.status}${i.phase?' · '+i.phase:''} · ${injDays(i)} días\n${INJ_STEPS.map(x=>(st[x[0]]?'✓ ':'○ ')+x[1]).join('\n')}${i.eta?'\nVuelta estimada: '+dayLong(i.eta):''}${(()=>{const lg=(i.log||[]).slice().sort((a,b)=>b.date.localeCompare(a.date))[0];return lg?`\nÚltimo parte (${fd(lg.date)}): dolor ${lg.pain}/10${lg.did&&lg.did.length?', '+lg.did.join(', ').toLowerCase():''}${lg.note?'. '+lg.note:''}`:''})()}`;}
let INJ_OV=null;
function openInjury(id){
 const i=INJ_OV&&INJ_OV.id===id?INJ_OV:S.injuries.find(x=>x.id===id);if(!i)return;closeModal();const p=pl(i.player)||{name:'(sin jugador)'};const st=i.steps||{};const rl=injRelapse(i);const rr=i.rehab&&S.routines.find(r=>r.id===i.rehab);
 const log=(i.log||[]).slice().sort((a,b)=>b.date.localeCompare(a.date));const pains=log.slice().reverse().map(x=>+x.pain);
 const hist=S.injuries.filter(o=>o.player===i.player&&o.id!==i.id).sort(byDateDesc);
 openDoc(sheetHead('Parte de lesión')+`<h1 class="sh-title">${esc(p.name)}</h1>
 <div class="sh-meta">${[['Zona',[i.zone,i.side&&i.side!=='No aplica'?i.side.toLowerCase():''].filter(Boolean).join(' ')],['Tipo',i.kind],['Gravedad',i.severity],['Ocurrió',[fdy(i.date),i.context?'en '+i.context.toLowerCase():''].filter(Boolean).join(' ')],['Estado',i.status+(i.phase?' · '+i.phase:'')],['Días',String(injDays(i))],['Vuelta estimada',i.eta?fdy(i.eta):''],['Alta',i.returned?fdy(i.returned):''],['Readaptación',rr?rr.name:'']].filter(x=>x[1]).map(m=>`<div><div class="k">${m[0]}</div><div class="v">${esc(m[1])}</div></div>`).join('')}</div>
 ${rl?`<div class="sh-cx" style="border-color:var(--warn);color:var(--warn)"><b>Recaída</b>Tuvo una lesión en la misma zona con alta el ${fdy(rl.returned)} (${daysBetween(rl.returned,i.date)} días antes).<span>Conviene revisar la readaptación y los criterios de alta.</span></div>`:''}
 ${i.notes?`<div class="sh-sec"><h3>Diagnóstico y tratamiento</h3><div style="white-space:pre-wrap">${esc(i.notes)}</div></div>`:''}
 <div class="sh-sec"><h3>Pasos para volver</h3><div class="inj-check">${INJ_STEPS.map(x=>`<button type="button" class="inj-st ${st[x[0]]?'on':''}" data-act="injstep" data-id="${i.id}" data-k="${x[0]}"><span class="box">${st[x[0]]?'✓':''}</span><span>${x[1]}</span>${st[x[0]]?`<span class="g-sub">${fd(st[x[0]])}</span>`:''}</button>`).join('')}</div><p class="g-sub noprint" style="margin:6px 0 0">Al marcar “Disponible para jugar”, la lesión pasa a Alta con la fecha de hoy.</p></div>
 <div class="sh-sec"><h3>Seguimiento diario ${pains.length>1?spark(pains,true,120,28):''}</h3>
 <form class="inj-log noprint" id="injLogFrm" data-id="${i.id}" novalidate><input id="il_date" type="date" value="${today()}" max="${today()}" aria-label="Fecha"><label class="il-pain">Dolor <select id="il_pain">${Array.from({length:11},(_,k)=>`<option ${k===(log[0]?+log[0].pain:3)?'selected':''}>${k}</option>`).join('')}</select>/10</label><span class="g-days">${INJ_DID.map(d=>`<label><input type="checkbox" data-ildid value="${d}"><span>${d}</span></label>`).join('')}</span><select id="il_phase" aria-label="Fase"><option value="">Fase…</option>${['Fase 1','Fase 2','Fase 3','Fase 4','Fase 5'].map(f=>`<option ${i.phase===f?'selected':''}>${f}</option>`).join('')}</select><input id="il_note" maxlength="200" placeholder="Nota (opcional)"><button class="btn primary sm" type="submit">Agregar</button></form>
 ${log.length?`<div class="tablewrap sh-table"><table><thead><tr><th>Fecha</th><th class="r">Dolor</th><th>Qué hizo</th><th>Fase</th><th>Nota</th><th class="noprint"></th></tr></thead><tbody>${log.map(x=>`<tr><td class="num">${DOW[parse(x.date).getDay()]} ${fd(x.date)}</td><td class="r"><span class="wv ${+x.pain>=6?'lo':+x.pain<=2?'hi':''}">${x.pain}</span></td><td>${esc((x.did||[]).join(', '))}</td><td>${esc(x.phase||'')}</td><td style="white-space:normal">${esc(x.note||'')}</td><td class="noprint"><button class="linkbtn" type="button" data-act="injlogdel" data-id="${i.id}" data-k="${esc(x.k)}">Borrar</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="g-sub" style="margin:6px 0 0">Todavía no hay partes diarios.</p>'}</div>
 ${i.date?`<div class="sh-sec"><h3>Las 2 semanas antes de la lesión</h3><div class="inj-before">${injBefore(i).map(([c,t])=>`<div><span class="pill ${c}" style="min-width:12px">&nbsp;</span> ${esc(t)}</div>`).join('')}</div></div>`:''}
 ${hist.length?`<div class="sh-sec"><h3>Otras lesiones de ${esc(p.name.split(' ')[0])}</h3><ul>${hist.map(o=>`<li>${fdy(o.date)} · ${esc(o.zone||'')} ${o.kind?'('+esc(o.kind.toLowerCase())+')':''} · ${injDays(o)} días${o.status!=='Alta'?' · '+esc(o.status):''}</li>`).join('')}</ul></div>`:''}`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="injmsg" data-id="${i.id}">Mandar parte</button><button class="btn" type="button" data-act="print">PDF</button><button class="btn" type="button" data-act="edit" data-col="injuries" data-id="${i.id}">Editar</button></div></div>`);
}
function saveInj(i,patch,msg){const body={...i,...patch,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;INJ_OV={...body,id:i.id};setDoc(doc(db,'injuries',i.id),body).catch(err=>toast(errMsg(err)));if(msg)toast(msg);openInjury(i.id);setTimeout(()=>{INJ_OV=null},1500)}
function injStep(id,k){const i=(INJ_OV&&INJ_OV.id===id?INJ_OV:S.injuries.find(x=>x.id===id));if(!i)return;const st={...(i.steps||{})};if(st[k])delete st[k];else st[k]=today();const patch={steps:st};
 if(k==='available'&&st[k]){patch.status='Alta';patch.returned=i.returned||today();patch.phase=''}else if(k==='available'&&i.status==='Alta'){patch.status='En readaptación';patch.returned=''}
 else if(st.medical&&i.status==='Activa')patch.status='En readaptación';
 saveInj(i,patch,k==='available'&&st[k]?'Alta: el jugador vuelve a estar disponible':'')}
function injLogAdd(f){const i=(INJ_OV&&INJ_OV.id===f.dataset.id?INJ_OV:S.injuries.find(x=>x.id===f.dataset.id));if(!i)return;
 const e={k:randId(6),date:$('#il_date').value||today(),pain:+$('#il_pain').value,did:[...document.querySelectorAll('[data-ildid]:checked')].map(c=>c.value),phase:$('#il_phase').value,note:$('#il_note').value.trim().slice(0,200)};
 const patch={log:[...(i.log||[]),e]};if(e.phase&&e.phase!==i.phase)patch.phase=e.phase;saveInj(i,patch,'Parte agregado')}
function injLogDel(id,k){const i=(INJ_OV&&INJ_OV.id===id?INJ_OV:S.injuries.find(x=>x.id===id));if(!i)return;saveInj(i,{log:(i.log||[]).filter(x=>x.k!==k)},'Parte borrado')}
function openInjMsg(id){const i=S.injuries.find(x=>x.id===id)||INJ_OV;if(!i)return;closeDoc();const p=pl(i.player)||{};const ph=waPhone(p.phone);
 $('#mTitle').textContent='Mandar parte';
 $('#mBody').innerHTML=`<div class="form"><div class="msg-box"><div class="msg-h"><b>Para el cuerpo técnico</b></div><textarea id="wa_staff" rows="9">${esc(injMsg(i,'staff'))}</textarea><a class="btn primary" id="waStaff" href="${waHref(injMsg(i,'staff'))}" target="_blank" rel="noopener">Enviar por WhatsApp</a></div>
 <div class="msg-box"><div class="msg-h"><b>Para ${esc(p.name||'el jugador')}</b>${ph?'':'<span class="g-sub">Sin celular cargado en Plantel: elegís el contacto en WhatsApp.</span>'}</div><textarea id="wa_util" rows="7">${esc(injMsg(i,'player'))}</textarea><input id="util_ph" type="hidden" value="${esc(ph)}"><a class="btn" id="waUtil" href="${waHref(injMsg(i,'player'),ph)}" target="_blank" rel="noopener">Enviar al jugador</a></div><div class="formacts"><button type="button" class="btn" data-act="close">Listo</button></div></div>`;showModal()}
function injXls(){const L=S.injuries.filter(i=>pl(i.player)).sort((a,b)=>(a.date||'').localeCompare(b.date||''));const q=v=>{const x=String(v??'');return /[;"\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x};
 const csv='﻿'+[['Fecha','Jugador','Zona','Lado','Tipo','Gravedad','Ocurrió en','Estado','Fase','Días de baja','Vuelta estimada','Alta','Recaída','Rutina de readaptación','Notas'],...L.map(i=>[fdy(i.date),plName(i.player),i.zone||'',i.side||'',i.kind||'',i.severity||'',i.context||'',i.status||'',i.phase||'',injDays(i)??'',i.eta?fdy(i.eta):'',i.returned?fdy(i.returned):'',injRelapse(i)?'Sí':'',(S.routines.find(r=>r.id===i.rehab)||{}).name||'',i.notes||''])].map(r=>r.map(q).join(';')).join('\r\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`lesiones-${today()}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}}
function injPdf(){const st=injStatsData();const L=S.injuries.filter(i=>pl(i.player)&&i.date>=st.from).sort((a,b)=>a.date.localeCompare(b.date));
 openDoc(sheetHead('Registro de lesiones')+`<p style="margin:0;font-size:13px;color:var(--muted)">Desde el ${fdy(st.from)} · ${L.length} lesiones · ${st.days} días de baja</p><div class="tablewrap sh-table"><table><thead><tr><th>Fecha</th><th>Jugador</th><th>Zona</th><th>Tipo</th><th>Gravedad</th><th>Ocurrió</th><th class="r">Días</th><th>Estado</th></tr></thead><tbody>${L.map(i=>`<tr><td class="num">${fdy(i.date)}</td><td>${esc(plName(i.player))}${injRelapse(i)?' (recaída)':''}</td><td>${esc([i.zone,i.side&&i.side!=='No aplica'?i.side.toLowerCase():''].filter(Boolean).join(' '))}</td><td>${esc(i.kind||'')}</td><td>${esc((i.severity||'').replace(/ \(.*/,''))}</td><td>${esc(i.context||'')}</td><td class="r num">${injDays(i)??''}</td><td>${esc(i.status||'')}</td></tr>`).join('')}</tbody></table></div>`+injStatsHTML(st),
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`)}
let rutF='todas',rutQ='',rutCat='';
function rCard(r){const ex=rEx(r);const asg=(r.assigned||[]).filter(pl);const wkr=isGym(r)?routineWeek(r):null;const used=S.sessions.filter(s=>s.routine===r.id&&!s.cancel).length;const due=rDue(r);const PH=rPhases(r);const inj=activeInj().filter(i=>i.rehab===r.id);
 return `<article class="rcard"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span>${isGym(r)?'<span class="pill">Gimnasio</span> ':'<span class="pill">Campo</span> '}${r.category?`<span class="pill acc">${esc(r.category)}</span>`:''}</span>${isNum(r.duration)?`<span class="mono" style="color:var(--muted)">${+r.duration} min</span>`:''}</div>
  <h4>${esc(r.name)}</h4>${r.target?`<div style="font-size:13px;color:var(--muted)">Para: ${esc(r.target)}</div>`:''}${wkr?`<div style="font-size:13px"><span class="pill">${wkr.before?'Empieza el '+fd(r.start):'Semana '+(wkr.i+1)+' de '+wkr.W.length}</span></div>`:''}
  ${due?`<div style="font-size:13px"><span class="pill ${due.late?'amber':due.last?'ok':''}">${esc(r.freq)} por semana · ${due.last?(due.d===0?'hoy':'última vez hace '+due.d+' día'+(due.d>1?'s':'')):'sin usar todavía'}</span></div>`:''}
  ${PH.length?`<div style="font-size:13px;color:var(--muted)">${PH.length} fases${inj.length?` · ${inj.map(i=>esc(plName(i.player))+(i.phase?' ('+esc(i.phase)+')':'')).join(', ')}`:''}</div>`:''}
  <ol>${ex.slice(0,8).map(x=>`<li>${esc(x.name)} <span class="mono" style="color:var(--muted);font-size:12px">${esc([x.sets&&x.reps?x.sets+'×'+x.reps:(x.sets||x.reps||''),x.load].filter(Boolean).join(' · '))}</span></li>`).join('')}${ex.length>8?`<li style="list-style:none;color:var(--muted)">y ${ex.length-8} más</li>`:''}</ol>
  ${asg.length||used?`<div style="font-size:12px;color:var(--muted)">${[asg.length?`La reciben ${asg.length} jugador${asg.length>1?'es':''}`:'',used?`Usada en ${used} sesión${used>1?'es':''}`:''].filter(Boolean).join(' · ')}</div>`:''}
  <div class="tools"><button class="btn sm primary" type="button" data-act="share" data-id="${r.id}">Enviar</button><button class="btn sm" type="button" data-act="rsheet" data-id="${r.id}">Ver / PDF</button><button class="btn sm ghost" type="button" data-act="rdup" data-id="${r.id}">Duplicar</button></div>
  <div class="foot"><span>${esc(pname(r.editBy||r.by))}</span>${rowActs(isGym(r)?'gymroutines':'routines',r.id)}</div></article>`}
function vRoutines(){
 const h=`<div class="bar"><div><h2>Rutinas</h2><p>Las de campo (activación, prevención, readaptación) y las de gimnasio, en un solo lugar. El seguimiento de lo que hace cada jugador en el gimnasio está en la pestaña Gimnasio.</p></div><div class="tools"><button class="btn" type="button" data-act="gymguide">Rutinas de la guía</button>${addBtn('routines','Rutina de campo')}${addBtn('gymroutines','Rutina de gimnasio')}</div></div>`;
 if(!S.routines.length)return h+`<div class="empty"><strong>Sin rutinas</strong><p>Guardá las rutinas de activación, prevención, readaptación y gimnasio para reutilizarlas, vincularlas a las sesiones y mandárselas a los jugadores. Podés empezar copiando las de la guía.</p><div class="tools" style="justify-content:center"><button class="btn primary" type="button" data-act="gymguide">Rutinas de la guía</button>${addBtn('routines','Rutina de campo')}</div></div>`;
 const cats=[...new Set(S.routines.map(r=>r.category).filter(Boolean))].sort();const q=noAcc(rutQ).trim();
 const L=S.routines.filter(r=>(rutF==='todas'||(rutF==='gym')===isGym(r))&&(!rutCat||r.category===rutCat)&&(!q||noAcc(r.name+' '+(r.target||'')+' '+rEx(r).map(x=>x.name).join(' ')).includes(q))).sort((a,b)=>isGym(a)-isGym(b)||(a.category||'').localeCompare(b.category||'')||(a.name||'').localeCompare(b.name||''));
 const late=S.routines.map(r=>({r,d:rDue(r)})).filter(x=>x.d&&x.d.late);
 return h+`<div class="pl-ctl lib-ctl"><div class="seg2"><label><input type="radio" name="rutf" value="todas" ${rutF==='todas'?'checked':''}><span>Todas</span></label><label><input type="radio" name="rutf" value="campo" ${rutF==='campo'?'checked':''}><span>Campo</span></label><label><input type="radio" name="rutf" value="gym" ${rutF==='gym'?'checked':''}><span>Gimnasio</span></label></div><input class="flt" id="rutQ" type="search" placeholder="Buscar rutina o ejercicio" value="${esc(rutQ)}" autocomplete="off" aria-label="Buscar rutina"><select class="flt" id="rutCat" aria-label="Categoría"><option value="">Todas las categorías</option>${cats.map(c=>`<option ${rutCat===c?'selected':''}>${esc(c)}</option>`).join('')}</select></div>
 ${late.length?`<div class="banner">Hace rato que no se hacen: ${late.map(x=>`<b>${esc(x.r.name)}</b> (${x.d.last?'hace '+x.d.d+' días':'nunca'})`).join(', ')}. Se cuentan las sesiones que tienen la rutina vinculada.</div>`:''}
 <div id="rutList">${L.length?`<div class="grid-cards">${L.map(rCard).join('')}</div>`:`<div class="empty"><strong>No hay rutinas con esos filtros</strong></div>`}</div>`;
}
/* ---------- partidos ---------- */
let mView='lista',MS=null;
const SP=[['corner','Córner'],['fk','Tiro libre'],['pen','Penal'],['throw','Lateral']];
const SUB_WHY=['Táctico','Cansancio','Lesión','Molestia','Tarjeta'];
const yLimit=()=>+(club.yellowLimit||5);
const hasRes=m=>isNum(m.gf)&&isNum(m.ga);
const mRes=m=>!hasRes(m)?null:+m.gf>+m.ga?['G','Ganado','ok']:+m.gf===+m.ga?['E','Empate','amber']:['P','Perdido','warn'];
const seasonMatches=()=>S.matches.filter(m=>m.date>=seasonStart()).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||''));
const nextMatchAfter=d=>sortStart(S.matches.map(m=>({...m,start:m.date}))).find(m=>m.date>d);
const sheetOf=(m,pid)=>m.sheet&&m.sheet[pid]||null;
const sent=x=>x&&(x.r||+x.y>=2);
function suspInfo(pid){const L=seasonMatches().filter(m=>m.date<=today()&&m.sheet);let acc=0,ev=null;
 L.forEach(m=>{const x=sheetOf(m,pid);if(!x)return;if(sent(x)){ev={m,why:+x.y>=2?'doble amarilla':'roja'}}else if(+x.y>0){acc+=+x.y;if(acc%yLimit()===0)ev={m,why:`${yLimit()} amarillas`}}});
 const lastPlayed=L[L.length-1];return {acc,mod:acc%yLimit(),near:acc%yLimit()===yLimit()-1,susp:ev&&lastPlayed&&ev.m.id===lastPlayed.id?ev:null}}
function pStats(pid,L){const r={pj:0,tit:0,min:0,g:0,a:0,y:0,rd:0};L.forEach(m=>{const x=sheetOf(m,pid);if(!x)return;if(+x.min>0||x.st==='T'){r.pj++;if(x.st==='T')r.tit++}r.min+=+x.min||0;r.g+=+x.g||0;r.a+=+x.a||0;r.y+=Math.min(+x.y||0,2);if(sent(x))r.rd++});return r}
function matchMinutes(){const dur=+MS.dur||90;const out={};Object.entries(MS.rows).forEach(([pid,x])=>{let st=x.st==='T'?0:null;const si=MS.subs.find(z=>z.in===pid&&isNum(z.min));if(st==null&&si)st=+si.min;if(st==null){out[pid]=0;return}const so=MS.subs.find(z=>z.out===pid&&isNum(z.min));const end=so?+so.min:dur;out[pid]=Math.max(0,Math.min(dur,end)-st)});return out}
function vMatches(){
 let h=`<div class="bar"><div><h2>Partidos</h2><p>Fixture, convocatoria, planilla de cada jugador y estadísticas de la temporada.</p></div><div class="tools">${S.matches.length?'<button class="btn" type="button" data-act="mxls">Excel</button><button class="btn" type="button" data-act="mpdf">PDF</button>':''}${addBtn('matches','Partido')}</div></div>`;
 if(!S.matches.length)return h+empty('Sin partidos','Cargá el fixture con rival y fecha. Después del partido completá la planilla: titulares, minutos, goles, tarjetas y cambios.','matches','Cargar partido');
 const t=today();const L=seasonMatches();const played=L.filter(hasRes);const w=played.filter(m=>mRes(m)[0]==='G').length,d=played.filter(m=>mRes(m)[0]==='E').length,l=played.length-w-d;
 const gf=played.reduce((a,m)=>a+ +m.gf,0),ga=played.reduce((a,m)=>a+ +m.ga,0);const streak=played.slice(-5).map(m=>`<span class="rs ${mRes(m)[2]}">${mRes(m)[0]}</span>`).join('');
 if(played.length)h+=`<div class="stats"><div class="stat"><div class="k">Puntos</div><div class="v">${w*3+d}</div><div class="s">${played.length} jugados · ${Math.round((w*3+d)/(played.length*3)*100)} %</div></div><div class="stat"><div class="k">G · E · P</div><div class="v">${w}·${d}·${l}</div><div class="s racha">${streak}</div></div><div class="stat"><div class="k">Goles</div><div class="v">${gf}:${ga}</div><div class="s">diferencia ${gf-ga>0?'+':''}${gf-ga}</div></div><div class="stat"><div class="k">Local · Visitante</div><div class="v" style="font-size:20px">${['Local','Visitante'].map(v=>{const P=played.filter(m=>m.venue===v);return P.reduce((a,m)=>a+(mRes(m)[0]==='G'?3:mRes(m)[0]==='E'?1:0),0)+'/'+P.length*3}).join(' · ')}</div><div class="s">puntos / posibles</div></div></div>`;
 h+=`<div class="seg2"><label><input type="radio" name="mview" value="lista" ${mView==='lista'?'checked':''}><span>Fixture</span></label><label><input type="radio" name="mview" value="jug" ${mView==='jug'?'checked':''}><span>Jugadores</span></label><label><input type="radio" name="mview" value="pp" ${mView==='pp'?'checked':''}><span>Pelota parada</span></label><label><input type="radio" name="mview" value="disp" ${mView==='disp'?'checked':''}><span>Disponibilidad</span></label><label><input type="radio" name="mview" value="goles" ${mView==='goles'?'checked':''}><span>Goles</span></label><label><input type="radio" name="mview" value="grilla" ${mView==='grilla'?'checked':''}><span>Grilla</span></label><label><input type="radio" name="mview" value="sanc" ${mView==='sanc'?'checked':''}><span>Sanciones${S.sanctions.some(x=>sancInfo(x).st!=='Cumplida')?' ·':''}</span></label></div>`;
 if(mView==='disp')return h+availHTML();
 if(mView==='goles')return h+(goalsSummaryHTML(L)||`<div class="empty"><strong>Sin resultados cargados</strong><p>Cuando cargues el resultado de los partidos, acá ves goles a favor y en contra, cómo vinieron y en qué momento del partido.</p></div>`);
 if(mView==='grilla')return h+gridHTML(L);
 if(mView==='sanc')return h+sanctionsHTML();
 if(mView==='jug')return h+mPlayersHTML(L);
 if(mView==='pp')return h+mSetPiecesHTML(played);
 const next=[...S.matches].filter(m=>!hasRes(m)&&m.date>=t).sort((a,b)=>a.date.localeCompare(b.date));const past=[...S.matches].filter(m=>!(!hasRes(m)&&m.date>=t)).sort(byDateDesc);
 const row=m=>{const r=mRes(m)||(m.date>=t?['','Próximo','acc']:['','Sin resultado','']);const nS=Object.values(m.sheet||{}).filter(x=>+x.min>0).length;const sc=Array.isArray(m.squad)?m.squad.filter(pl).length:0;
  return `<div class="row r-std click" data-act="mview" data-id="${m.id}">${dateCell(m.date)}<div class="main"><div class="t">vs ${esc(m.rival)}</div><div class="m">${m.venue?`<span>${esc(m.venue)}</span>`:''}${m.competition?`<span>${esc(m.competition)}</span>`:''}${m.time?`<span class="mono">${esc(m.time)} h</span>`:''}${sc?`<span>${sc} convocados</span>`:''}${nS?`<span>Planilla: ${nS} jugaron</span>`:hasRes(m)?'<span style="color:var(--amber)">Falta la planilla</span>':''}${rivalNote(m.rival)?'<span>Hay notas del rival</span>':''}${hasLineup(m)?`<span>${esc(m.formation||'')}</span>`:''}${(m.tags||[]).length?`<span>${m.tags.length} marcas de video</span>`:ytEmbed(m.video)?'<span>Con video</span>':''}</div></div>
  <div class="side"><div class="figs">${hasRes(m)?`<span class="score">${+m.gf} – ${+m.ga}</span>`:''}<span class="pill ${r[2]}">${r[1]}</span></div><div class="acts">${m.date>=t&&!hasRes(m)?`<button class="btn ghost sm" type="button" data-act="mconv" data-id="${m.id}">Convocatoria</button>`:''}<button class="btn ghost sm" type="button" data-act="mtsheet" data-id="${m.id}">Planilla</button></div>${rowActs('matches',m.id)}</div></div>`};
 const lim=yLimit();
 return h+`<div class="pl-ctl"><label class="g-sub" for="yLimit">Amarillas para suspensión</label><select class="flt" id="yLimit" style="max-width:90px">${[3,4,5,6].map(n=>`<option ${lim===n?'selected':''}>${n}</option>`).join('')}</select></div>`
  +(next.length?`<div class="panel"><h3>Próximos <small>${next.length}</small></h3><div class="list" style="border:0;border-radius:0 0 12px 12px">${next.map(row).join('')}</div></div>`:'')
  +(past.length?`<div class="panel"><h3>Jugados <small>${past.length}</small></h3><div class="list" style="border:0;border-radius:0 0 12px 12px">${past.map(row).join('')}</div></div>`:'');
}
function mPlayersHTML(L){
 const rows=sortedPlayers().map(p=>({p,s:pStats(p.id,L),y:suspInfo(p.id)})).filter(r=>r.s.pj||r.s.y||r.s.rd);
 if(!rows.length)return `<div class="empty"><strong>Todavía no hay planillas</strong><p>Abrí un partido jugado y tocá <b>Planilla</b> para cargar titulares, minutos, goles, asistencias, tarjetas y cambios.</p></div>`;
 const sorted=[...rows].sort((a,b)=>b.s.min-a.s.min);const top=k=>[...rows].filter(r=>r.s[k]).sort((a,b)=>b.s[k]-a.s[k]).slice(0,3);
 return `<div class="stats"><div class="stat"><div class="k">Goleadores</div><div class="s" style="font-size:14px">${top('g').map(r=>`${esc(r.p.name)} <b>${r.s.g}</b>`).join('<br>')||'—'}</div></div><div class="stat"><div class="k">Asistencias</div><div class="s" style="font-size:14px">${top('a').map(r=>`${esc(r.p.name)} <b>${r.s.a}</b>`).join('<br>')||'—'}</div></div><div class="stat"><div class="k">Más minutos</div><div class="s" style="font-size:14px">${sorted.slice(0,3).map(r=>`${esc(r.p.name)} <b>${r.s.min}'</b>`).join('<br>')}</div></div></div>
 <div class="tablewrap"><table><thead><tr><th>Jugador</th><th class="r">PJ</th><th class="r">Tit.</th><th class="r">Min</th><th class="r">Goles</th><th class="r">Asist.</th><th class="r">Amar.</th><th class="r">Rojas</th><th>Tarjetas</th></tr></thead><tbody>${sorted.map(r=>`<tr class="click" data-act="player" data-id="${r.p.id}"><td>${esc(r.p.name)}</td><td class="r num">${r.s.pj}</td><td class="r num">${r.s.tit}</td><td class="r num">${r.s.min}</td><td class="r num">${r.s.g||''}</td><td class="r num">${r.s.a||''}</td><td class="r num">${r.s.y||''}</td><td class="r num">${r.s.rd||''}</td><td>${r.y.susp?`<span class="pill warn">Suspendido (${esc(r.y.susp.why)})</span>`:r.y.near?`<span class="pill amber">${r.y.mod} amarillas: una más y se pierde un partido</span>`:''}</td></tr>`).join('')}</tbody></table></div>`;
}
function mSetPiecesHTML(played){
 const tot=k=>SP.map(([c,l])=>[l,played.reduce((a,m)=>a+(+((m[k]||{})[c])||0),0)]);const F=tot('spF'),A=tot('spA');const sf=F.reduce((a,x)=>a+x[1],0),sa=A.reduce((a,x)=>a+x[1],0);
 const gf=played.reduce((a,m)=>a+ +m.gf,0),ga=played.reduce((a,m)=>a+ +m.ga,0);
 return `<div class="stats"><div class="stat"><div class="k">A favor de pelota parada</div><div class="v">${sf}</div><div class="s">${gf?Math.round(sf/gf*100):0} % de los goles a favor</div></div><div class="stat"><div class="k">En contra de pelota parada</div><div class="v ${sa?'warn':''}">${sa}</div><div class="s">${ga?Math.round(sa/ga*100):0} % de los goles en contra</div></div></div>
 <div class="tablewrap"><table><thead><tr><th>Tipo</th><th class="r">A favor</th><th class="r">En contra</th></tr></thead><tbody>${SP.map((x,i)=>`<tr><td>${x[1]}</td><td class="r num">${F[i][1]}</td><td class="r num">${A[i][1]}</td></tr>`).join('')}</tbody></table></div><p class="g-note">Se carga en la planilla de cada partido.</p>`;
}
/* notas del rival */
const rKey=r=>noAcc(r).trim();
const rivalNote=r=>(club.rivals||{})[rKey(r)]||null;
function openRivalNote(mid){const m=S.matches.find(x=>x.id===mid);if(!m)return;closeDoc();const n=rivalNote(m.rival);
 $('#mTitle').textContent='Notas sobre '+m.rival;
 $('#mBody').innerHTML=`<form class="form" id="rvFrm" data-id="${mid}" novalidate><div class="fld full"><label for="rv_txt">Sistema, jugadores clave, pelota parada, cancha…</label><textarea id="rv_txt" rows="8" placeholder="Ej: 4-4-2, presionan alto. El 9 cabecea bien en los córners. Cancha chica.">${esc(n?n.txt:'')}</textarea><span class="hint">Quedan guardadas para todos los partidos contra este rival.</span></div><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;showModal()}
function saveRivalNote(f){const m=S.matches.find(x=>x.id===f.dataset.id);if(!m)return;const txt=$('#rv_txt').value.trim();const rv={...(club.rivals||{})};if(txt)rv[rKey(m.rival)]={txt,by:me.uid,at:new Date().toISOString()};else delete rv[rKey(m.rival)];club={...club,rivals:rv};setDoc(doc(db,'config','club'),{...club}).catch(err=>toast(errMsg(err)));closeModal();toast('Notas guardadas');openMatch(m.id)}
/* ficha del partido */
function openMatch(id){
 const m=S.matches.find(x=>x.id===id);if(!m)return;closeModal();const r=mRes(m);const sh=m.sheet||{};const ps=Object.keys(sh).map(pl).filter(Boolean);
 const tit=ps.filter(p=>sh[p.id].st==='T').sort((a,b)=>lineOf(a)-lineOf(b));const sup=ps.filter(p=>sh[p.id].st==='S');
 const prev=S.matches.filter(x=>x.id!==m.id&&rKey(x.rival)===rKey(m.rival)&&hasRes(x)).sort(byDateDesc);const rn=rivalNote(m.rival);
 const comp=ps.filter(p=>(+sh[p.id].min||0)<45).concat((Array.isArray(m.squad)?m.squad:[]).map(pl).filter(p=>p&&!sh[p.id]));
 const gl=ps.filter(p=>+sh[p.id].g>0),as=ps.filter(p=>+sh[p.id].a>0),cards=ps.filter(p=>+sh[p.id].y>0||sh[p.id].r);
 openDoc(sheetHead('Partido')+`<h1 class="sh-title">vs ${esc(m.rival)} ${hasRes(m)?`<span class="score">${+m.gf} – ${+m.ga}</span>`:''}</h1>
 <div class="sh-meta">${[['Fecha',longDate(m.date)+(m.time?' · '+m.time+' h':'')],['Condición',m.venue],['Competencia',m.competition],['Resultado',r?r[1]:''],['Citación',m.meet?m.meet+' h':''],['Lugar',m.place],['RPE del partido',isNum(m.rpe)?String(m.rpe):'']].filter(x=>x[1]).map(x=>`<div><div class="k">${x[0]}</div><div class="v">${esc(x[1])}</div></div>`).join('')}</div>
 ${tit.length?`<div class="sh-cols"><div class="sh-sec"><h3>Titulares</h3><ol class="sh-rut">${tit.map(p=>`<li>${esc(p.name)} <span class="g-sub">${sh[p.id].min}'</span></li>`).join('')}</ol></div><div class="sh-sec"><h3>Suplentes</h3><ul class="sh-rut">${sup.map(p=>`<li>${esc(p.name)} <span class="g-sub">${+sh[p.id].min?sh[p.id].min+"'":'no entró'}</span></li>`).join('')||'<li>—</li>'}</ul></div></div>`:`<div class="sh-sec noprint"><p>Todavía no se cargó la planilla. <button class="btn sm primary" type="button" data-act="mtsheet" data-id="${m.id}">Cargar planilla</button></p></div>`}
 ${(m.subs||[]).length?`<div class="sh-sec"><h3>Cambios</h3><ul class="sh-rut">${m.subs.map(z=>`<li><b>${esc(z.min)}'</b> sale ${esc(plName(z.out))}, entra ${esc(plName(z.in))}${z.why?` <span class="g-sub">(${esc(z.why.toLowerCase())})</span>`:''}</li>`).join('')}</ul></div>`:''}
 ${gl.length||as.length||cards.length?`<div class="sh-sec"><h3>Goles, asistencias y tarjetas</h3><ul class="sh-rut">${gl.map(p=>`<li>⚽ ${esc(p.name)}${+sh[p.id].g>1?' ×'+sh[p.id].g:''}</li>`).join('')}${as.map(p=>`<li>🅰 ${esc(p.name)}${+sh[p.id].a>1?' ×'+sh[p.id].a:''}</li>`).join('')}${cards.map(p=>`<li>${sent(sh[p.id])?'🟥':'🟨'} ${esc(p.name)}${+sh[p.id].y>=2?' (doble amarilla)':''}</li>`).join('')}</ul></div>`:''}
 ${m.spF||m.spA?`<div class="sh-sec"><h3>Pelota parada</h3><p style="margin:0">A favor: ${SP.filter(x=>+((m.spF||{})[x[0]])).map(x=>x[1].toLowerCase()+' '+m.spF[x[0]]).join(', ')||'ninguno'} · En contra: ${SP.filter(x=>+((m.spA||{})[x[0]])).map(x=>x[1].toLowerCase()+' '+m.spA[x[0]]).join(', ')||'ninguno'}</p></div>`:''}
 ${hasRes(m)&&comp.length?`<div class="sh-sec"><h3>Compensatorio en MD+1</h3><p style="margin:0">${comp.map(p=>esc(p.name)+' <span class="g-sub">('+(sh[p.id]?(+sh[p.id].min||0)+"'":'no jugó')+')</span>').join(', ')}</p><p class="g-sub" style="margin:4px 0 0">Jugaron menos de 45 minutos o no entraron.</p></div>`:''}
 <div class="sh-sec"><h3>Sobre ${esc(m.rival)} <button class="btn ghost sm noprint" type="button" data-act="rival" data-id="${m.id}">${rn?'Editar':'+ Notas'}</button></h3>${rn?`<div style="white-space:pre-wrap">${esc(rn.txt)}</div>`:'<p class="g-sub" style="margin:0">Sin notas todavía.</p>'}${prev.length?`<p style="margin:8px 0 0;font-size:14px"><b>Antes:</b> ${prev.map(x=>`${fdy(x.date)} ${+x.gf}–${+x.ga} (${mRes(x)[1].toLowerCase()})`).join(' · ')}</p>`:''}</div>
 ${m.notes?`<div class="sh-sec"><h3>Notas del partido</h3><div style="white-space:pre-wrap">${esc(m.notes)}</div></div>`:''}
 ${hasLineup(m)?`<div class="sh-sec"><h3>Formación · ${esc(m.formation||'')} <span class="noprint"><button class="btn ghost sm" type="button" data-act="lineup" data-id="${m.id}">Editar</button> <button class="btn ghost sm" type="button" data-act="luimg" data-id="${m.id}">Imagen para WhatsApp</button></span></h3><div class="lu-doc">${lineupSVG(m,FORMS[m.formation]?m.formation:'4-4-2',m.lineup)}</div></div>`:(m.date>=today()||!hasRes(m))?`<div class="sh-sec noprint"><h3>Formación</h3><p style="margin:0" class="g-sub">Elegí el sistema y ubicá a los convocados en la cancha. Se puede mandar como imagen y completa los titulares de la planilla. <button class="btn sm" type="button" data-act="lineup" data-id="${m.id}">Armar la formación</button></p></div>`:''}
 ${matchGoalsHTML(m)}${matchVideoHTML(m)}`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="mtsheet" data-id="${m.id}">Planilla</button><button class="btn" type="button" data-act="mconv" data-id="${m.id}">Convocatoria</button><button class="btn" type="button" data-act="lineup" data-id="${m.id}">Formación</button><button class="btn" type="button" data-act="print">PDF</button><button class="btn" type="button" data-act="edit" data-col="matches" data-id="${m.id}">Editar</button></div></div>`);
 ytAttach();
}
/* convocatoria */
function convText(m){const ps=(Array.isArray(m.squad)?m.squad:[]).map(pl).filter(Boolean).sort((a,b)=>lineOf(a)-lineOf(b)||(a.name||'').localeCompare(b.name||''));const meet=m.meet||(m.time?hm(m.time,90):'');
 const by={};ps.forEach(p=>{(by[lineOf(p)]=by[lineOf(p)]||[]).push(p)});
 return [`Convocados vs ${m.rival} · ${dayLong(m.date)}${m.time?' · '+m.time+' h':''}${m.competition?' · '+m.competition:''}`,meet?`Citación: ${meet} h${m.place?' en '+m.place:''}`:(m.place?'Lugar: '+m.place:''),'',...Object.keys(by).sort().map(k=>`${LINES[k]}: ${by[k].map(p=>p.name).join(', ')}`),'',`Llevar: ${m.bring||'ropa de juego, canilleras y documento'}.`,'Si no podés estar, avisá cuanto antes.'].filter((x,i,a)=>x!==''||a[i-1]!=='').join('\n')}
function openConv(id){const m=S.matches.find(x=>x.id===id);if(!m)return;closeDoc();const n=(Array.isArray(m.squad)?m.squad:[]).filter(pl).length;
 $('#mTitle').textContent='Convocatoria';
 if(!n){$('#mBody').innerHTML=`<p style="margin:0">Primero elegí los convocados editando el partido.</p><div class="formacts"><button type="button" class="btn" data-act="close">Cerrar</button><button type="button" class="btn primary" data-act="edit" data-col="matches" data-id="${m.id}">Elegir convocados</button></div>`;showModal();return}
 $('#mBody').innerHTML=`<div class="form"><p class="full" style="margin:0">${n} convocados. Podés cambiar el texto antes de mandarlo. La hora de citación, el lugar y qué llevar se cargan editando el partido.</p>${waBox(convText(m))}<div class="full"><button type="button" class="btn sm" data-act="lineup" data-id="${m.id}">${hasLineup(m)?'Ver la formación':'Armar la formación'}</button>${hasLineup(m)?` <button type="button" class="btn sm" data-act="luimg" data-id="${m.id}">Imagen de la formación</button>`:''}</div></div>`;showModal()}
/* planilla del partido */
function openMatchSheet(id){
 const m=S.matches.find(x=>x.id===id);if(!m)return;closeDoc();
 const pool=(Array.isArray(m.squad)&&m.squad.filter(pl).length?m.squad.filter(pl):sortedPlayers().map(p=>p.id));const sh=m.sheet||{};
 const rows={};pool.forEach(pid=>{const x=sh[pid]||{};rows[pid]={st:x.st||'',g:x.g||'',a:x.a||'',y:x.y||0,r:!!x.r,minE:x.minE?x.min:''}});Object.keys(sh).forEach(pid=>{if(!rows[pid]&&pl(pid)){const x=sh[pid];rows[pid]={st:x.st||'',g:x.g||'',a:x.a||'',y:x.y||0,r:!!x.r,minE:x.minE?x.min:''}}});
 if(!Object.keys(sh).length&&hasLineup(m)){const sqd=Array.isArray(m.squad)?m.squad:[];Object.keys(rows).forEach(pid=>{rows[pid].st=m.lineup.includes(pid)?'T':sqd.includes(pid)?'S':''})}
 MS={id,rows,subs:(m.subs||[]).map(z=>({...z})),dur:m.dur||90,spF:{...(m.spF||{})},spA:{...(m.spA||{})},gf:m.gf??'',ga:m.ga??''};renderMatchSheet();showModal();
}
function renderMatchSheet(){
 const m=S.matches.find(x=>x.id===MS.id);const mins=matchMinutes();const ids=Object.keys(MS.rows).filter(pl).sort((a,b)=>{const pa=pl(a),pb=pl(b);const o={T:0,S:1,'':2};return o[MS.rows[a].st]-o[MS.rows[b].st]||lineOf(pa)-lineOf(pb)||(pa.name||'').localeCompare(pb.name||'')});
 const T=ids.filter(p=>MS.rows[p].st==='T'),Su=ids.filter(p=>MS.rows[p].st==='S');
 $('#mTitle').textContent='Planilla · vs '+m.rival;
 $('#mBody').innerHTML=`<form class="form" id="msFrm" novalidate>
 <div class="fld"><label for="ms_gf">Goles a favor</label><input id="ms_gf" type="number" min="0" max="30" value="${esc(MS.gf)}"></div><div class="fld"><label for="ms_ga">Goles en contra</label><input id="ms_ga" type="number" min="0" max="30" value="${esc(MS.ga)}"></div>
 <div class="fld"><label for="ms_dur">Duración (min)</label><input id="ms_dur" type="number" min="20" max="130" value="${esc(MS.dur)}"></div>
 <div class="fld full"><span class="lb">Jugadores · titulares ${T.length}${T.length>11?' <b style="color:var(--warn)">(más de 11)</b>':''} · suplentes ${Su.length}</span><div class="tablewrap ms-grid"><table><thead><tr><th>Jugador</th><th>Rol</th><th class="r">Min</th><th class="r">G</th><th class="r">A</th><th class="r">Amar.</th><th class="r">Roja</th></tr></thead><tbody>${ids.map(pid=>{const x=MS.rows[pid];return `<tr data-ms="${pid}"><td>${esc(pl(pid).name)}</td><td><span class="ms-role">${[['T','Titular'],['S','Suplente'],['','No jugó']].map(o=>`<button type="button" class="ab ${x.st===o[0]?'on ab-'+({T:'P',S:'S','':'L'})[o[0]]:''}" data-act="msrole" data-id="${pid}" data-v="${o[0]}">${o[1]}</button>`).join('')}</span></td><td class="r"><input data-msk="min" type="number" min="0" max="130" value="${esc(x.minE)}" placeholder="${mins[pid]||0}" aria-label="Minutos"></td><td class="r"><input data-msk="g" type="number" min="0" max="9" value="${esc(x.g)}" aria-label="Goles"></td><td class="r"><input data-msk="a" type="number" min="0" max="9" value="${esc(x.a)}" aria-label="Asistencias"></td><td class="r"><select data-msk="y" aria-label="Amarillas">${[0,1,2].map(n=>`<option ${+x.y===n?'selected':''}>${n}</option>`).join('')}</select></td><td class="r"><input data-msk="r" type="checkbox" ${x.r?'checked':''} aria-label="Roja"></td></tr>`}).join('')}</tbody></table></div><span class="hint">Los minutos se calculan solos con el rol y los cambios. Escribí un número solo si querés corregirlo. Dos amarillas cuentan como expulsión.</span></div>
 <div class="fld full"><span class="lb">Cambios</span><div class="ms-subs">${MS.subs.map((z,i)=>`<div class="ms-sub" data-sub="${i}"><input data-subk="min" type="number" min="1" max="130" value="${esc(z.min??'')}" placeholder="Min" aria-label="Minuto"><select data-subk="out" aria-label="Sale"><option value="">Sale…</option>${ids.filter(p=>MS.rows[p].st).map(p=>`<option value="${p}" ${z.out===p?'selected':''}>${esc(pl(p).name)}</option>`).join('')}</select><select data-subk="in" aria-label="Entra"><option value="">Entra…</option>${Su.map(p=>`<option value="${p}" ${z.in===p?'selected':''}>${esc(pl(p).name)}</option>`).join('')}</select><select data-subk="why" aria-label="Motivo"><option value="">Motivo…</option>${SUB_WHY.map(w=>`<option ${z.why===w?'selected':''}>${w}</option>`).join('')}</select><button type="button" class="linkbtn" data-act="mssubdel" data-i="${i}">Quitar</button></div>`).join('')}</div><div><button type="button" class="btn sm" data-act="mssubadd">+ Agregar cambio</button></div></div>
 <div class="fld full"><span class="lb">Goles de pelota parada</span><div class="ms-sp">${[['spF','A favor'],['spA','En contra']].map(([k,l])=>`<div><b>${l}</b>${SP.map(([c,cl])=>`<label>${cl}<input data-sp="${k}.${c}" type="number" min="0" max="9" value="${esc((MS[k]||{})[c]??'')}"></label>`).join('')}</div>`).join('')}</div></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar planilla</button></div></form>`;
}
function msInput(el){if(!MS)return;const tr=el.closest('[data-ms]');if(tr){const x=MS.rows[tr.dataset.ms];const k=el.dataset.msk;if(k==='r')x.r=el.checked;else if(k==='min')x.minE=el.value;else x[k]=el.value;if(k==='y'||k==='r')return;return}
 const sb=el.closest('[data-sub]');if(sb){MS.subs[+sb.dataset.sub][el.dataset.subk]=el.dataset.subk==='min'?(el.value===''?'':+el.value):el.value;if(el.dataset.subk!=='why'){const mins=matchMinutes();document.querySelectorAll('[data-ms]').forEach(r=>{const i=r.querySelector('[data-msk=min]');if(i)i.placeholder=mins[r.dataset.ms]||0})}return}
 if(el.dataset.sp){const [k,c]=el.dataset.sp.split('.');MS[k][c]=el.value===''?'':+el.value;return}
 if(el.id==='ms_dur'){MS.dur=+el.value||90;const mins=matchMinutes();document.querySelectorAll('[data-ms]').forEach(r=>{const i=r.querySelector('[data-msk=min]');if(i)i.placeholder=mins[r.dataset.ms]||0})}
 if(el.id==='ms_gf')MS.gf=el.value;if(el.id==='ms_ga')MS.ga=el.value;}
function saveMatchSheet(){
 const m=S.matches.find(x=>x.id===MS.id);if(!m)return;const mins=matchMinutes();const sheet={};
 Object.entries(MS.rows).forEach(([pid,x])=>{if(!pl(pid))return;const g=+x.g||0,a=+x.a||0,y=+x.y||0;const minE=x.minE!==''&&isNum(+x.minE);if(!x.st&&!g&&!a&&!y&&!x.r)return;sheet[pid]={st:x.st,min:minE?+x.minE:mins[pid]||0,minE:!!minE,g,a,y,r:!!x.r}});
 const subs=MS.subs.filter(z=>z.out||z.in);const num=v=>v===''||v==null?null:+v;
 const body={...m,sheet,subs,dur:+MS.dur||90,spF:MS.spF,spA:MS.spA,gf:num(MS.gf),ga:num(MS.ga),editBy:me.uid,editAt:new Date().toISOString()};delete body.id;
 setDoc(doc(db,'matches',m.id),body).catch(err=>toast(errMsg(err)));
 // suspensiones para el próximo partido
 const merged={...body,id:m.id};const L=seasonMatches().map(x=>x.id===m.id?merged:x).filter(x=>x.date<=today()&&x.sheet);const isLast=L.length&&L[L.length-1].id===m.id;const nx=nextMatchAfter(m.date);const sus=[];
 if(isLast)Object.keys(sheet).forEach(pid=>{let acc=0,ev=null;L.forEach(x=>{const s_=x.sheet&&x.sheet[pid];if(!s_)return;if(sent(s_))ev=x.id;else if(+s_.y>0){acc+=+s_.y;if(acc%yLimit()===0)ev=x.id}});if(ev===m.id){const p=pl(pid);sus.push(p.name);const pb={...p,status:'Suspendido',statusUntil:nx?nx.date:addDays(m.date,7),editBy:me.uid,editAt:new Date().toISOString()};delete pb.id;setDoc(doc(db,'players',pid),pb).catch(()=>{})}});
 MS=null;closeModal();toast(sus.length?`Planilla guardada. Suspendidos para el próximo partido: ${sus.join(', ')}.`:'Planilla guardada');
}
function mXls(){const L=seasonMatches();const q=v=>{const x=String(v??'');return /[;"\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x};
 const rows=[['Partidos'],['Fecha','Rival','Condición','Competencia','GF','GC','Resultado','Pelota parada a favor','Pelota parada en contra'],...L.map(m=>[fdy(m.date),m.rival,m.venue||'',m.competition||'',m.gf??'',m.ga??'',(mRes(m)||['',''])[1],SP.reduce((a,x)=>a+(+((m.spF||{})[x[0]])||0),0),SP.reduce((a,x)=>a+(+((m.spA||{})[x[0]])||0),0)]),[],['Jugadores'],['Jugador','PJ','Titular','Minutos','Goles','Asistencias','Amarillas','Rojas'],...sortedPlayers().map(p=>({p,s:pStats(p.id,L)})).filter(r=>r.s.pj||r.s.y).map(r=>[r.p.name,r.s.pj,r.s.tit,r.s.min,r.s.g,r.s.a,r.s.y,r.s.rd])];
 const csv='﻿'+rows.map(r=>r.map(q).join(';')).join('\r\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`partidos-${today()}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}}
function mPdf(){const L=seasonMatches();const played=L.filter(hasRes);
 openDoc(sheetHead('Temporada · partidos')+`<div class="tablewrap sh-table"><table><thead><tr><th>Fecha</th><th>Rival</th><th>Cond.</th><th>Competencia</th><th class="r">Resultado</th></tr></thead><tbody>${L.map(m=>`<tr><td class="num">${fdy(m.date)}</td><td>${esc(m.rival)}</td><td>${esc(m.venue||'')}</td><td>${esc(m.competition||'')}</td><td class="r">${hasRes(m)?`${+m.gf}–${+m.ga} (${mRes(m)[0]})`:'—'}</td></tr>`).join('')}</tbody></table></div><p style="font-size:13px">${played.length} jugados · ${played.filter(m=>mRes(m)[0]==='G').length} G, ${played.filter(m=>mRes(m)[0]==='E').length} E, ${played.filter(m=>mRes(m)[0]==='P').length} P</p><div class="sh-sec"><h3>Jugadores</h3>${mPlayersHTML(L)}</div>`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`)}
const sqRow=(x,i)=>`<div class="sq-row" data-sq="${x.id}"><input type="text" value="${esc(x.name)}" placeholder="Ej: Reserva" aria-label="Nombre del plantel ${i+1}">${i?`<button class="btn ghost sm danger" type="button" data-act="sqdel">Quitar</button>`:'<span class="g-sub">Principal</span>'}</div>`;
function saveSquads(){
 const L=[...document.querySelectorAll('#sqList .sq-row')].map(r=>({id:r.dataset.sq,name:r.querySelector('input').value.trim()}));
 if(L.some(x=>!x.name)){toast('Poné un nombre a cada plantel.');return}
 document.activeElement&&document.activeElement.blur();
 club={...club,squads:L};setDoc(doc(db,'config','club'),{...club,editBy:me.uid,editAt:new Date().toISOString()}).catch(err=>toast(errMsg(err)));derive();render();toast('Planteles guardados');
}
const stRow=x=>`<div class="st-row"><input data-st="name" value="${esc(x.name||'')}" placeholder="Nombre" aria-label="Nombre"><input data-st="role" value="${esc(x.role||'')}" list="stRoles" placeholder="Rol" aria-label="Rol"><input data-st="phone" type="tel" inputmode="tel" value="${esc(x.phone||'')}" placeholder="Celular" aria-label="Celular"><button type="button" class="linkbtn" data-act="stdel">Quitar</button><datalist id="stRoles"><option value="Entrenador"><option value="Ayudante de campo"><option value="Preparador físico"><option value="Entrenador de arqueros"><option value="Kinesiólogo"><option value="Médico"><option value="Utilero"><option value="Analista"></datalist></div>`;
const HELP=[['Resumen','Lo que hay hoy, lo pendiente (asistencia, RPE, aptos, suspensiones…), la cuenta regresiva a la pretemporada con el cierre de temporada y la actividad del cuerpo técnico.'],['Plantel','Ficha de cada jugador con contacto, salud, estado, tests, lesiones, asistencia y bienestar. Desde acá se generan los links de los jugadores.'],['Planificación','Mesociclos y microciclos de partido a partido. Tocando un microciclo ves los días con su MD, copiás las sesiones al siguiente y mandás la planilla semanal.'],['Guía','La metodología de referencia: año, semana tipo, sesiones guía, capacidades, calculadoras y qué datos registrar. Cada sección tiene lugar para las notas del cuerpo técnico.'],['Sesiones','Hoja de cada sesión con tareas (con pizarra para dibujarlas y nota de parecido al partido), pantalla grande, asistencia, mensajes al utilero y al cuerpo técnico, suspender o pasar de día.'],['Asistencia','Se toma desde cada sesión con botones grandes. Tabla, grilla por sesión, resumen por WhatsApp y confirmaciones de los jugadores.'],['Bienestar','Lo cargan los jugadores desde su link: qué tan recuperados están, cómo llegan y su esfuerzo. Alertas, semana, carga con semáforo (relación aguda/crónica, monotonía y strain) y recordatorios.'],['Gimnasio','Seguimiento semanal de quién va, registros (los carga el jugador con “Hice esta rutina”) y progresión de cargas.'],['Ejercicios','Biblioteca por patrón, con ficha, video, material, zonas y progresión. Se agregan a las rutinas.'],['Rutinas','De campo y de gimnasio: prevención, readaptación por fases, semanas con % del máximo. Se mandan al jugador.'],['Tests','Planilla para cargar a todos juntos, ranking con percentil y z-score, comparación entre evaluaciones, perfil de cada jugador respecto del plantel, niveles y ficha PDF.'],['Lesiones','Parte diario, pasos para volver, estadísticas, recaídas y parte por WhatsApp.'],['Partidos','Fixture, convocatoria, formación en la cancha, planilla de cada jugador (minutos, goles, tarjetas, cambios), suspensiones, disponibilidad, marcas en el video y estadísticas.']];
function backup(from,to){
 const inR=d=>!from||!d||(d>=from&&(!to||d<=to));const pick=c=>(R[c]||[]).filter(x=>inR(x.date||x.start));
 const data={app:'Cuaderno del Cuerpo Técnico',exported:new Date().toISOString(),by:pname(me.uid),range:from?{from,to}:null,club:{...club},members:Object.fromEntries(Object.entries(members).map(([k,v])=>[k,{name:v.name||''}]))};
 COLS.forEach(c=>{data[c]=c==='players'||c==='routines'||c==='exercises'?(R[c]||[]):pick(c)});
 const txt=JSON.stringify(data,null,1);try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'application/json'}));a.download=`cuaderno-copia-${from?from+'-a-'+(to||today()):today()}.json`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);toast('Copia descargada')}catch(_){toast('No se pudo descargar el archivo.')}
}
const saveClub=(patch,msg)=>{club={...club,...patch,editBy:me.uid,editAt:new Date().toISOString()};setDoc(doc(db,'config','club'),{...club}).catch(err=>toast(errMsg(err)));if(msg)toast(msg)};
/* agregar varios jugadores pegando una lista */
const tcase=x=>String(x||'').toLowerCase().replace(/(^|[\s'-])([a-záéíóúñü])/g,(m,a,b)=>a+b.toUpperCase()).replace(/ (De|Del|La|Las|Los|Y)(?= )/g,m=>m.toLowerCase());
let PIM={order:'na'};
function parsePlayers(txt){
 return String(txt||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{let ap='',no='';
  if(/\t|\s{2,}/.test(l)){const p=l.split(/\t+|\s{2,}/).map(x=>x.trim()).filter(Boolean);ap=p[0];no=p.slice(1).join(' ')}
  else if(l.includes(',')){const p=l.split(',');ap=p[0].trim();no=p.slice(1).join(' ').trim()}
  else return tcase(l);
  return tcase(PIM.order==='an'?`${ap} ${no}`:`${no} ${ap}`).trim()}).filter(Boolean);
}
function pimPreview(){const L=parsePlayers(($('#pim_txt')||{}).value);const have=new Set(R.players.map(p=>noAcc(p.name).trim()));const seen=new Set();
 const rows=L.map(n=>{const k=noAcc(n).trim();const dup=have.has(k)||seen.has(k);seen.add(k);return {n,dup}});const nNew=rows.filter(r=>!r.dup).length;
 const el=$('#pim_prev');if(el)el.innerHTML=rows.length?`<div class="g-sub" style="margin-bottom:6px">${nNew} para agregar${rows.length-nNew?` · ${rows.length-nNew} ya estaban o se repiten (no se agregan)`:''}</div><div class="pim-list">${rows.map(r=>`<span class="pill ${r.dup?'':'ok'}">${esc(r.n)}${r.dup?' · ya está':''}</span>`).join('')}</div>`:'';
 const b=$('#pimFrm button[type=submit]');if(b){b.textContent=nNew?`Agregar ${nNew} jugador${nNew>1?'es':''}`:'Agregar';b.disabled=!nNew}}
function openPlayersImport(){
 $('#mTitle').textContent='Agregar varios jugadores';
 $('#mBody').innerHTML=`<form class="form" id="pimFrm" novalidate><div class="fld full"><label for="pim_txt">Pegá la lista, un jugador por renglón</label><textarea id="pim_txt" rows="10" placeholder="ACOSTA&#9;IGNACIO&#10;BAEZ&#9;GONZALO OWEN&#10;o también: Acosta, Ignacio"></textarea><span class="hint">Sirve copiada de Excel o Google Sheets (apellido en una columna y nombre en otra), o escrita “Apellido, Nombre”. Los que ya están en el plantel no se repiten.</span></div>
 <div class="fld full"><span class="lb">Cómo guardar el nombre</span><div class="seg2"><label><input type="radio" name="pim_order" value="na" ${PIM.order==='na'?'checked':''}><span>Ignacio Acosta</span></label><label><input type="radio" name="pim_order" value="an" ${PIM.order==='an'?'checked':''}><span>Acosta Ignacio</span></label></div><span class="hint">Los mensajes de WhatsApp saludan con la primera palabra del nombre.</span></div>
 <div class="fld full" id="pim_prev"></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary" disabled>Agregar</button></div></form>`;showModal();
}
function savePlayersImport(){const L=parsePlayers($('#pim_txt').value);const have=new Set(R.players.map(p=>noAcc(p.name).trim()));const now=new Date().toISOString();let n=0;
 L.forEach(name=>{const k=noAcc(name).trim();if(have.has(k))return;have.add(k);setDoc(doc(collection(db,'players')),{name,squad:sq(),by:me.uid,at:now}).catch(err=>toast(errMsg(err)));n++});
 closeModal();toast(n?`Se agregaron ${n} jugador${n>1?'es':''}. Completá los datos tocando cada uno.`:'No había jugadores nuevos para agregar.')}
function vConfig(){
 const admin=isAdmin();
 let h=`<div class="bar"><div><h2>Configuración</h2><p>${admin?'Datos del equipo, accesos del cuerpo técnico y tu cuenta.':'Tu cuenta y datos del equipo.'}</p></div></div>`;
 // Equipo
 h+=`<div class="panel"><h3>Equipo</h3><div class="body">${admin
  ?`<form id="clubFrm" class="form" novalidate><div class="fld full"><label for="clubIn">Nombre del equipo o categoría</label><input id="clubIn" value="${esc(club.name)}" placeholder="Ej: Primera división" required><span class="hint">Es el nombre que aparece arriba, al lado del escudo.</span></div><div class="formacts"><button class="btn primary" type="submit">Guardar nombre</button></div></form>`
  :`<div class="mini"><div><span style="color:var(--muted)">Nombre</span><span>${esc(club.name||'Mi equipo')}</span></div></div><p class="hint" style="margin:8px 0 0;font-size:13px;color:var(--muted)">Solo el administrador puede cambiar los datos del equipo.</p>`}</div></div>`;
 if(admin){const L=squads();h+=`<div class="panel"><h3>Planteles o categorías <small>${L.length}</small></h3><div class="body"><form id="sqFrm" class="form" novalidate><p class="full" style="margin:0;color:var(--muted);font-size:14px">Si manejan más de un plantel (por ejemplo, Primera y Reserva), cargalos acá. Arriba aparece un selector para pasar de uno a otro, y cada uno tiene sus jugadores, sesiones, partidos y planificación. Las rutinas, los ejercicios y la Guía son compartidos.</p><div class="full sq-list" id="sqList">${L.map((x,i)=>sqRow(x,i)).join('')}</div><div class="full"><button class="btn sm" type="button" data-act="sqadd">+ Agregar plantel</button></div><div class="formacts"><button class="btn primary" type="submit">Guardar planteles</button></div></form></div></div>`}
 // Datos del club
 h+=`<div class="panel"><h3>Escudo, colores y nombre corto</h3><div class="body">${admin?`<form id="lookFrm" class="form" novalidate><div class="fld"><label for="lk_short">Nombre corto</label><input id="lk_short" value="${esc(club.short||'')}" maxlength="40" placeholder="Ej: CAAC Primera"><span class="hint">Va en los PDF y en los links de los jugadores. Si lo dejás vacío, se usa el nombre del equipo.</span></div>
 <div class="fld"><label for="lk_color">Color principal</label><div style="display:flex;gap:8px;align-items:center"><input id="lk_color" type="color" value="${/^#[0-9a-f]{6}$/i.test(club.color||'')?club.color:'#163C84'}" style="width:56px;height:40px;padding:2px"><button type="button" class="btn ghost sm" data-act="lkreset">Volver al azul</button></div><span class="hint">La barra de arriba y los botones toman este color.</span></div>
 <div class="fld full"><span class="lb">Escudo</span>${imgField('lk_logo',club.logo||'','logo')}<span class="hint">Una imagen cuadrada, con fondo transparente o blanco. Si no cargás ninguno, queda el escudo actual.</span></div>
 <div class="formacts"><button class="btn primary" type="submit">Guardar</button></div></form>`:`<div class="mini"><div><span style="color:var(--muted)">Nombre corto</span><span>${esc(club.short||club.name||'')}</span></div></div>`}</div></div>`;
 // Temporada
 {const ss=club.season||{};const hist=Array.isArray(club.seasons)?club.seasons:[];
 h+=`<div class="panel"><h3>Temporada</h3><div class="body" style="display:grid;gap:12px">${admin?`<form id="seasFrm" class="form" novalidate><div class="fld"><label for="ss_name">Nombre</label><input id="ss_name" value="${esc(ss.name||'')}" placeholder="Ej: Temporada 2027"></div><div class="fld"><label for="ss_start">Empieza</label><input id="ss_start" type="date" value="${esc(ss.start||'')}"></div><div class="fld"><label for="ss_end">Termina</label><input id="ss_end" type="date" value="${esc(ss.end||'')}"></div><div class="fld"><label for="ss_pre">Empieza la próxima pretemporada</label><input id="ss_pre" type="date" value="${esc(club.preStart||'')}"><span class="hint">Para la cuenta regresiva del Resumen.</span></div><p class="full g-sub" style="margin:0">Desde esta fecha se cuentan las estadísticas de partidos, lesiones y jugadores. Si no la ponés, se toma el inicio del primer mesociclo (${fdy(sortStart(S.mesos)[0]?sortStart(S.mesos)[0].start:addDays(today(),-365))}).</p><div class="formacts"><button class="btn" type="button" data-act="seasclose">Cierre de temporada</button><button class="btn" type="button" data-act="seasnew">Empezar temporada nueva</button><button class="btn primary" type="submit">Guardar</button></div></form>`:`<div class="mini"><div><span style="color:var(--muted)">Desde</span><span>${fdy(seasonStart())}</span></div></div>`}
 ${hist.length?`<div><span class="lb">Temporadas anteriores</span><div class="list">${hist.map((x,i)=>`<div class="row r-std"><div class="main"><div class="t">${esc(x.name||'Temporada')}</div><div class="m"><span>${fdy(x.start)} al ${fdy(x.end)}</span></div></div><div class="acts"><button class="btn ghost sm" type="button" data-act="backup" data-from="${x.start}" data-to="${x.end}">Descargar copia</button></div></div>`).join('')}</div></div>`:''}</div></div>`;}
 // Espacios del club
 {const L=clubSpaces();h+=`<div class="panel"><h3>Espacios del club <small>${L.length}</small></h3><div class="body" style="display:grid;gap:10px">${L.length?`<div class="tablewrap" style="border-radius:10px"><table><thead><tr><th>Espacio</th><th>Dónde</th><th>Para qué</th><th class="r">Medidas</th></tr></thead><tbody>${L.map(x=>`<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.where||'')}</td><td>${esc(x.use||'')}</td><td class="r num">${esc(x.size||'')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="g-sub" style="margin:0">Cargá las canchas y espacios con sus medidas: después los elegís en cada sesión y tarea, y la app calcula sola los m² por jugador.</p>'}${admin||true?`<div><button class="btn sm" type="button" data-act="spacesedit">${L.length?'Editar espacios':'Cargar espacios'}</button></div>`:''}</div></div>`;}
 // Ajustes generales
 {const g=gset();h+=`<div class="panel"><h3>Ajustes generales</h3><div class="body"><form id="genFrm" class="form" novalidate>
 <div class="fld full"><span class="lb">Días de entrenamiento</span>${dayChecks(g.trainDays,'data-genday')}</div>
 <div class="fld"><label for="gen_time">Hora habitual</label><input id="gen_time" type="time" value="${esc(g.time||'19:00')}"></div>
 <div class="fld"><label for="gen_y">Amarillas para suspensión</label><select id="gen_y">${[3,4,5,6].map(n=>`<option ${yLimit()===n?'selected':''}>${n}</option>`).join('')}</select></div>
 <div class="fld"><label for="gen_util">Celular del utilero</label><input id="gen_util" type="tel" inputmode="tel" value="${esc(club.utilPhone||'')}" placeholder="Ej: 5491123456789"></div>
 <div class="fld full"><span class="lb">Cada cuánto evaluar (semanas)</span><div class="gen-tests">${Object.keys(TCAT_DAYS).map(c=>`<label>${c}<input type="number" min="1" max="26" data-tcat="${c}" value="${Math.round(tcatDays(c)/7)}"></label>`).join('')}</div></div>
 <div class="formacts"><button class="btn primary" type="submit">Guardar ajustes</button></div></form></div></div>`;}
 // Contactos del cuerpo técnico
 {const L=staffList();h+=`<div class="panel"><h3>Contactos del cuerpo técnico <small>${L.length}</small></h3><div class="body"><form id="staffFrm" class="form" novalidate><p class="full g-sub" style="margin:0">Con el celular cargado, los mensajes de las sesiones se mandan directo a cada uno. El que tenga rol “Utilero” recibe el mensaje de materiales.</p><div class="full st-list" id="stList">${(L.length?L:[{}]).map(stRow).join('')}</div><div class="full"><button type="button" class="btn sm" data-act="stadd">+ Agregar contacto</button></div><div class="formacts"><button class="btn primary" type="submit">Guardar contactos</button></div></form></div></div>`;}
 // Avisos
 {const off=club.alertsOff||[];h+=`<div class="panel"><h3>Avisos en Pendientes</h3><div class="body"><p class="g-sub" style="margin:0 0 8px">Destildá los que no quieran ver en el Resumen. Vale para todo el cuerpo técnico.</p><div class="g-days al-list">${ALERTS.map(a=>`<label><input type="checkbox" data-alert="${a[0]}" ${off.includes(a[0])?'':'checked'}><span>${a[1]}</span></label>`).join('')}</div></div></div>`;}
 // Copia de seguridad
 h+=`<div class="panel"><h3>Copia de seguridad</h3><div class="body" style="display:grid;gap:8px"><p style="margin:0;font-size:14px">Descarga un archivo con todos los datos de ${squads().length>1?'todos los planteles':'el plantel'}: jugadores, sesiones, asistencia, bienestar, tests, lesiones, rutinas, partidos y planificación. Guardalo en tu computadora o en el Drive.</p><div><button class="btn" type="button" data-act="backup">Descargar copia completa</button></div></div></div>`;
 // Accesos
 if(admin){
  const emails=(access&&access.emails)||[];const byMail={};Object.entries(members).forEach(([id,m])=>{if(m.email)byMail[m.email]={id,...m}});
  h+=`<div class="panel"><h3>Accesos del cuerpo técnico <small>${emails.length} habilitados</small></h3><div class="body" style="display:grid;gap:14px">
  <p style="margin:0;color:var(--muted);font-size:14px">Solo los mails de esta lista pueden ver y cargar datos. Esta parte la ves únicamente vos.</p>
  <form id="accFrm" class="form" novalidate><div class="fld full"><label for="accMail">Habilitar un mail</label><input id="accMail" type="email" inputmode="email" autocapitalize="off" placeholder="nombre@gmail.com" required><span class="hint">Después pasale el link de la app: entra con "Crear cuenta" usando ese mismo mail.</span></div><div class="formacts"><button class="btn primary" type="submit">Habilitar</button></div></form>
  <div class="list">${emails.map(e=>{const m=byMail[e];const owner=e===access.owner;
   return `<div class="row r-mail"><div class="main"><div class="t">${esc(m?m.name:e)}${owner?' <span class="pill acc">Administrador</span>':''}</div><div class="m"><span>${esc(e)}</span><span>${m?'Cuenta creada · último ingreso '+ago(m.seen):'Todavía no creó su cuenta'}</span></div></div>
   ${owner?'':`<div class="acts"><button class="btn ghost sm danger" type="button" data-act="unmail" data-mail="${esc(e)}">Quitar acceso</button></div>`}</div>`}).join('')}</div></div></div>`;
 }
 // Mi cuenta
 h+=`<div class="panel"><h3>Mi cuenta</h3><div class="body" style="display:grid;gap:14px">
  <form id="meFrm" class="form" novalidate><div class="fld"><label for="meName">Tu nombre</label><input id="meName" value="${esc(me.displayName||'')}" autocomplete="name" required><span class="hint">Así te ven los demás en la actividad.</span></div><div class="fld"><span class="lb">Mail</span><input value="${esc(me.email)}" disabled aria-label="Mail"></div><div class="formacts"><button class="btn primary" type="submit">Guardar nombre</button></div></form>
  <div class="formacts" style="justify-content:flex-start;border-top:1px solid var(--line);padding-top:14px"><button class="btn" type="button" data-act="pwreset">Cambiar contraseña</button><button class="btn danger" type="button" data-act="logout">Cerrar sesión</button></div>
 </div></div>`;
 // Ayuda
 h+=`<div class="panel"><h3>Ayuda rápida</h3><div class="body help-list">${HELP.map(x=>`<details><summary><b>${x[0]}</b></summary><p>${x[1]}</p></details>`).join('')}</div></div>`;
 // Instalar
 h+=`<div class="panel"><h3>Instalar en el teléfono</h3><div class="body"><ol style="margin:0;padding-left:20px;display:grid;gap:4px;font-size:14px"><li>Abrí la app en <b>Safari</b> (en Android, en Chrome).</li><li>Tocá el botón <b>Compartir</b> (en Android, el menú ⋮).</li><li>Elegí <b>Agregar a inicio</b>.</li></ol></div></div>`;
 return h;
}

/* ---------- detalle de jugador ---------- */
/* ---------- plantel ---------- */
const LINES=['Arqueros','Defensores','Volantes','Delanteros','Sin posición'];
const lineOf=p=>{const x=p.position||'';return x==='Arquero'?0:/Defensor|Lateral/.test(x)?1:/Volante|Enganche/.test(x)?2:/Extremo|Delantero/.test(x)?3:4};
let plQ='',plF='todos';
const aptoState=p=>{if(!p.apto)return null;const d=daysBetween(today(),p.apto);return d<0?['Apto vencido','warn']:d<=15?['Apto vence '+fd(p.apto),'amber']:['Apto al '+fdy(p.apto),'ok']};
const photoHTML=(p,cls)=>okMedia(p.photo)?`<img class="${cls}" data-media="${esc(p.photo)}" alt="" hidden>`:'';
function plRows(){
 const q=plQ.trim().toLowerCase();
 let ps=(plF==='baja'?[...S.exPlayers].sort((a,b)=>(a.name||'').localeCompare(b.name||'')):sortedPlayers());
 if(plF==='disp')ps=ps.filter(p=>availability(p.id)[0]==='Disponible');
 if(plF==='no')ps=ps.filter(p=>availability(p.id)[0]!=='Disponible');
 if(q)ps=ps.filter(p=>(p.name||'').toLowerCase().includes(q)||String(p.number||'')===q);
 if(!ps.length)return `<p style="color:var(--muted);margin:8px 0">${plF==='baja'?'No hay jugadores dados de baja.':'Ningún jugador coincide con la búsqueda.'}</p>`;
 const row=p=>{const [st,cl]=plF==='baja'?['De baja','']:availability(p.id);const a=age(p.birth);const ap=attPctFor(p.id);const apt=aptoState(p);
  return `<div class="row r-player click" data-act="player" data-id="${p.id}"><div class="dorsal">${photoHTML(p,'pl-ph')}<span>${isNum(p.number)?+p.number:'–'}</span></div>
  <div class="main"><div class="t">${esc(p.name)}</div><div class="m">${p.position?`<span>${esc(p.position)}${p.position2?' / '+esc(p.position2):''}</span>`:''}${a!=null?`<span>${a} años</span>`:''}${plF==='baja'?`<span>Baja ${fdy(p.baja)}${p.bajaMotivo?' · '+esc(p.bajaMotivo):''}</span>`:ap!=null?`<span>Asistencia 30 d: ${ap} %</span>`:''}</div></div>
  <span class="pl-tags">${st!=='Disponible'?`<span class="pill ${cl}"><span class="dot"></span>${esc(st)}</span>`:''}${apt&&apt[1]!=='ok'&&plF!=='baja'?`<span class="pill ${apt[1]}">${apt[0]}</span>`:''}</span></div>`};
 if(plF==='baja')return `<div class="list">${ps.map(row).join('')}</div>`;
 const g=LINES.map(()=>[]);ps.forEach(p=>g[lineOf(p)].push(p));
 return g.map((list,i)=>list.length?`<div class="pl-grp"><h3>${LINES[i]} <small>${list.length}</small></h3><div class="list">${list.map(row).join('')}</div></div>`:'').join('');
}
function vPlayers(){
 const ps=sortedPlayers();const disp=ps.filter(p=>availability(p.id)[0]==='Disponible').length;
 const h=`<div class="bar"><div><h2>Plantel${squads().length>1?' · '+esc(sqName()):''}</h2><p>${ps.length} ${plural(ps.length,'jugador','jugadores')} · ${disp} ${plural(disp,'disponible','disponibles')}. Tocá un jugador para ver su ficha.</p></div><div class="tools">${ps.length?`<button class="btn" type="button" data-act="smopen">Mapa del plantel</button><button class="btn" type="button" data-act="pexport">Descargar lista</button>`:''}<button class="btn" type="button" data-act="pimport">Agregar varios</button>${addBtn('players','Jugador')}</div></div>`;
 if(!ps.length&&!S.exPlayers.length)return h+empty('Sin jugadores todavía','Cargá nombre, dorsal y posición, o pegá una lista con “Agregar varios”. Con eso ya podés tomar asistencia en los entrenamientos.','players','Agregar jugador');
 return h+`<div class="pl-ctl"><div class="fld"><label for="plQ">Buscar</label><input id="plQ" type="search" placeholder="Nombre o dorsal" value="${esc(plQ)}" autocomplete="off"></div><div class="fld"><label for="plF">Mostrar</label><select class="flt" id="plF">${[['todos','Todos'],['disp','Disponibles'],['no','No disponibles'],['baja',`De baja (${S.exPlayers.length})`]].map(o=>`<option value="${o[0]}" ${plF===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></div></div><div id="plList">${plRows()}</div>`;
}
function testTrend(id){
 const by={};S.tests.filter(t=>t.player===id&&isNum(t.value)).forEach(t=>{const k=tnorm(t.test);(by[k]=by[k]||[]).push(t)});
 return Object.values(by).map(list=>{list.sort(byDateDesc);const [a,b]=list;const low=tLow(a.test,a.unit);
  let tr='';if(b){const d=Math.round((+a.value-+b.value)*100)/100;const good=low?d<0:d>0;tr=d===0?`<span class="trend">= igual</span>`:`<span class="trend ${good?'up':'down'}">${good?'▲ mejoró':'▼ empeoró'} ${d>0?'+':''}${String(d).replace('.',',')}</span>`}
  return {a,tr,n:list.length}}).sort((x,y)=>(x.a.test||'').localeCompare(y.a.test||''));
}
function openPlayer(id){
 const p=pl(id);if(!p)return;const baja=!!p.baja;const [st,cl]=baja?['De baja','']:availability(id);const a=age(p.birth);const ap=attPctFor(id);
 const tests=S.tests.filter(t=>t.player===id).sort(byDateDesc);const inj=S.injuries.filter(i=>i.player===id).sort(byDateDesc);
 const matches=S.matches.filter(m=>Array.isArray(m.squad)&&m.squad.includes(id)).length;
 const ift=lastTest(id,['30-15 IFT','30-15']);const wl=S.checkins.filter(c=>c.player===id&&c.kind==='well').sort(byDateDesc)[0];
 const actInj=inj.find(i=>i.status!=='Alta');const lastInj=inj[0];const sinceInj=lastInj&&!actInj?daysBetween(lastInj.returned||lastInj.date,today()):null;
 const kpis=[['Asistencia 30 días',ap!=null?ap+' %':'—',''],['Último 30-15 IFT',ift?String(ift.value).replace('.',',')+' km/h':'—',ift?fdy(ift.date):'Sin medir'],['Último bienestar',wl?wellTotal(wl)+' de 20':'—',wl?fdy(wl.date):'Sin respuestas'],['Lesiones',actInj?'Lesionado':sinceInj!=null?sinceInj+' días':'Ninguna',actInj?esc(actInj.zone||''):sinceInj!=null?'desde la última':'registrada']];
 const facts=[['Posición',[p.position,p.position2].filter(Boolean).join(' / ')],['Edad',a!=null?a+' años ('+fdy(p.birth)+')':''],['DNI',p.dni],['Pie hábil',p.foot],['Altura',isNum(p.height)?p.height+' cm':''],['Peso',isNum(p.weight)?p.weight+' kg':''],['Convocatorias',matches?String(matches):''],['Gimnasio',p.gym==='Sí'?['Sí',isNum(p.gymDays)?p.gymDays+' días por semana':'',p.gymPlace].filter(Boolean).join(' · '):p.gym],...(squads().length>1?[['Plantel',sqName(p.squad||squads()[0].id)]]:[])].filter(x=>x[1]);
 const tel=v=>v?`<a href="tel:${esc(String(v).replace(/[^\d+]/g,''))}">${esc(v)}</a>`:'';
 const apt=aptoState(p);
 const health=[['Celular',tel(p.phone)],['Emergencia',[esc(p.contact||''),tel(p.contactPhone)].filter(Boolean).join(' · ')],['Obra social',[esc(p.health||''),p.healthNum?'N° '+esc(p.healthNum):''].filter(Boolean).join(' · ')],['Apto médico',apt?`<span class="pill ${apt[1]}">${apt[0]}</span>`:'<span style="color:var(--muted)">Sin cargar</span>']].filter(x=>x[1]);
 const as=attStats(id,S.sessions.filter(s=>inLastDays(s.date,30)));
 const gl=gymAll().filter(g=>g.player===id).sort(byDateDesc).slice(0,6);
 const gr=S.routines.filter(r=>isGym(r)&&Array.isArray(r.assigned)&&r.assigned.includes(id));
 const TT=testTrend(id);
 $('#mTitle').textContent='Ficha del jugador';
 $('#mBody').innerHTML=`<div class="det-head">${okMedia(p.photo)?`<img class="det-ph" data-media="${esc(p.photo)}" alt="" hidden>`:''}<div class="dorsal">${isNum(p.number)?+p.number:'–'}</div><div><div style="font-family:var(--f-display);font-size:28px;font-weight:700;text-transform:uppercase;line-height:1.05">${esc(p.name)}</div><span class="pill ${cl}"><span class="dot"></span>${esc(st)}${!baja&&p.status&&st===p.status&&p.statusUntil?' hasta '+fd(p.statusUntil):''}</span></div></div>
 ${baja?`<div class="banner">Dado de baja el ${fdy(p.baja)}${p.bajaMotivo?' · '+esc(p.bajaMotivo):''}${p.bajaNota?'. '+esc(p.bajaNota):''}. Sus datos quedan guardados.</div>`:''}
 <div class="det-kpi">${kpis.map(k=>`<div><span class="k">${k[0]}</span><b>${k[1]}</b><span class="s">${k[2]}</span></div>`).join('')}</div>
 <div class="det-sec"><h4>Datos</h4><div class="mini">${facts.map(f=>`<div><span style="color:var(--muted)">${f[0]}</span><span>${esc(f[1])}</span></div>`).join('')}</div></div>
 <div class="det-sec"><h4>Contacto y salud</h4>${health.length?`<div class="mini">${health.map(f=>`<div><span style="color:var(--muted)">${f[0]}</span><span>${f[1]}</span></div>`).join('')}</div>`:'<div style="color:var(--muted)">Sin datos cargados.</div>'}</div>
 ${p.notes?`<div class="det-sec"><h4>Observaciones</h4><div style="white-space:pre-wrap">${esc(p.notes)}</div></div>`:''}
 <div class="det-sec"><h4>Asistencia</h4>${playerAttHTML(id,as)}</div>
 ${gymSets(id).length?`<div class="det-sec"><h4>Gimnasio · progresión de cargas</h4>${gymProgHTML(id)}</div>`:''}
 <div class="det-sec"><h4>Bienestar últimos 14 días</h4>${wellGridPlayer(id)}</div>
 <div class="det-sec"><h4>Bienestar y RPE (lo carga el jugador)</h4>${(()=>{const L=S.checkins.filter(c=>c.player===id&&(c.kind==='well'||c.kind==='rpe')).sort(byDateDesc).slice(0,6);return L.length?`<div class="mini">${L.map(c=>c.kind==='well'?`<div><span>${fdy(c.date)} · Bienestar${c.painZone?' · dolor: '+esc(c.painZone):''}</span><span>${isNum(c.tqr)?`Recup. <b class="num">${c.tqr}</b> · `:''}${WELL.map(w=>`${w[1]} <b class="num">${c[w[0]]??'–'}</b>`).join(' · ')} · <b class="num">${wellTotal(c)} de 20</b></span></div>`:`<div><span>${fdy(c.date)} · ${esc(c.activity||'')}</span><span>RPE <b class="num">${esc(c.rpe)}</b>${isNum(c.minutes)?` · ${c.minutes} min · carga <b class="num">${Math.round(c.rpe*c.minutes)}</b>`:''}</span></div>`).join('')}</div>`:'<div style="color:var(--muted)">Todavía no cargó nada. Mandale su link.</div>'})()}</div>
 <div class="det-sec"><h4>Gimnasio</h4>${gr.length?`<div style="margin-bottom:8px;font-size:14px">Rutinas asignadas: ${gr.map(r=>`<button class="linkbtn" type="button" data-act="rsheet" data-id="${r.id}">${esc(r.name)}</button>`).join(' · ')}</div>`:''}${gl.length?`<div class="mini">${gl.map(g=>{const r=S.routines.find(x=>x.id===g.routine);return `<div><span>${fdy(g.date)} · ${esc(r?r.name:(g.done||'Gimnasio').split('\n')[0])}</span><span class="num" style="color:var(--muted)">${[isNum(g.duration)?g.duration+' min':'',isNum(g.rpe)?'RPE '+g.rpe:''].filter(Boolean).join(' · ')}</span></div>`}).join('')}</div>`:'<div style="color:var(--muted)">Sin registros de gimnasio.</div>'}</div>
 <div class="det-sec"><h4>Tests · último resultado</h4>${TT.length?`<div class="mini">${TT.map(x=>`<div><span>${esc(x.a.test)} · <span class="num" style="color:var(--muted)">${fdy(x.a.date)}</span></span><span><b class="num">${esc(String(x.a.value).replace('.',','))} ${esc(x.a.unit||'')}</b> ${bandPill(x.a.test,x.a.value)} ${x.tr} ${spark(tSeries(id,x.a.test).map(t=>+t.value),tLow(x.a.test,x.a.unit),60,20)}</span></div>`).join('')}</div><div style="margin-top:8px"><button class="btn sm" type="button" data-act="tcard" data-id="${id}">Ficha de evaluación (PDF)</button></div>${tests.length>TT.length?`<details class="miss"><summary>Ver todas las mediciones (${tests.length})</summary><div class="mini" style="margin-top:6px">${tests.map(t=>`<div><span>${esc(t.test)} · <span class="num" style="color:var(--muted)">${fdy(t.date)}</span></span><span class="num">${esc(t.value)} ${esc(t.unit||'')}</span></div>`).join('')}</div></details>`:''}`:'<div style="color:var(--muted)">Sin mediciones.</div>'}</div>
 ${playerTagsHTML(id)}
 <div class="det-sec"><h4>Lesiones (${inj.length})</h4>${inj.length?`<div style="font-size:14px;margin-bottom:6px">${inj.reduce((a,i)=>a+(injDays(i)||0),0)} días de baja en total${(()=>{const z={};inj.forEach(i=>{const k=zKey(i.zone);if(k)z[k]=(z[k]||0)+1});const rep_=Object.entries(z).filter(x=>x[1]>1);return rep_.length?` · <b style="color:var(--warn)">se repite: ${rep_.map(x=>esc(x[0])+' ('+x[1]+')').join(', ')}</b>`:''})()}</div><div class="mini">${inj.map(i=>`<div class="click" data-act="injview" data-id="${i.id}" style="cursor:pointer"><span>${esc(i.zone||'')} ${i.kind?'· '+esc(i.kind):''} · <span class="num" style="color:var(--muted)">${fdy(i.date)} · ${injDays(i)} días</span>${injRelapse(i)?' <span class="pill warn">Recaída</span>':''}</span><span class="pill ${i.status==='Activa'?'warn':i.status==='Alta'?'ok':'amber'}">${esc(i.status||'')}</span></div>`).join('')}</div>`:'<div style="color:var(--muted)">Sin lesiones registradas.</div>'}</div>
 ${baja?`<div class="formacts"><button class="btn danger" type="button" data-act="del" data-col="players" data-id="${id}">Borrar definitivamente</button><button class="btn primary" type="button" data-act="preact" data-id="${id}">Reactivar</button></div>`
 :`<div class="formacts"><button class="btn" type="button" data-act="add" data-col="tests" data-pre="${id}">+ Test</button><button class="btn" type="button" data-act="add" data-col="injuries" data-pre="${id}">+ Lesión</button><button class="btn" type="button" data-act="add" data-col="gymlogs" data-pre="${id}">+ Gimnasio</button><button class="btn" type="button" data-act="plink" data-id="${id}">Link del jugador</button><button class="btn primary" type="button" data-act="edit" data-col="players" data-id="${id}">Editar ficha</button></div>
 <div class="formacts" style="margin-top:8px;border-top:0;padding-top:0"><button class="btn ghost" type="button" data-act="pseason" data-id="${id}">Informe de temporada</button><button class="btn ghost" type="button" data-act="pbaja" data-id="${id}">Dar de baja</button></div>`}`;
 hydrateMedia($('#mBody'));showModal();
}
const BAJA_MOT=['Se fue a otro club','Dejó de jugar','Pasó a otra categoría','Préstamo','Otro'];
function openBaja(id){
 const p=pl(id);if(!p)return;
 $('#mTitle').textContent='Dar de baja';
 $('#mBody').innerHTML=`<form class="form" id="bajaFrm" data-id="${id}" novalidate><p class="full" style="margin:0">${esc(p.name)} deja de aparecer en el plantel, la asistencia y las listas. Todo su historial queda guardado y se puede reactivar cuando quieras.</p>
 <div class="fld"><label for="bj_date">Fecha</label><input id="bj_date" type="date" value="${today()}"></div>
 <div class="fld"><label for="bj_mot">Motivo</label><select id="bj_mot">${BAJA_MOT.map(m=>`<option>${m}</option>`).join('')}</select></div>
 <div class="fld full"><label for="bj_note">Nota</label><input id="bj_note" type="text" placeholder="Opcional. Ej: pasó a Club X"></div>
 <div class="formacts"><button type="button" class="btn" data-act="player" data-id="${id}">Cancelar</button><button type="submit" class="btn primary">Dar de baja</button></div></form>`;
 showModal();
}
function savePlayer(id,patch,msg){
 const p=pl(id);if(!p)return;const body={...p,...patch,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;
 setDoc(doc(db,'players',id),body).then(()=>{}).catch(err=>toast(errMsg(err)));toast(msg);
}
function doBaja(f){
 const id=f.dataset.id;const p=pl(id);if(!p)return;
 if(p.linkId)deleteDoc(doc(db,'plinks',p.linkId)).catch(()=>{});
 savePlayer(id,{baja:$('#bj_date').value||today(),bajaMotivo:$('#bj_mot').value,bajaNota:$('#bj_note').value.trim(),linkId:''},'Jugador dado de baja');closeModal();
}
function playerList(){
 const ps=sortedPlayers();const cols=[['N°',p=>isNum(p.number)?+p.number:''],['Apellido y nombre',p=>p.name||''],['DNI',p=>p.dni||''],['Nacimiento',p=>p.birth?fdy(p.birth):''],['Edad',p=>age(p.birth)??''],['Posición',p=>p.position||''],['Obra social',p=>p.health||''],['N° afiliado',p=>p.healthNum||''],['Apto médico',p=>p.apto?fdy(p.apto):''],['Celular',p=>p.phone||''],['Emergencia',p=>[p.contact,p.contactPhone].filter(Boolean).join(' · ')]];
 return {ps,cols};
}
function exportPlayers(){
 const {ps,cols}=playerList();
 const html=`${sheetHead('Lista del plantel'+(squads().length>1?' · '+esc(sqName()):''))}<p class="sh-meta" style="margin:0 0 10px;font-size:13px;color:var(--muted)">${ps.length} jugadores · ${longDate(today())}</p><div class="tablewrap sh-table pl-exp"><table><thead><tr>${cols.map(c=>`<th>${c[0]}</th>`).join('')}</tr></thead><tbody>${ps.map(p=>`<tr>${cols.map(c=>`<td>${esc(c[1](p))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 openDoc(html,`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="pcsv">Descargar Excel</button><button class="btn" type="button" data-act="print">Descargar PDF</button></div></div>`);
}
function exportCSV(){
 const {ps,cols}=playerList();const q=v=>{const s=String(v??'');return /[;"\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
 const csv='﻿'+[cols.map(c=>q(c[0])).join(';'),...ps.map(p=>cols.map(c=>q(c[1](p))).join(';'))].join('\r\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`plantel-${today()}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}
}

/* ---------- formularios ---------- */
function fieldHTML(f,v){
 const id='f_'+f.k, req=f.req?'required':'', full=f.full?' full':'';
 let inp='';
 if(f.t==='textarea')inp=`<textarea id="${id}" name="${f.k}" ${req} placeholder="${esc(f.ph||'')}">${esc(v)}</textarea>`;
 if(f.t==='sec')return `<div class="fld full form-sec">${esc(f.l)}</div>`;
 if(f.t==='image')return `<div class="fld full"><span class="lb">${f.l}</span>${imgField(id,v,f.k)}</div>`;
 if(f.t==='textarea'){}
 else if(f.t==='squad'){const L=squads();if(L.length<2)return '';inp=`<select id="${id}" name="${f.k}">${L.map(x=>`<option value="${x.id}" ${(v||sq())===x.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select>`}
 else if(f.t==='select')inp=`<select id="${id}" name="${f.k}" ${req}><option value="">${esc(f.blank||'—')}</option>${f.opts.map(o=>`<option ${o===v?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
 else if(f.t==='player')inp=`<select id="${id}" name="${f.k}" ${req}><option value="">Elegí un jugador</option>${(v&&!S.players.some(p=>p.id===v)&&pl(v)?[pl(v),...sortedPlayers()]:sortedPlayers()).map(p=>`<option value="${p.id}" ${p.id===v?'selected':''}>${isNum(p.number)?+p.number+' · ':''}${esc(p.name)}</option>`).join('')}</select>`;
 else if(f.t==='routine')inp=`<select id="${id}" name="${f.k}"><option value="">Ninguna</option>${S.routines.filter(r=>f.kind==='Gimnasio'?isGym(r):!isGym(r)).map(r=>`<option value="${r.id}" ${r.id===v?'selected':''}>${esc(r.name)}</option>`).join('')}</select>`;
 else if(f.t==='rows'){const def=ROWDEF[f.k];const rows=Array.isArray(v)&&v.length?v:[{}];
  return `<div class="fld full"><span class="lb">${f.l}</span><div class="rows" data-rows="${f.k}">${rows.map((r,i)=>rowCard(f.k,r,i)).join('')}</div><div class="tools" style="gap:6px"><button type="button" class="btn sm" data-act="rowadd" data-k="${f.k}">${def.add}</button>${f.k==='tasks'?`<button type="button" class="btn ghost sm" data-act="tpickopen">Traer de otra sesión o de la guía</button>`:''}</div>${f.k==='tasks'?`<div class="tpick" id="tpick" hidden><input id="tpickQ" type="search" placeholder="Buscar: rondo, 5v5, aceleración…" autocomplete="off"><div id="tpickList" class="tpick-list"></div></div>`:''}${f.k==='exercises'?libPickHTML():''}</div>`;}
 else if(f.t==='sgroup'){const sel=new Set(Array.isArray(v)?v:[]);const ps=sortedPlayers();const on=sel.size>0;
  return `<div class="fld full"><span class="lb">${f.l}</span><div class="seg2"><label><input type="radio" name="grpmode" value="all" ${on?'':'checked'}><span>Todo el plantel</span></label><label><input type="radio" name="grpmode" value="grp" ${on?'checked':''}><span>Un grupo</span></label></div>
  <div class="grp-box" ${on?'':'hidden'}><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span class="hint">Elegidos: <b id="cnt_${f.k}">${sel.size}</b>. La asistencia muestra solo a estos jugadores.</span><span style="display:flex;gap:4px;flex-wrap:wrap"><button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="inj">Lesionados y readaptación</button><button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="none">Ninguno</button></span></div>
  <div class="checks" data-group="${f.k}">${ps.map(p=>`<label><input type="checkbox" id="c_${f.k}_${p.id}" value="${p.id}" ${sel.has(p.id)?'checked':''}><span class="n">${isNum(p.number)?+p.number:''}</span>${esc(p.name)}${availability(p.id)[0]!=='Disponible'?` <span class="pill ${availability(p.id)[1]}" style="font-size:11px">${availability(p.id)[0]}</span>`:''}</label>`).join('')}</div></div></div>`;}
 else if(f.t==='players'){const sel=new Set(Array.isArray(v)?v:[]);const ps=sortedPlayers();
  if(!ps.length)return `<div class="fld full"><span class="lb">${f.l}</span><div class="hint">Primero cargá jugadores en Plantel.</div></div>`;
  return `<div class="fld full"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span class="lb">${f.l} · <span id="cnt_${f.k}">${sel.size}</span>/${ps.length}</span><span style="display:flex;gap:4px;flex-wrap:wrap">${f.k==='assigned'?`<button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="gym">Hacen gimnasio</button>${LINES.slice(0,4).map((l,i)=>`<button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="+line${i}">+ ${l}</button>`).join('')}<button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="+inj">+ Readaptación</button>`:''}<button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="avail">Disponibles</button><button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="all">Todos</button><button type="button" class="btn ghost sm" data-act="chk" data-k="${f.k}" data-mode="none">Ninguno</button></span></div>
  <div class="checks" data-group="${f.k}">${ps.map(p=>`<label><input type="checkbox" id="c_${f.k}_${p.id}" value="${p.id}" ${sel.has(p.id)?'checked':''}><span class="n">${isNum(p.number)?+p.number:''}</span>${esc(p.name)}</label>`).join('')}</div></div>`;}
 else {const LST=typeof f.list==='function'?f.list():f.list;const list=LST&&LST.length?`list="dl_${f.k}"`:'';
  inp=`<input id="${id}" name="${f.k}" type="${f.t}" ${req} ${list} value="${esc(v)}" ${f.min!=null?`min="${f.min}"`:''} ${f.max!=null?`max="${f.max}"`:''} ${f.step?`step="${f.step}"`:''} placeholder="${esc(f.ph||'')}" ${f.t==='number'?'inputmode="decimal"':''}>${LST&&LST.length?`<datalist id="dl_${f.k}">${LST.map(o=>`<option value="${esc(o)}">`).join('')}</datalist>`:''}`;}
 return `<div class="fld${full}"><label for="${id}">${f.l}${f.req?' *':''}</label>${inp}${f.hint?`<span class="hint">${f.hint}</span>`:''}</div>`;
}
/* videos e imágenes de tareas y ejercicios */
const safeUrl=u=>/^https?:\/\/[^\s"'<>]+$/i.test(u||'')?u:'';
const okMedia=v=>/^[A-Za-z0-9_-]{12,40}$/.test(v||'');
function hydrateLogos(root){(root||document).querySelectorAll('img[data-logo]').forEach(im=>{const id=im.dataset.logo;if(im.dataset.done===id)return;im.dataset.done=id;mediaSrc(id).then(src=>{if(src)im.src=src}).catch(()=>{})})}
let lookKey='';
function applyClubLook(){const c=/^#[0-9a-f]{6}$/i.test(club.color||'')?club.color:'';const k=c+'|'+(club.logo||'');if(k===lookKey)return;lookKey=k;const r=document.documentElement.style;
 if(c){r.setProperty('--brand',c);let dark=false;try{dark=matchMedia('(prefers-color-scheme: dark)').matches}catch(_){}if(!dark){r.setProperty('--accent',c);r.setProperty('--accent-soft',`color-mix(in srgb, ${c} 14%, white)`)}}else{['--brand','--accent','--accent-soft'].forEach(v=>r.removeProperty(v))}
 const cr=document.querySelector('.club .crest');if(cr){if(okMedia(club.logo)){cr.dataset.logo=club.logo;delete cr.dataset.done;hydrateLogos(cr.parentNode)}else{cr.src='logo.png';delete cr.dataset.logo}}}
const mediaHTML=x=>`${okMedia(x.img)?`<img class="t-img" data-media="${x.img}" alt="" hidden>`:''}${safeUrl(x.video)?`<div><a class="vid noprint" href="${esc(x.video)}" target="_blank" rel="noopener">▶ Ver video</a></div>`:''}`;
const MEDIA=new Map();
function mediaSrc(id){if(!MEDIA.has(id))MEDIA.set(id,getDoc(doc(db,'public',id)).then(s=>{const d=s.exists()?s.data().data:'';return typeof d==='string'&&d.startsWith('data:image/')?d:''}).catch(()=>{MEDIA.delete(id);return ''}));return MEDIA.get(id)}
function hydrateMedia(root){(root||document).querySelectorAll('img[data-media]:not([src])').forEach(im=>{mediaSrc(im.dataset.media).then(src=>{if(src){im.src=src;im.hidden=false}})})}
function compressImage(file,max,q){return new Promise((res,rej)=>{const url=URL.createObjectURL(file);const im=new Image();
 im.onload=()=>{const k=Math.min(1,max/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*k));c.height=Math.max(1,Math.round(im.height*k));const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(url);res(c.toDataURL('image/jpeg',q))};
 im.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('img'))};im.src=url})}
async function uploadRowImage(inp){
 const f=inp.files&&inp.files[0];if(!f)return;const box=inp.closest('.imgfld');const msg=box.querySelector('.imgmsg');msg.textContent='Preparando la imagen…';
 try{
  let data=await compressImage(f,1000,.72);if(data.length>600000)data=await compressImage(f,720,.6);if(data.length>900000)throw new Error('big');
  const id=randId(20);MEDIA.set(id,Promise.resolve(data));
  setDoc(doc(db,'public',id),{type:'img',data,at:new Date().toISOString()}).catch(err=>toast(err&&err.code==='permission-denied'?'Falta actualizar las reglas de Firebase para guardar imágenes.':'No se pudo guardar la imagen. Revisá la conexión.'));
  box.querySelector('input[type=hidden]').value=id;const im=box.querySelector('img');im.src=data;im.hidden=false;box.querySelector('[data-act=imgdel]').hidden=false;msg.textContent='';
 }catch(e){msg.textContent='No se pudo usar esa imagen. Probá con otra.'}
 inp.value='';
}
const imgField=(id,v,c)=>{const ok=okMedia(v);return `<div class="imgfld"><input type="hidden" data-c="${c}" value="${ok?esc(v):''}"><img ${ok?`data-media="${esc(v)}"`:''} alt="" hidden><label class="btn sm filebtn" for="${id}">Elegir imagen</label><input type="file" id="${id}" accept="image/*" data-imgup><button type="button" class="btn ghost sm danger" data-act="imgdel" ${ok?'':'hidden'}>Quitar</button><span class="hint imgmsg"></span></div>`};
function rowCard(key,r,i){
 const def=ROWDEF[key];const uid=randId(6);
 return `<div class="rowcard" data-row><div class="rc-head"><b>${def.label} <span class="rc-n">${i+1}</span></b><span class="tools" style="gap:2px"><button type="button" class="btn ghost sm" data-act="rowup" aria-label="Subir">↑</button><button type="button" class="btn ghost sm" data-act="rowdown" aria-label="Bajar">↓</button><button type="button" class="btn ghost sm danger" data-act="rowdel">Quitar</button></span></div>
 <div class="rc-grid">${def.cols.map(c=>{const id=`r_${key}_${uid}_${c.c}`;const v=r[c.c]??'';const w=c.w==='full'?' full':c.w==='q'?' q':'';
  if(c.t==='board')return `<div class="fld full"><span class="lb">Gráfico de la tarea</span><input type="hidden" data-c="board" value="${esc(v)}"><div><button type="button" class="btn sm" data-act="bdopen">${v?'Editar el dibujo':'Dibujar en la pizarra'}</button> <span class="hint">El dibujo queda como imagen de la tarea.</span></div></div>`;
  let inp;if(c.t==='select')inp=`<select id="${id}" data-c="${c.c}">${c.opts.map(o=>`<option value="${esc(o)}" ${String(o)===String(v)?'selected':''}>${esc(o||c.blank||'Sin bloque')}</option>`).join('')}</select>`;
  else if(c.t==='textarea')inp=`<textarea id="${id}" data-c="${c.c}" rows="3">${esc(v)}</textarea>`;
  else if(c.t==='image')inp=imgField(id,v,c.c);
  else if(c.t==='url')inp=`<input id="${id}" data-c="${c.c}" type="url" inputmode="url" autocapitalize="off" value="${esc(v)}" placeholder="${esc(c.ph||'')}">`;
  else inp=`<input id="${id}" data-c="${c.c}" type="${c.t==='number'?'number':'text'}" ${c.t==='number'?'inputmode="numeric" min="0"':''} ${c.c==='space'&&spaceNames().length?'list="dl_spaces"':''} value="${esc(v)}" placeholder="${esc(c.ph||'')}">`;
  return `<div class="fld${w}"><label for="${id}">${c.l}</label>${inp}</div>`}).join('')}</div></div>`;
}
function renumRows(box){box.querySelectorAll('[data-row] .rc-n').forEach((n,i)=>n.textContent=i+1)}
let editing=null;
function openForm(key,id,o={}){
 const sc=SCHEMA[key];const col=colOf(key);let src=id?R[col].find(x=>x.id===id):(o.copy?R[col].find(x=>x.id===o.copy):null);if(src&&col==='routines'&&!(src.exercises||[]).some(x=>x&&x.name)&&src.content)src={...src,exercises:rEx(src)};const d=id?src:null;
 if(['tests','injuries','gymlogs'].includes(col)&&!S.players.length){toast('Primero cargá al menos un jugador en Plantel.');return}
 editing={key,col,id};
 const defs={};
 if(!d){
  if(o.pre)defs.player=o.pre;
  if(o.date)defs.date=o.date;
  if(col==='injuries')defs.status='Activa';
  if(col==='tests')defs.unit='s';
  if(key==='sessions')defs.tasks=PARTS.map(p=>({part:p}));
  if(key==='mesos'){defs.start=today();defs.end=addDays(today(),27)}
  if(key==='micros'){const last=sortStart(S.micros).pop();const st=o.date||(last&&last.end?addDays(last.end,1):today());defs.start=st;const nm=S.matches.map(m=>m.date).filter(d=>d&&d>st&&daysBetween(st,d)<=10).sort()[0];defs.end=nm||addDays(st,6)}
  if(o.tpl){Object.assign(defs,o.tpl);defs.time=o.tpl.time||gset().time}
  if(src){Object.assign(defs,src);if(col==='routines'){defs.name=(src.name||'')+' (copia)';delete defs.assigned}['date','att','attendance','rpe','shareId','id','by','at','editBy','editAt','cancel','cancelNote','cancelBy','cancelAt','movedFrom','movedAt'].forEach(k=>delete defs[k]);defs.date=o.date||today()}
 }
 $('#mTitle').textContent=(id?'Editar ':o.copy&&col!=='sessions'?'Copia de ':o.copy?'Duplicar ':/^(sesión|medición|lesión|rutina)/.test(sc.one)?'Nueva ':'Nuevo ')+sc.one;
 const mods=key==='sessions'&&!id?sModels():[];
 $('#mBody').innerHTML=`<form class="form" id="frm" novalidate>${mods.length?`<div class="fld full"><label for="f_model">Partir de un modelo</label><select id="f_model"><option value="">— Elegí un modelo propio —</option>${mods.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></div>`:''}${sc.fields.map(f=>{let v=d?d[f.k]:(f.k in defs?defs[f.k]:(f.def==='today'?today():''));return fieldHTML(f,v??'')}).join('')}
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">${id?'Guardar cambios':'Guardar'}</button></div></form>`;
 hydrateMedia($('#mBody'));showModal();
}
function readForm(){
 const {key}=editing;const out={};const frm=$('#frm');
 for(const f of SCHEMA[key].fields){
  if(f.t==='sec')continue;
  if(f.t==='image'){const h=frm.querySelector(`.imgfld input[type=hidden][data-c="${f.k}"]`);out[f.k]=h?h.value:'';continue}
  if(f.t==='players'){out[f.k]=[...frm.querySelectorAll(`[data-group="${f.k}"] input:checked`)].map(c=>c.value);continue}
  if(f.t==='sgroup'){const m=frm.querySelector('input[name="grpmode"]:checked');out[f.k]=m&&m.value==='grp'?[...frm.querySelectorAll(`[data-group="${f.k}"] input:checked`)].map(c=>c.value):[];if(m&&m.value==='grp'&&!out[f.k].length){toast('Elegí los jugadores del grupo, o marcá “Todo el plantel”.');return null}continue}
  if(f.t==='rows'){const def=ROWDEF[f.k];out[f.k]=[...frm.querySelectorAll(`[data-rows="${f.k}"] [data-row]`)].map(card=>{const r={};def.cols.forEach(c=>{let v=card.querySelector(`[data-c="${c.c}"]`).value.trim();if(c.t==='number'&&v!==''){v=Number(v.replace(',','.'));if(isNaN(v))v=''}if(c.t==='url'&&v&&!/^https?:\/\//i.test(v))v='https://'+v;r[c.c]=v});return r}).filter(r=>r.name);continue}
  const el=frm.elements[f.k];if(!el)continue;let v=el.value.trim();
  if(f.req&&!v){el.focus();toast(`Completá “${f.l}”.`);return null}
  if(f.t==='number'&&v!==''){v=Number(v.replace(',','.'));if(isNaN(v)){el.focus();toast(`“${f.l}” tiene que ser un número.`);return null}}
  out[f.k]=v;
 }
 if(editing.col==='injuries'&&out.status==='Alta'&&!out.returned)out.returned=today();
 if(out.start&&out.end&&out.end<out.start){toast('La fecha de fin tiene que ser posterior al inicio.');return null}
 return out;
}
function submitForm(e){
 e.preventDefault();if(!editing)return;const vals=readForm();if(!vals)return;
 const now=new Date().toISOString();const {key,col,id}=editing;const fixed=SCHEMA[key].fixed||{};let p,newId=null;
 if(id){const old=R[col].find(x=>x.id===id)||{};const body={...old,...vals,...fixed,editBy:me.uid,editAt:now};delete body.id;p=setDoc(doc(db,col,id),body);
  if(col==='routines'&&old.shareId)setDoc(doc(db,'public',old.shareId),publicRoutine(body)).catch(()=>{})}
 else{if((col==='players'||SQUAD_COLS.includes(col))&&!vals.squad)vals.squad=sq();const ref=doc(collection(db,col));newId=ref.id;p=setDoc(ref,{...vals,...fixed,by:me.uid,at:now})}
 p.catch(err=>toast(err&&err.code==='permission-denied'&&NEW_COLS.includes(col)?'Falta actualizar las reglas de Firebase para guardar esto.':errMsg(err)));
 if(key==='gymroutines'){const old=id?S[col].find(x=>x.id===id):null;const ids=new Set([...(vals.assigned||[]),...((old&&old.assigned)||[])]);setTimeout(()=>ids.forEach(pid=>{const pp=pl(pid);if(pp&&pp.linkId)syncPlink(pp)}),600)}
 closeModal();toast(navigator.onLine?(id?'Cambios guardados':'Guardado'):'Guardado en el teléfono. Se sincroniza cuando vuelva la señal.');
 if(col==='injuries'&&!id){const rl=injRelapse({...vals,id:'_new'});if(rl)setTimeout(()=>toast(`Ojo: es una recaída. Tuvo alta de ${rl.zone} hace ${daysBetween(rl.returned,vals.date)} días.`),900)}
 if(col==='sessions'&&vals.date>=today()){const sid=id||newId;const old=id?R.sessions.find(x=>x.id===id)||{}:{};setTimeout(()=>sessSaved({...old,...vals,id:sid}),60)}
}
function showModal(){$('#modal').hidden=false;document.body.style.overflow='hidden'}
function closeModal(){$('#modal').hidden=true;document.body.style.overflow='';editing=null}
function del(btn){
 if(!btn.classList.contains('armed')){btn.classList.add('armed');btn.textContent='¿Confirmar?';setTimeout(()=>{btn.classList.remove('armed');btn.textContent='Borrar'},4000);return}
 const {col,id}=btn.dataset;const old=R[col]&&R[col].find(x=>x.id===id);
 if(col==='routines'&&old&&old.shareId)deleteDoc(doc(db,'public',old.shareId)).catch(()=>{});
 if(col==='players'&&old&&old.linkId)deleteDoc(doc(db,'plinks',old.linkId)).catch(()=>{});
 deleteDoc(doc(db,col,id)).catch(err=>toast(errMsg(err)));toast('Borrado');closeDoc();if(['exercises','players','mesos','micros'].includes(col))closeModal();
}

/* ---------- planificación ---------- */
const TYPE_LOAD={Ordinario:'Media',Carga:'Alta',Impacto:'Muy alta',Ajuste:'Media',Competitivo:'Media','Recuperación':'Baja'};
const PHASE_CL={Pretemporada:'ph-pre',Precompetitivo:'ph-prec',Competitivo:'ph-comp','Transición':'ph-tr'};
const MICRO_AREAS=[['objFis','Físico'],['objTec','Técnico'],['objTac','Táctico'],['objABP','Pelota parada']];
let planScrolled=false;
const microMatches=c=>S.matches.filter(m=>inRange(m.date,c)).sort((a,b)=>(a.date+(a.time||'')).localeCompare(b.date+(b.time||'')));
function mdCode(d){
 const ms=[...new Set(S.matches.filter(m=>m.date).map(m=>m.date))].sort();
 if(ms.includes(d))return 'MD';
 const nx=ms.find(x=>x>d),pv=[...ms].reverse().find(x=>x<d);const to=nx?daysBetween(d,nx):99,since=pv?daysBetween(pv,d):99;
 if(since<=2&&to>=3)return 'MD+'+since;
 if(to<=6)return 'MD-'+to;
 if(since<=3)return 'MD+'+since;
 return '';
}
const microLoad=c=>S.sessions.filter(s=>inRange(s.date,c)).reduce((a,s)=>a+(load(s)||0),0);
function loadAvg(){const v=S.micros.map(microLoad).filter(x=>x>0);return v.length>=3?v.reduce((a,b)=>a+b,0)/v.length:0}
function loadLevel(v,avg){if(!v||!avg)return null;const r=v/avg;return r<0.8?'Baja':r<1.05?'Media':r<1.3?'Alta':'Muy alta'}
function microDays(c){const out=[];if(!c.start||!c.end)return out;for(let d=c.start;d<=c.end&&out.length<21;d=addDays(d,1))out.push(d);return out}
function dayGrid(c,NUM){
 const t=today();
 return `<div class="mdays">${microDays(c).map(d=>{const code=mdCode(d);const ss=sessOrder().filter(s=>s.date===d);const m=S.matches.find(x=>x.date===d);
  const act=ss.filter(s=>!s.cancel);
  return `<div class="md-day${d===t?' today':''}${m?' match':''}${ss.length&&!act.length?' off':''}"><div class="md-h"><b>${DOW[parse(d).getDay()]}</b><span class="num">${fd(d)}</span>${code?`<span class="pill ${code==='MD'?'warn':code.startsWith('MD+')?'':'acc'}">${code}</span>`:''}</div>
  ${m?`<div class="md-m">vs ${esc(m.rival)}${m.time?' · '+esc(m.time)+' h':''}</div>`:''}
  ${ss.map(s=>s.cancel?`<button class="chip cx" type="button" data-act="sheet" data-id="${s.id}"><b>Suspendida</b><span class="cx-t">${esc(s.type||'Sesión')}</span> · ${esc(cxShort(s))}</button>`:`<button class="chip" type="button" data-act="sheet" data-id="${s.id}"><b>N° ${NUM[s.id]}</b>${esc(s.type||'Sesión')}${hasAtt(s)?' ✓':''}</button>`).join('')}
  ${!m&&!act.length?`<button class="chip add" type="button" data-act="add" data-col="sessions" data-date="${d}" aria-label="Agregar sesión el ${fd(d)}">+ Sesión</button>`:''}</div>`}).join('')}</div>`;
}
function loadCmp(c,avg){
 const ld=microLoad(c),real=loadLevel(ld,avg);if(!c.plannedLoad&&!ld)return '';
 const i=LOADS.indexOf(c.plannedLoad),j=LOADS.indexOf(real);
 const tag=i<0||j<0?'':j===i?'<span class="pill ok">Como se planificó</span>':j>i?'<span class="pill amber">Más de lo planificado</span>':'<span class="pill">Menos de lo planificado</span>';
 return `<span>${c.plannedLoad?`Planificada: <b>${esc(c.plannedLoad)}</b>`:''}${c.plannedLoad&&ld?' · ':''}${ld?(real?`Real: <b>${real}</b> (${ld.toLocaleString('es-AR')})`:`Real: ${ld.toLocaleString('es-AR')} <span style="color:var(--muted)">(se compara desde el 3.er microciclo con RPE)</span>`):''}</span>${tag}`;
}
function seasonBar(){
 const ms=sortStart(S.mesos).filter(m=>m.start&&m.end);if(!ms.length)return '';
 const a=ms[0].start,b=ms[ms.length-1].end,tot=daysBetween(a,b)+1,t=today();
 const pos=d=>Math.max(0,Math.min(100,daysBetween(a,d)/tot*100));
 const months=[];let d=parse(a);d=new Date(d.getFullYear(),d.getMonth()+1,1);while(iso(d)<=b){months.push(iso(d));d=new Date(d.getFullYear(),d.getMonth()+1,1)}
 const MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
 const mt=S.matches.filter(m=>m.date>=a&&m.date<=b);
 return `<div class="panel"><h3>Temporada <small>${fdy(a)} – ${fdy(b)}</small></h3><div class="body"><div class="sbar">
  <div class="sb-track">${ms.map(m=>{const w=(daysBetween(m.start,m.end)+1)/tot*100;return `<button class="sb-seg ${PHASE_CL[m.phase]||''}" type="button" data-act="mesogo" data-id="${m.id}" style="left:${pos(m.start)}%;width:${w}%" title="${esc(m.name)}">${w>9?`<span>${esc(m.name)}</span>`:''}</button>`}).join('')}
  ${t>=a&&t<=b?`<span class="sb-today" style="left:${pos(t)}%"><span>Hoy</span></span>`:''}</div>
  <div class="sb-dots">${mt.map(m=>`<span class="sb-dot${isNum(m.gf)?' played':''}" style="left:${pos(m.date)}%" title="${fd(m.date)} vs ${esc(m.rival)}"></span>`).join('')}</div>
  <div class="sb-months">${months.map(x=>`<span style="left:${pos(x)}%">${MES[parse(x).getMonth()]}</span>`).join('')}</div></div>
  <div class="sb-legend">${Object.entries(PHASE_CL).map(([k,v])=>`<span><i class="${v}"></i>${k}</span>`).join('')}<span><i class="sb-dot-l"></i>Partido</span></div></div></div>`;
}
function vPlan(){
 const h=`<div class="bar"><div><h2>Planificación</h2><p>Mesociclos, microciclos de partido a partido y sesiones. Cada sesión se ubica sola en su microciclo según la fecha.</p></div><div class="tools"><button class="btn" type="button" data-act="gyear">Armar con la guía</button><button class="btn primary" type="button" data-act="planadd">+ Agregar</button></div></div>`;
 const ms=sortStart(S.mesos), mcs=sortStart(S.micros);
 if(!ms.length&&!mcs.length)return h+`<div class="empty"><strong>Armá la temporada</strong><p>Empezá por un mesociclo (por ejemplo, la pretemporada) y dividilo en microciclos de partido a partido. Después creá las sesiones de cada microciclo.</p><div class="tools" style="justify-content:center"><button class="btn primary" type="button" data-act="gyear">Armar la temporada con la guía</button><button class="btn" type="button" data-act="planadd">+ Agregar</button></div></div>`;
 const NUM=sessNums(),t=today(),avg=loadAvg();
 const microBlock=c=>{const all=S.sessions.filter(s=>inRange(s.date,c));const ss=all.filter(s=>!s.cancel);const ncx=all.length-ss.length;const ld=microLoad(c);const cur=inRange(t,c);const mm=microMatches(c);
  const matchTxt=mm.length?mm.map(m=>`vs ${esc(m.rival)}${m.venue?' ('+esc(m.venue.toLowerCase())+')':''} · ${DOW[parse(m.date).getDay()]} ${fd(m.date)}`).join(' · '):c.match?esc(c.match):'';
  const lc=loadCmp(c,avg);
  return `<div class="mc click${cur?' cur':''}" data-act="micro" data-id="${c.id}"><div class="k">MC ${microNum(c)}<small>${fd(c.start)}–${fd(c.end)}</small>${cur?'<span class="pill acc">Esta semana</span>':''}</div>
  <div class="main" style="min-width:0"><div class="t" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${c.type?`<span class="pill acc">${esc(c.type)}</span>`:''}${matchTxt?`<span style="font-weight:600">${matchTxt}</span>`:''}</div>${c.focus?`<div style="font-size:14px;margin-top:2px">${esc(c.focus)}</div>`:''}
  ${dayGrid(c,NUM)}
  <div class="mc-foot">${ss.length} sesi${ss.length===1?'ón':'ones'}${ncx?` · <span class="cx-n">${ncx} ${plural(ncx,'suspendida','suspendidas')}</span>`:''}${ld?` · carga ${ld.toLocaleString('es-AR')} (RPE × min)`:''}${lc?`<span class="mc-load">${lc}</span>`:''}</div></div></div>`};
 let out=h+seasonBar();
 ms.forEach(m=>{const own=mcs.filter(c=>inRange(c.start,m));const weeks=Math.round((daysBetween(m.start,m.end)+1)/7);const past=m.end<t;const cur=inRange(t,m);
  out+=`<details class="panel meso" id="meso-${m.id}" ${past?'':'open'}><summary class="meso-head"><div class="ttl"><div><div class="eyebrow">Mesociclo ${mesoNum(m)}${m.phase?' · '+esc(m.phase):''}${cur?' · en curso':past?' · terminado':''}</div><h4>${esc(m.name)}</h4><div class="mono" style="font-size:13px;color:var(--muted)">${fdy(m.start)} – ${fdy(m.end)} · ${weeks} semana${weeks!==1?'s':''} · ${own.length} microciclo${own.length!==1?'s':''}</div></div><button class="btn ghost sm" type="button" data-act="meso" data-id="${m.id}">Opciones</button></div>${m.objective?`<div style="white-space:pre-wrap;font-size:14px">${esc(m.objective)}</div>`:''}</summary>
  ${own.length?own.map(microBlock).join(''):`<div style="padding:12px 16px;color:var(--muted);font-size:14px">Sin microciclos todavía. <button class="linkbtn" type="button" data-act="add" data-col="micros" data-date="${m.start}">+ Microciclo</button></div>`}</details>`});
 const orphan=mcs.filter(c=>!ms.some(m=>inRange(c.start,m)));
 if(orphan.length)out+=`<div class="panel"><div class="meso-head"><h4>Microciclos sin mesociclo</h4><div style="font-size:13px;color:var(--muted)">Creá un mesociclo que cubra estas fechas para agruparlos.</div></div>${orphan.map(microBlock).join('')}</div>`;
 const loose=S.sessions.filter(s=>!microOf(s.date)).length;
 if(loose&&mcs.length)out+=`<p style="margin:0;font-size:13px;color:var(--muted)">${loose} sesi${loose>1?'ones':'ón'} con fecha fuera de los microciclos. Las ves en la pestaña Sesiones.</p>`;
 return out;
}
function openPlanAdd(){
 $('#mTitle').textContent='Agregar';
 $('#mBody').innerHTML=`<div class="pick3">${[['mesos','Mesociclo','Una etapa de varias semanas: pretemporada, competitivo…'],['micros','Microciclo','De partido a partido, o una semana en pretemporada.'],['sessions','Sesión','Un entrenamiento con sus tareas.']].map(o=>`<button class="pick" type="button" data-act="add" data-col="${o[0]}"><b>${o[1]}</b><span>${o[2]}</span></button>`).join('')}</div>`;
 showModal();
}
function openMeso(id){
 const m=S.mesos.find(x=>x.id===id);if(!m)return;const own=S.micros.filter(c=>inRange(c.start,m));const ld=own.reduce((a,c)=>a+microLoad(c),0);const ss=S.sessions.filter(s=>inRange(s.date,m)&&!s.cancel).length;
 $('#mTitle').textContent='Mesociclo '+mesoNum(m);
 $('#mBody').innerHTML=`<div class="det-sec" style="margin-top:0"><div style="font-family:var(--f-display);font-size:26px;font-weight:700;text-transform:uppercase;line-height:1.05">${esc(m.name)}</div><div class="mini" style="margin-top:10px">${[['Etapa',m.phase],['Fechas',fdy(m.start)+' – '+fdy(m.end)],['Microciclos',String(own.length)],['Sesiones',String(ss)],['Carga total',ld?ld.toLocaleString('es-AR')+' (RPE × min)':'']].filter(x=>x[1]).map(f=>`<div><span style="color:var(--muted)">${f[0]}</span><span>${esc(f[1])}</span></div>`).join('')}</div></div>
 ${m.objective?`<div class="det-sec"><h4>Objetivos</h4><div style="white-space:pre-wrap">${esc(m.objective)}</div></div>`:''}${m.notes?`<div class="det-sec"><h4>Notas</h4><div style="white-space:pre-wrap">${esc(m.notes)}</div></div>`:''}
 <div class="formacts"><button class="btn danger" type="button" data-act="del" data-col="mesos" data-id="${id}">Borrar</button><button class="btn" type="button" data-act="add" data-col="micros" data-date="${m.start}">+ Microciclo</button><button class="btn primary" type="button" data-act="edit" data-col="mesos" data-id="${id}">Editar</button></div>`;
 showModal();
}
function nextMicro(c){const L=sortStart(S.micros);const i=L.findIndex(x=>x.id===c.id);return i>=0?L[i+1]:null}
function openMicro(id){
 const c=S.micros.find(x=>x.id===id);if(!c)return;const NUM=sessNums();const mm=microMatches(c);const lc=loadCmp(c,loadAvg());
 const areas=MICRO_AREAS.filter(a=>c[a[0]]);
 $('#mTitle').textContent=`Microciclo ${microNum(c)} · ${fd(c.start)}–${fd(c.end)}`;
 $('#mBody').innerHTML=`<div class="mini">${[['Tipo',esc(c.type||'')],['Partido',mm.map(m=>`vs ${esc(m.rival)} · ${DOW[parse(m.date).getDay()]} ${fd(m.date)}${m.time?' · '+esc(m.time)+' h':''}`).join('<br>')||esc(c.match||'')],['Carga',lc]].filter(x=>x[1]).map(f=>`<div><span style="color:var(--muted)">${f[0]}</span><span class="mc-load" style="margin:0">${f[1]}</span></div>`).join('')}</div>
 ${c.focus?`<div class="det-sec"><h4>Objetivo general</h4><div>${esc(c.focus)}</div></div>`:''}
 ${areas.length?`<div class="det-sec"><h4>Objetivos por área</h4><div class="mini">${areas.map(a=>`<div style="display:grid;gap:2px"><span style="color:var(--muted);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em">${a[1]}</span><span style="white-space:pre-wrap">${esc(c[a[0]])}</span></div>`).join('')}</div></div>`:''}
 <div class="det-sec"><h4>Día por día</h4>${dayGrid(c,NUM)}</div>
 ${c.notes?`<div class="det-sec"><h4>Notas</h4><div style="white-space:pre-wrap">${esc(c.notes)}</div></div>`:''}
 <div class="formacts"><button class="btn danger" type="button" data-act="del" data-col="micros" data-id="${id}">Borrar</button><button class="btn" type="button" data-act="gmicro" data-id="${id}">Sesiones guía</button><button class="btn" type="button" data-act="mcopy" data-id="${id}">Copiar al siguiente</button><button class="btn" type="button" data-act="msheet" data-id="${id}">Planilla semanal</button><button class="btn primary" type="button" data-act="edit" data-col="micros" data-id="${id}">Editar</button></div>`;
 showModal();
}
function copyMicro(btn){
 const c=S.micros.find(x=>x.id===btn.dataset.id);if(!c)return;const nx=nextMicro(c);
 if(!nx){toast('No hay un microciclo siguiente: crealo primero.');return}
 const src=sessOrder().filter(s=>inRange(s.date,c)&&!s.cancel);if(!src.length){toast('Este microciclo no tiene sesiones para copiar.');return}
 const have=S.sessions.filter(s=>inRange(s.date,nx)&&!s.cancel).length;
 if(have&&!btn.classList.contains('armed')){btn.classList.add('armed');btn.textContent=`El siguiente ya tiene ${have}. ¿Copiar igual?`;setTimeout(()=>{btn.classList.remove('armed');btn.textContent='Copiar al siguiente'},5000);return}
 const off=daysBetween(c.start,nx.start),now=new Date().toISOString();let n=0;
 src.forEach(s=>{const d=addDays(s.date,off);if(d>nx.end)return;const body={...s,date:d,squad:s.squad||sq(),by:me.uid,at:now};['id','att','attendance','rpe','shareId','editBy','editAt','cancel','cancelNote','cancelBy','cancelAt','movedFrom','movedAt'].forEach(k=>delete body[k]);setDoc(doc(collection(db,'sessions')),body).catch(err=>toast(errMsg(err)));n++});
 closeModal();toast(`${n} ${plural(n,'sesión copiada','sesiones copiadas')} al microciclo ${microNum(nx)}`);
}
function microSheetData(c){const NUM=sessNums();return microDays(c).map(d=>{const code=mdCode(d);const ss=sessOrder().filter(s=>s.date===d);const m=S.matches.find(x=>x.date===d);return {d,code,ss,m,NUM}})}
function openMicroSheet(id){
 const c=S.micros.find(x=>x.id===id);if(!c)return;const rows=microSheetData(c);const mm=microMatches(c);const areas=MICRO_AREAS.filter(a=>c[a[0]]);
 const meta=[['Fechas',fdy(c.start)+' – '+fdy(c.end)],['Tipo',c.type],['Carga planificada',c.plannedLoad],['Partido',mm.map(m=>`vs ${m.rival} · ${DOW[parse(m.date).getDay()]} ${fd(m.date)}${m.time?' · '+m.time+' h':''}`).join(' · ')||c.match]].filter(x=>x[1]);
 const html=`${sheetHead('Microciclo '+microNum(c)+(squads().length>1?' · '+esc(sqName()):''))}
 <div class="sh-meta">${meta.map(m=>`<div><span class="k">${m[0]}</span><b>${esc(m[1])}</b></div>`).join('')}</div>
 ${c.focus?`<div class="sh-sec"><h4>Objetivo</h4><p style="margin:0">${esc(c.focus)}</p></div>`:''}
 ${areas.length?`<div class="sh-sec"><h4>Objetivos por área</h4><div class="sh-areas">${areas.map(a=>`<div><span class="k">${a[1]}</span><div style="white-space:pre-wrap">${esc(c[a[0]])}</div></div>`).join('')}</div></div>`:''}
 <div class="sh-sec"><h4>Día por día</h4><div class="tablewrap sh-table"><table><thead><tr><th>Día</th><th></th><th>Hora</th><th>Sesión</th><th class="r" title="Parecido al partido">Esp.</th><th class="r">Min</th></tr></thead><tbody>${rows.map(r=>r.m?`<tr class="sh-match"><td><b>${DOW[parse(r.d).getDay()]} ${fd(r.d)}</b></td><td>MD</td><td class="num">${esc(r.m.time||'')}</td><td colspan="3"><b>Partido vs ${esc(r.m.rival)}</b>${r.m.venue?' · '+esc(r.m.venue):''}</td></tr>`:r.ss.length?r.ss.map((s,i)=>`<tr><td>${i?'':`<b>${DOW[parse(r.d).getDay()]} ${fd(r.d)}</b>`}</td><td>${i?'':esc(r.code)}</td><td class="num">${esc(s.time||'')}</td><td>${s.cancel?`<b>Suspendida</b> · <s>${esc(s.type||'Sesión')}</s> (${esc(cxShort(s).toLowerCase())})`:`<b>N° ${r.NUM[s.id]} · ${esc(s.type||'Sesión')}</b>`}${!s.cancel&&s.focus?`<div style="color:var(--muted)">${esc(s.focus)}</div>`:''}</td><td class="r num">${!s.cancel&&sessSpec(s)?nf1(sessSpec(s).v):''}</td><td class="r num">${sessDuration(s)||''}</td></tr>`).join(''):`<tr><td><b>${DOW[parse(r.d).getDay()]} ${fd(r.d)}</b></td><td>${esc(r.code)}</td><td></td><td style="color:var(--muted)">Libre</td><td></td><td></td></tr>`).join('')}</tbody></table></div>${(()=>{const L=rows.flatMap(r=>r.ss).filter(s=>!s.cancel).map(sessSpec).filter(Boolean);if(!L.length)return '';const mn=L.reduce((a,x)=>a+x.min,0);return `<p style="margin:6px 0 0;font-size:14px">Especificidad de la semana: <b>${nf1(L.reduce((a,x)=>a+x.v*x.min,0)/mn)} de 10</b> <span class="g-sub">(promedio por minutos de tarea; 10 es el partido)</span></p>`})()}${(()=>{const ss=rows.flatMap(r=>r.ss).filter(s=>!s.cancel);const mt=ss.reduce((a,s)=>a+(isNum(s.meters)?+s.meters:0),0),mm=ss.reduce((a,s)=>a+(isNum(s.metMeters)?+s.metMeters:0),0);return mt||mm?`<p style="margin:4px 0 0;font-size:14px">Metros de la semana: <b>${mt.toLocaleString('es-AR')}</b> totales${mm?` · <b>${mm.toLocaleString('es-AR')}</b> metabólicos`:''}</p>`:''})()}</div>`;
 const txt=[`Microciclo ${microNum(c)} (${fd(c.start)} al ${fd(c.end)})${c.focus?'\n'+c.focus:''}`,...rows.map(r=>`${DOW[parse(r.d).getDay()]} ${fd(r.d)}${r.code?' · '+r.code:''}: `+(r.m?`Partido vs ${r.m.rival}${r.m.time?' '+r.m.time+' h':''}`:r.ss.length?r.ss.map(s=>s.cancel?`${s.type||'Sesión'} (suspendida)`:`${s.time?s.time+' h ':''}${s.type||'Sesión'}${s.focus?' ('+s.focus+')':''}`).join(' / '):'Libre'))].join('\n');
 openDoc(html,`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><a class="btn primary" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Enviar por WhatsApp</a><button class="btn" type="button" data-act="print">Descargar PDF</button></div></div>`);
}

/* ---------- guía de planificación ---------- */
const GT=[['year','Año completo'],['week','Microciclo'],['sess','Sesiones guía'],['tasks','Trabajos por día'],['calc','Calculadoras'],['warm','Entrada en calor'],['res','Resistencia'],['ssg','Juegos reducidos'],['sprint','Velocidad'],['gym','Gimnasio'],['plio','Pliometría'],['tests','Evaluaciones'],['data','Datos a registrar']];
const GGROUPS=[['Planificar',['year','week','sess','tasks','calc']],['Capacidades',['warm','res','ssg','sprint','gym','plio']],['Control',['tests','data']]];
const gLabel=k=>(GT.find(x=>x[0]===k)||GT[0])[1];
const gset=()=>({matchDay:0,match2:-1,trainDays:[1,2,3,4,5],time:'19:00',period:'C',model:'A',gps:false,...(club.guide||{})});
function saveGuide(patch){club={...club,guide:{...gset(),...patch}};setDoc(doc(db,'config','club'),{...club}).catch(()=>{});render()}
function setGTab(k){if(!GT.some(x=>x[0]===k))k='year';guideTab=k;try{localStorage.setItem('ct_gtab',k)}catch(_){};render()}
/* período y día de partido automáticos */
const PH2P={Pretemporada:'PG',Precompetitivo:'PE',Competitivo:'C','Transición':'T'};
function autoPeriod(){const t=today();const c=microOf(t);if(c)return periodOfMicro(c);const m=mesoOf(t);return (m&&PH2P[m.phase])||null}
const gAutoP=()=>gset().perAuto!==false&&autoPeriod();
const gP=()=>gAutoP()||gset().period;
function autoMD(){const nm=nextMatch();return nm&&daysBetween(today(),nm.date)<=7?nm:null}
const gMDauto=()=>gset().mdAuto!==false&&autoMD();
const gMD=()=>{const nm=gMDauto();return nm?parse(nm.date).getDay():gset().matchDay};
const WD=[1,2,3,4,5,6,0];
const dayOpts=(v,none)=>(none?`<option value="-1" ${v<0?'selected':''}>${none}</option>`:'')+WD.map(d=>`<option value="${d}" ${v===d?'selected':''}>${DAYS[d]}</option>`).join('');
const MODELS={A:'Modelo A · recuperación en MD+1',B:'Modelo B · MD+1 libre'};
const modelOpts=v=>Object.keys(MODELS).map(k=>`<option value="${k}" ${v===k?'selected':''}>${MODELS[k]}</option>`).join('');
const perOpts=v=>['PG','PE','C','T'].map(p=>`<option value="${p}" ${v===p?'selected':''}>${PERIOD_NAME[p]}</option>`).join('');
const dayChecks=(sel,attr)=>`<div class="g-days">${WD.map(d=>`<label><input type="checkbox" ${attr} value="${d}" id="${attr}_${d}" ${sel.includes(d)?'checked':''}><span>${DAYS[d].slice(0,3)}</span></label>`).join('')}</div>`;
const mdPill=e=>`<span class="pill ${e.code==='MD'?'warn':e.train?'acc':''}">${esc(mdLabel(e.code||'Libre'))}</span>`;
function gPeriodCtl(){const a=autoPeriod(),g=gset(),on=!!gAutoP();
 return `<div class="fld"><label for="gPeriod">Período</label><select class="flt" id="gPeriod">${a?`<option value="auto" ${on?'selected':''}>Según Planificación · ${PERIOD_NAME[a]}</option>`:''}${['PG','PE','C','T'].map(p=>`<option value="${p}" ${!on&&g.period===p?'selected':''}>${PERIOD_NAME[p]}</option>`).join('')}</select></div>`}
function gMatchCtl(){const nm=autoMD(),g=gset(),on=!!gMDauto();
 return `<div class="fld"><label for="gMatch">Día de partido</label><select class="flt" id="gMatch">${nm?`<option value="auto" ${on?'selected':''}>Según Partidos · ${DAYS[parse(nm.date).getDay()]} vs ${esc(nm.rival||'')}</option>`:''}${WD.map(d=>`<option value="${d}" ${!on&&g.matchDay===d?'selected':''}>${DAYS[d]}</option>`).join('')}</select></div>`}
/* notas del cuerpo técnico */
const gNote=k=>(club.gnotes||{})[k]||null;
function gNotesHTML(k){const n=gNote(k);
 return n&&n.txt?`<div class="panel g-notes"><h3>Notas del cuerpo técnico <button class="btn ghost sm" type="button" data-act="gnote" data-k="${k}">Editar</button></h3><div class="body"><div style="white-space:pre-wrap">${esc(n.txt)}</div><div class="g-sub" style="margin-top:6px">Escrito por ${esc(pname(n.by))} · ${ago(n.at)}</div></div></div>`
 :`<div class="g-addnote"><button class="linkbtn" type="button" data-act="gnote" data-k="${k}">+ Nota del cuerpo técnico para esta sección</button></div>`}
function openGNote(k){const n=gNote(k);
 $('#mTitle').textContent='Notas · '+gLabel(k);
 $('#mBody').innerHTML=`<form class="form" id="gnFrm" data-k="${k}" novalidate><div class="fld full"><label for="gn_txt">Cómo lo hacemos nosotros</label><textarea id="gn_txt" rows="7" placeholder="Ej.: en MD-4 usamos la cancha auxiliar. Los juegos reducidos los hacemos con arcos chicos.">${esc(n?n.txt:'')}</textarea><span class="hint">La ve todo el cuerpo técnico. Dejala vacía para borrarla.</span></div><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar nota</button></div></form>`;
 showModal();
}
function saveGNote(f){const k=f.dataset.k,txt=$('#gn_txt').value.trim();const gn={...(club.gnotes||{})};
 if(txt)gn[k]={txt,by:me.uid,at:new Date().toISOString()};else delete gn[k];
 club={...club,gnotes:gn};setDoc(doc(db,'config','club'),{...club}).catch(err=>toast(errMsg(err)));closeModal();toast(txt?'Nota guardada':'Nota borrada');render();
}
function vGuide(){
 if(!GT.some(x=>x[0]===guideTab))guideTab='year';
 return `<div class="bar"><div><h2>Guía</h2><p>Estructura de referencia para planificar el año. Los valores son puntos de partida: ajustalos a tu plantel y a tu criterio.</p></div><div class="tools"><button class="btn primary" type="button" data-act="gyear">Armar la temporada</button></div></div>
 <div class="gnav">${GGROUPS.map(([g,ks])=>`<div class="gnav-g"><span class="gnav-l">${g}</span><div class="subnav">${ks.map(k=>`<button class="sub ${guideTab===k?'on':''}" type="button" data-act="gtab" data-k="${k}">${gLabel(k)}</button>`).join('')}</div></div>`).join('')}</div>
 <div class="gnav-m fld"><label for="gTabSel">Sección de la guía</label><select class="flt" id="gTabSel">${GGROUPS.map(([g,ks])=>`<optgroup label="${g}">${ks.map(k=>`<option value="${k}" ${guideTab===k?'selected':''}>${gLabel(k)}</option>`).join('')}</optgroup>`).join('')}</select></div>`
 +gNotesHTML(guideTab)
 +({year:gYear,week:gWeek,sess:gSess,tasks:gTasks,calc:gCalc,warm:gWarm,res:gRes,ssg:gSsg,gym:gGym,sprint:gSprint,plio:gPlio,tests:gTests,data:gData}[guideTab]||gYear)();
}
let gHelpOpen=null;
function gYear(){
 if(gHelpOpen==null){gHelpOpen=true;try{gHelpOpen=!localStorage.getItem('ct_ghelp');localStorage.setItem('ct_ghelp','1')}catch(_){}}const open=gHelpOpen;
 return `<details class="panel g-help" id="gHelp" ${open?'open':''}><summary><h3>Cómo usar la guía <small></small></h3></summary><div class="body"><ol class="g-steps"><li><b>Armar la temporada:</b> ponés las fechas y el día de partido, y se crean los mesociclos y los microciclos: uno por semana en la pretemporada y de partido a partido en la competencia.</li><li><b>Sesiones guía:</b> en Planificación, cada microciclo tiene ese botón. Elegís si esa semana hay uno o dos partidos y qué día, y se arman las sesiones con objetivos, materiales y tareas.</li><li><b>La guía sabe en qué momento estás:</b> toma la etapa de Planificación y el día del próximo partido de Partidos. Si querés ver otra etapa, la elegís arriba de cada sección.</li><li><b>Ajustar:</b> todo lo que se crea se puede editar, duplicar o borrar como cualquier sesión, y cada sección tiene lugar para las notas del cuerpo técnico.</li></ol></div></details>
 <div class="tools"><button class="btn" type="button" data-act="gpdf" data-k="year">Descargar PDF del plan del año</button></div>
 ${gShort()}
 ${PERIODS.map((p,i)=>`<div class="panel"><div class="meso-head"><div class="eyebrow">Etapa ${i+1} · ${esc(p.when)}${gP()===p.id?' · <b>ahora</b>':''}</div><h4>${esc(p.name)}</h4></div><div class="body g-cols"><div><h5>Objetivos</h5><ul>${p.goals.map(v=>`<li>${esc(v)}</li>`).join('')}</ul></div><div class="g-kv">${[['Campo',p.field],['Gimnasio',p.gym],['Sprint',p.sprint],['Carga',p.load],['Evaluaciones',p.tests]].map(r=>`<div><span class="k">${r[0]}</span><span>${esc(r[1])}</span></div>`).join('')}</div></div></div>`).join('')}`;
}
function weekModel(){
 const g=gset(),per=gP(),md=gMD(),autoM=!!gMDauto(),m2=autoM&&md!==g.matchDay?-1:g.match2,hasM=per==='PE'||per==='C';
 if(per==='T')return {per,trans:true};
 const lay=weekLayout({period:per,matchDay:md,match2:m2,trainDays:g.trainDays,gweek:2,model:g.model});
 const two=per==='C'&&m2>=0&&m2!==md;
 const rows=lay.map(e=>{
  if(e.code==='MD')return `<tr><td><b>${DAYS[e.wd]}</b></td><td>${mdPill(e)}</td><td colspan="5"><b>${per==='PE'?'Amistoso':'Partido'}</b>. Datos del día: bienestar, convocados, minutos jugados y RPE después del partido.</td></tr>`;
  if(!e.train)return `<tr><td><b>${DAYS[e.wd]}</b></td><td>${e.code?mdPill(e):''}</td><td colspan="5" style="color:var(--muted)">${e.rest?'Día libre después del partido':'Sin entrenamiento'}</td></tr>`;
  const i=INFO[e.key];
  return `<tr><td><b>${DAYS[e.wd]}</b></td><td>${mdPill(e)}</td><td><b>${esc(i.t)}</b>${e.last?' + previa del partido':''}<div class="g-sub">${esc(i.goal)}</div></td><td>${esc(i.field)}${e.last?' Como es el último entrenamiento antes del partido, se suman pelota parada y estrategia.':''}</td><td>${esc(e.key==='MD-4'&&e.gym?'Fuerza de tren inferior antes del campo, porque no hay sesión en MD-5.':i.gym)}</td><td>${esc(i.sprint)}</td><td><b>${esc(i.load)}</b><div class="g-sub">RPE ${esc(i.rpe)}</div>${i.gps&&g.gps?`<div class="g-sub">GPS de referencia: ${esc(i.gps)}</div>`:''}</td></tr>`}).join('');
 const table=`<div class="tablewrap g-table sh-table"><table><thead><tr><th>Día</th><th>${per==='PG'?'Sesión':'MD'}</th><th>Qué se trabaja</th><th>Campo</th><th>Gimnasio</th><th>Sprint</th><th>Carga</th></tr></thead><tbody>${rows}</tbody></table></div>`;
 const note=(per==='PG'?'En la pretemporada general no hay partido: la semana alterna días de carga física con días de pelota. En la semana 1, los dos primeros días son de evaluaciones.':two?'Con dos partidos por semana casi no hay días de carga: se recupera, se activa y se compite. Los que juegan poco necesitan el compensatorio de MD+1 y algo de fuerza para no perder forma.':'MD es el día de partido. MD-4 es cuatro días antes y MD+1 es el día siguiente. Si cambia el día de partido, cambia toda la semana.')+(hasM&&g.model==='B'?(two?' Con dos partidos por semana se usa el modelo A, porque no hay lugar para un día libre.':' En el modelo B, el día siguiente al partido es libre y la recuperación con el compensatorio pasa a MD+2.'):'')+(g.gps?' Las referencias de GPS dependen de las zonas de velocidad de cada sistema.':'');
 return {per,hasM,table,note,md,autoM};
}
const TRANS_HTML=`<div class="panel"><h3>Transición</h3><div class="body"><div class="g-kv"><div><span class="k">Semanas 1 y 2</span><span>Descanso activo: sin entrenamientos de club. Otros deportes, caminatas, bicicleta.</span></div><div><span class="k">Desde la semana 3</span><span>Plan individual, 3 días por semana: 2 de gimnasio general y 1–2 de aeróbico suave de 20–30 min. En la última semana, progresiones de carrera.</span></div><div><span class="k">Gimnasio</span><span>Rutina “Guía · Transición (general)”, que podés mandarle a cada jugador desde Gimnasio.</span></div></div></div></div>`;
function gRealWeek(){
 const c=microOf(today());if(!c)return '';const NUM=sessNums();const per=periodOfMicro(c);const g=gset();
 const mm=microMatches(c);const m=mm[mm.length-1];const md=m?parse(m.date).getDay():-1;const eff=md<0?'PG':per;
 const lay=per==='T'?[]:weekLayout({period:eff,matchDay:md,match2:-1,trainDays:g.trainDays,gweek:per==='PG'&&c.gperiod==='PG'?c.gweek:2,model:g.model});
 const rows=microDays(c).map(d=>{const code=mdCode(d);const ss=sessOrder().filter(s=>s.date===d);const mt=S.matches.find(x=>x.date===d);const e=lay.find(v=>v.wd===parse(d).getDay());
  const prop=mt?`<b>Partido</b>`:e&&e.key?esc(INFO[e.key].t)+(e.last?' + previa':''):`<span style="color:var(--muted)">${per==='T'?'Plan individual':'Libre'}</span>`;
  const have=mt?`vs ${esc(mt.rival)}${mt.time?' · '+esc(mt.time)+' h':''}`:ss.length?ss.map(s=>s.cancel?`<span class="cx-t">${esc(s.type||'Sesión')}</span> <span class="pill">Suspendida</span>`:`<button class="linkbtn" type="button" data-act="sheet" data-id="${s.id}">N° ${NUM[s.id]} · ${esc(s.type||'Sesión')}</button>`).join('<br>'):`<span style="color:var(--muted)">—</span>`;
  return `<tr class="${d===today()?'g-today':''}"><td><b>${DOW[parse(d).getDay()]} ${fd(d)}</b>${code?` <span class="pill ${code==='MD'?'warn':code.startsWith('MD+')?'':'acc'}">${code}</span>`:''}</td><td>${have}</td><td>${prop}</td></tr>`}).join('');
 return `<div class="panel"><h3>Tu microciclo actual <small>MC ${microNum(c)} · ${fd(c.start)}–${fd(c.end)}${m?' · vs '+esc(m.rival):''}</small></h3><div class="tablewrap g-table g-real" style="border:0;border-radius:0"><table><thead><tr><th>Día</th><th>Cargado</th><th>La guía propone</th></tr></thead><tbody>${rows}</tbody></table></div><div class="body tools" style="gap:8px"><button class="btn primary sm" type="button" data-act="gmicro" data-id="${c.id}">Crear las sesiones guía de esta semana</button><button class="btn sm" type="button" data-act="tab" data-k="plan">Ver en Planificación</button></div></div>`;
}
function gWeek(){
 const g=gset(),W=weekModel(),hasM=W.hasM;
 const ctl=`<div class="g-ctl">${gPeriodCtl()}${hasM?`<div class="fld"><label for="gModel">Modelo de semana</label><select class="flt" id="gModel">${modelOpts(g.model)}</select></div>${gMatchCtl()}`:''}${W.per==='C'&&!W.autoM?`<div class="fld"><label for="gMatch2">Segundo partido en la semana</label><select class="flt" id="gMatch2">${dayOpts(g.match2,'No hay')}</select></div>`:''}<div class="fld"><span class="lb">Días de entrenamiento</span>${dayChecks(g.trainDays,'data-gday')}</div><div class="fld"><span class="lb">GPS</span><div class="g-days"><label><input type="checkbox" id="gGps" ${g.gps?'checked':''}><span>Mostrar referencias</span></label></div></div>${W.trans?'':`<button class="btn sm" type="button" data-act="gpdf" data-k="week">Descargar PDF</button>`}</div>`;
 if(W.trans)return gRealWeek()+ctl+TRANS_HTML;
 return gRealWeek()+`<h3 class="g-h">Modelo de la guía · ${esc(PERIOD_NAME[W.per])}</h3>`+ctl+W.table+`<p class="g-note">${W.note}</p>`;
}
/* PDF de la guía */
function guidePDF(k){
 let html;
 if(k==='week'){const W=weekModel();
  html=sheetHead('Modelo de semana · '+esc(PERIOD_NAME[W.per]))+`<div class="sh-meta"><div><div class="k">Modelo</div><div class="v">${esc(W.hasM?MODELS[gset().model]:'Sin partido')}</div></div>${W.hasM?`<div><div class="k">Día de partido</div><div class="v">${DAYS[W.md]}</div></div>`:''}<div><div class="k">Días de entrenamiento</div><div class="v">${gset().trainDays.map(d=>DAYS[d].slice(0,3)).join(', ')}</div></div></div><div class="sh-sec">${W.table}<p style="font-size:13px">${esc(W.note)}</p></div>${gNote('week')?`<div class="sh-sec"><h3>Notas del cuerpo técnico</h3><div style="white-space:pre-wrap">${esc(gNote('week').txt)}</div></div>`:''}`;
 }else{const ms=sortStart(S.mesos);
  html=sheetHead('Plan de la temporada')+(ms.length?`<div class="sh-sec"><h3>Mesociclos</h3><div class="tablewrap sh-table"><table><thead><tr><th>#</th><th>Mesociclo</th><th>Etapa</th><th>Fechas</th><th class="r">Sem.</th><th class="r">Micros</th><th>Objetivos</th></tr></thead><tbody>${ms.map((m,i)=>`<tr><td class="num">${i+1}</td><td><b>${esc(m.name)}</b></td><td>${esc(m.phase||'')}</td><td class="num">${fdy(m.start)} – ${fdy(m.end)}</td><td class="r num">${Math.round((daysBetween(m.start,m.end)+1)/7)}</td><td class="r num">${S.micros.filter(c=>inRange(c.start,m)).length}</td><td style="white-space:pre-wrap">${esc(m.objective||'')}</td></tr>`).join('')}</tbody></table></div></div>`:'')
  +`<div class="sh-sec"><h3>Referencia por etapa</h3>${PERIODS.map(p=>`<div class="sh-stage"><h4>${esc(p.name)} <small>${esc(p.when)}</small></h4><p><b>Objetivos:</b> ${esc(p.goals.join(' · '))}</p>${[['Campo',p.field],['Gimnasio',p.gym],['Sprint',p.sprint],['Carga',p.load],['Evaluaciones',p.tests]].map(r=>`<p><b>${r[0]}:</b> ${esc(r[1])}</p>`).join('')}</div>`).join('')}</div>`
  +(gNote('year')?`<div class="sh-sec"><h3>Notas del cuerpo técnico</h3><div style="white-space:pre-wrap">${esc(gNote('year').txt)}</div></div>`:'');
 }
 openDoc(html,`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`);
}
const gPer=()=>{const p=gP();return p==='T'?'C':p};
function taskTable(tasks){return `<div class="tablewrap sh-table"><table><thead><tr><th>Parte</th><th>Tarea</th><th>Organización</th><th>Espacio</th><th class="r">Min</th></tr></thead><tbody>${tasks.map(t=>`<tr><td>${esc(t.part)}</td><td><div class="t-name">${esc(t.name)}</div>${t.desc?`<div class="t-desc">${esc(t.desc)}</div>`:''}</td><td>${esc(t.org||'')}</td><td>${esc(t.space||'')}${m2Tag(t)}</td><td class="r num">${esc(t.time)}</td></tr>`).join('')}</tbody></table></div>`}
function gSess(){
 const per=gPer();const mB=gset().model==='B';const keys=TEMPLATE_KEYS.filter(k=>per==='PG'?/^(PG|EV)/.test(k):mB?/^B/.test(k):k.startsWith('MD'));
 return `<div class="g-ctl">${gPeriodCtl()}${per==='PG'?'':`<div class="fld"><label for="gModel">Modelo de semana</label><select class="flt" id="gModel">${modelOpts(gset().model)}</select></div>`}<p class="g-note" style="flex:1;min-width:200px">Sesiones modelo para cada día. Abrí una para ver las tareas, o creá una sesión nueva a partir de ella.</p></div>
 <div class="panel">${keys.map(k=>{const s=sessionFor({key:k},per);return `<details class="g-det"><summary><span class="pill acc">${esc(mdLabel(k))}</span><span>${esc(INFO[k].t)}</span><span class="num g-sub" style="margin-left:auto">${s.duration} min · RPE ${esc(INFO[k].rpe)}</span></summary><div class="in"><div class="g-kv"><div><span class="k">Objetivos</span><span>${esc(INFO[k].obj.join(' · '))}</span></div><div><span class="k">Materiales</span><span>${esc(INFO[k].mat.join(', '))}</span></div><div><span class="k">Espacio</span><span>${esc(INFO[k].space)}</span></div></div>${taskTable(s.tasks)}<div><button class="btn primary" type="button" data-act="gtpl" data-k="${k}">Crear una sesión con esta guía</button></div></div></details>`}).join('')}</div>`;
}
function gTasks(){
 return `<p class="g-note">Opciones de trabajos técnicos y con pelota para cada día, con cantidad de jugadores, espacio, tiempos y pausas. Con <b>+ Sesión</b> lo sumás a una sesión. Espacio más chico y menos jugadores: más aceleraciones y frenos. Espacio más grande y más jugadores: más carrera a alta velocidad.</p>`
 +['MD+1','MD-5','MD-4','MD-3','MD-2','MD-1'].map(k=>`<div class="panel"><h3>${k} · ${esc(INFO[k].t)} <small>${esc(INFO[k].load)}</small></h3><div class="tablewrap g-table" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>Trabajo</th><th>Jugadores</th><th>Espacio</th><th>Tiempo</th><th>Pausa</th><th>Claves</th><th></th></tr></thead><tbody>${OPT[k].map((p,i)=>`<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.players)}</td><td class="num">${esc(p.space)}${m2Tag({name:p.name,org:p.players,space:p.space})}</td><td class="num">${esc(p.work)}</td><td class="num">${esc(p.rest)}</td><td>${esc(p.notes)}</td><td>${gAddBtn('opt',k,i)}</td></tr>`).join('')}</tbody></table></div></div>`).join('');
}
function gGym(){
 return `<p class="g-note">El gimnasio acompaña cada etapa. Cada rutina se puede agregar a tus rutinas de Gimnasio para editarla, asignarla y mandarla a los jugadores. Si no hay gimnasio, al final está la fuerza en campo.</p>
 ${rmPanel()}
 <div class="panel"><h3>Zonas de carga</h3><div class="tablewrap g-table" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>Objetivo</th><th>Carga</th><th>Repeticiones</th><th>Pausa</th><th>Claves</th></tr></thead><tbody>${GYM_ZONES.map(z=>`<tr><td><b>${esc(z[0])}</b></td><td class="num">${esc(z[1])}</td><td class="num">${esc(z[2])}</td><td>${esc(z[3])}</td><td>${esc(z[4])}</td></tr>`).join('')}</tbody></table></div></div>
 <div class="panel"><h3>Cómo se arma una sesión de fuerza</h3><div class="body"><p class="g-note" style="margin-bottom:10px">Se piensa en movimientos, no en músculos: rodilla dominante, cadera dominante, empuje, tracción y core. Los ejercicios a una pierna o a un brazo dan equilibrio y simetría; los de dos, la base de fuerza.</p><div class="g-kv">${GYM_STRUCTURE.map((v,i)=>`<div><span class="k">${i+1}. ${esc(v[0])}</span><span>${esc(v[1])}</span></div>`).join('')}</div></div></div>`
 +GYM.map((G,pi)=>`<div class="panel"><div class="meso-head"><h4>${esc(G.title||PERIOD_NAME[G.period])}</h4><div class="g-kv"><div><span class="k">Frecuencia</span><span>${esc(G.freq)}</span></div><div><span class="k">Cuándo</span><span>${esc(G.when)}</span></div><div><span class="k">Objetivo</span><span>${esc(G.goal)}</span></div></div></div>
 ${G.routines.map((r,ri)=>{const has=S.routines.some(q=>q.name===r.name);return `<details class="g-det"><summary><span>${esc(r.name.replace('Guía · ',''))}</span><span class="num g-sub" style="margin-left:auto">${r.duration} min · ${r.exercises.length} ejercicios</span></summary><div class="in"><div style="font-size:14px">${esc(r.indications)}</div><div class="tablewrap sh-table"><table><thead><tr><th>Ejercicio</th><th class="r">Series</th><th class="r">Reps</th><th>Carga</th><th>Pausa</th></tr></thead><tbody>${r.exercises.map((v,i)=>`${v.block&&(i===0||r.exercises[i-1].block!==v.block)?`<tr class="sh-part"><td colspan="5">${esc(v.block)}</td></tr>`:''}<tr><td><div class="t-name">${esc(v.name)}</div>${v.notes?`<div class="t-mat">${esc(v.notes)}</div>`:''}</td><td class="r num">${esc(v.sets)}</td><td class="r num">${esc(v.reps)}</td><td>${esc(v.load)}</td><td>${esc(v.rest)}</td></tr>`).join('')}</tbody></table></div><div>${has?`<span class="pill ok">Ya está en tus rutinas de Gimnasio</span>`:`<button class="btn primary" type="button" data-act="ggym" data-p="${pi}" data-i="${ri}">Agregar a mis rutinas de Gimnasio</button>`}</div></div></details>`}).join('')}</div>`).join('');
}
function gSprint(){
 return `<div class="banner" style="background:var(--accent-soft);color:var(--ink)">${esc(SPRINT_RULE)}</div>
 <div class="panel"><h3>Principios</h3><div class="body"><ul class="g-steps" style="list-style:disc">${SPEED_PRINCIPLES.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div></div>
 <div class="panel"><h3>Cómo dosificar cada tipo</h3><div class="tablewrap g-table" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>Tipo</th><th>Distancia</th><th>Intensidad</th><th>Pausa</th><th>Volumen por sesión</th><th>Antes del partido</th><th>Salida</th></tr></thead><tbody>${SPEED_DOSE.map(r=>`<tr><td><b>${esc(r.t)}</b></td><td>${esc(r.dist)}</td><td>${esc(r.int)}</td><td>${esc(r.rest)}</td><td class="num">${esc(r.vol)}</td><td class="num">${esc(r.next)}</td><td>${esc(r.start)}</td></tr>`).join('')}</tbody></table></div></div>
 <div class="panel"><h3>Qué mejora cada medio</h3><div class="tablewrap g-table" style="border:0;border-radius:0"><table><thead><tr><th>Medio</th><th>Mejora</th><th>Cómo usarlo</th></tr></thead><tbody>${SPEED_MEANS.map(r=>`<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div><div class="body"><p class="g-note" style="margin:0">${esc(SPEED_NOTE)}</p></div></div>
 <div class="panel"><h3>Técnica de carrera</h3><div class="body"><div class="g-kv">${SPEED_TECH.map(v=>`<div><span class="k">${esc(v[0])}</span><span>${esc(v[1])}</span></div>`).join('')}</div></div></div>
 <div class="panel"><h3>Lateral y cambios de dirección</h3><div class="body"><div class="g-kv">${SPEED_MULTI.map(v=>`<div><span class="k">${esc(v[0])}</span><span>${esc(v[1])}</span></div>`).join('')}</div><p class="g-note" style="margin-top:10px">Los ejercicios están en la pestaña Ejercicios, en el patrón Velocidad y cambios de dirección.</p></div></div>
 <div class="panel"><h3>Velocidad con pelota</h3><div class="body"><div class="g-kv">${SPEED_BALL.map(v=>`<div><span class="k">${esc(v[0])}</span><span>${esc(v[1])}</span></div>`).join('')}</div></div></div>
 <h3 style="margin:18px 0 8px">Sesiones de sprint listas</h3>
 <div class="tablewrap g-table"><table><thead><tr><th>Sesión</th><th>Cuándo</th><th>Trabajo</th><th>Pausa</th><th>Total</th><th>Claves</th><th></th></tr></thead><tbody>${SPRINTS.map((s,i)=>`<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.when)}</td><td>${esc(s.work)}</td><td class="num">${esc(s.rest)}</td><td class="num">${esc(s.total)}</td><td>${esc(s.notes)}</td><td>${gAddBtn('spr',i)}</td></tr>`).join('')}</tbody></table></div>
 <p class="g-note">Las sesiones guía ya incluyen el bloque de sprint que corresponde a cada día: aceleración en MD-4, velocidad máxima en MD-2 y compensatorio en MD+1.</p>`;
}
function gShort(){
 const P=SHORT_PRE;
 return `<div class="panel"><details class="g-det"><summary><span class="pill acc">5 semanas</span><span><b>Pretemporada corta</b></span><span class="g-sub" style="margin-left:auto">Cuando hay poco tiempo antes del primer partido</span></summary><div class="in">
 <div class="g-cols"><div><h5>Antes de planificar, preguntarse</h5><ul>${P.ask.map(v=>`<li>${esc(v)}</li>`).join('')}</ul></div><div class="g-kv">${P.lines.map(r=>`<div><span class="k">${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div></div>
 <h5 style="margin:14px 0 6px">Semana por semana</h5><div class="g-kv">${P.weeks.map(r=>`<div><span class="k">${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div>
 <h5 style="margin:14px 0 6px">Cómo es cada día</h5><div class="g-kv">${P.days.map(r=>`<div><span class="k">${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div>
 <div style="margin-top:14px"><button class="btn primary" type="button" data-act="gyear" data-k="short">Armar una temporada con pretemporada corta</button></div></div></details></div>`;
}
function gPlio(){
 return `<p class="g-note">Los saltos enseñan a absorber fuerza y a devolverla rápido. Van del aterrizaje a los saltos con caída, y cada jugador avanza según su base de fuerza y cómo aterriza.</p>
 <div class="panel"><h3>Tipos de salto</h3><div class="body"><div class="g-kv">${PLIO_TYPES.map(t=>`<div><span class="k">${esc(t[0])}</span><span>${esc(t[1])}</span></div>`).join('')}</div></div></div>
 <div class="tablewrap g-table"><table><thead><tr><th>Nivel</th><th>Qué se trabaja</th><th>Ejercicios</th><th>Para pasar a este nivel</th><th>Dosis</th></tr></thead><tbody>${PLIO_LEVELS.map(l=>`<tr><td><span class="rk">${l.n}</span></td><td><b>${esc(l.name)}</b></td><td>${esc(l.ex)}</td><td>${esc(l.need)}</td><td class="num">${esc(l.dose)}</td></tr>`).join('')}</tbody></table></div>
 <div class="panel"><h3>Reglas prácticas</h3><div class="body"><ul class="g-steps" style="list-style:disc">${PLIO_RULES.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div></div>
 <p class="g-note">Los ejercicios están en la pestaña Ejercicios, en el patrón Pliometría. Las sesiones guía de MD-4 ya incluyen un bloque corto de saltos.</p>`;
}
function gTests(){
 const cal=[['Semana 1 de la pretemporada','Batería completa'],['Última semana de la pretemporada','Saltos, velocidad y resistencia, para comparar'],['Todas las semanas','CMJ y aductores (MD-5 o MD-4)'],['Cada 6–8 semanas','Sprint 10 y 30 m, saltos y composición corporal'],['Mitad de temporada o receso','Fuerza y resistencia'],['Última semana de competencia','Evaluación final']];
 return `<div class="panel"><h3>Cuándo evaluar</h3><div class="body"><div class="g-kv">${cal.map(c=>`<div><span class="k" style="grid-column:auto">${c[0]}</span><span>${c[1]}</span></div>`).join('')}</div><p class="g-note" style="margin-top:10px">Los resultados se cargan en la pestaña Tests: estas pruebas ya aparecen en la lista para elegir.</p></div></div>`
 +TESTS.map(t=>`<div class="panel"><h3>${esc(t.g)} <small>${esc(t.when)}</small></h3><div class="tablewrap g-table" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>Prueba</th><th>Unidad</th><th>Para qué sirve</th></tr></thead><tbody>${t.items.map(i=>`<tr><td><b>${esc(i[0])}</b></td><td class="num">${esc(i[1])}</td><td>${esc(i[2])}</td></tr>`).join('')}</tbody></table></div></div>`).join('');
}
const recent=(arr,days)=>arr.some(x=>x.date&&inLastDays(x.date,days));
function dataStatus(lbl){
 const L=lbl.toLowerCase(),ses=S.sessions.filter(s=>!s.cancel),tst=re=>recent(S.tests.filter(t=>re.test(t.test||'')),30);
 if(/gps|90 % de su velocidad/.test(L))return ['no','Necesita GPS'];
 if(/rpe del partido/.test(L))return recent(S.checkins.filter(c=>c.kind==='rpe'&&c.activity==='Partido'),30)?['ok']:['idle'];
 if(/minutos jugados|goles|cambios y su motivo|pelota parada a favor|jugó más de 60/.test(L))return S.matches.some(m=>m.sheet&&Object.keys(m.sheet).length&&inLastDays(m.date,30))?['ok']:['idle','Se carga en la planilla de cada partido'];
 if(/^bienestar|zona de dolor/.test(L))return recent(S.checkins.filter(c=>c.kind==='well'),14)?['ok']:['idle'];
 if(/rpe de cada jugador/.test(L))return recent(S.checkins.filter(c=>c.kind==='rpe'),14)?['ok']:['idle'];
 if(/carga = rpe|carga de la semana/.test(L))return recent(ses.filter(s=>isNum(s.rpe)),14)?['ok']:['idle'];
 if(/asistencia/.test(L))return recent(ses.filter(hasAtt),14)?['ok']:['idle'];
 if(/disponibilidad/.test(L))return S.players.length?['ok']:['idle'];
 if(/duración real/.test(L))return recent(ses,14)?['ok']:['idle'];
 if(/golpes, molestias/.test(L))return ['note','En las observaciones de la sesión'];
 if(/golpes y lesiones/.test(L))return S.injuries.length?['ok']:['idle'];
 if(/peso/.test(L))return tst(/peso/i)?['ok']:['idle'];
 if(/cmj/.test(L))return tst(/cmj/i)?['ok']:['idle'];
 if(/aductores/.test(L))return tst(/aductor/i)?['ok']:['idle'];
 if(/gimnasio/.test(L))return recent(gymAll(),14)?['ok']:['idle'];
 if(/convocados/.test(L))return S.matches.some(m=>Array.isArray(m.squad)&&m.squad.length)?['ok']:['idle'];
 return ['idle'];
}
const DST={ok:['ok','✓ Se registra'],idle:['amber','Sin datos recientes'],note:['','A mano'],no:['warn','Falta en la app']};
function gData(){
 const items=DATA.flatMap(d=>d.items).filter(i=>gset().gps||!/GPS/.test(i[0]));const st=items.map(i=>dataStatus(i[0])[0]);
 const n=k=>st.filter(x=>x===k).length;
 return `<p class="g-note">Qué conviene registrar, en qué parte de la app va cada dato y si se está registrando. Mejor pocos datos tomados siempre que muchos tomados a veces.</p>
 <div class="stats"><div class="stat"><div class="k">Se registran</div><div class="v">${n('ok')}</div><div class="s">de ${items.length} datos</div></div><div class="stat"><div class="k">Sin datos recientes</div><div class="v ${n('idle')?'':''}">${n('idle')}</div><div class="s">la app lo tiene, falta cargarlo</div></div><div class="stat"><div class="k">Faltan en la app</div><div class="v ${n('no')?'warn':''}">${n('no')}</div><div class="s">${gset().gps?'GPS':'—'}</div></div><div class="stat"><div class="k">A mano</div><div class="v">${n('note')}</div><div class="s">en observaciones</div></div></div>`
 +DATA.map(d=>`<div class="panel"><h3>${esc(d.g)}</h3><div class="body"><div class="mini">${d.items.filter(i=>gset().gps||!/GPS/.test(i[0])).map(i=>{const [k,why]=dataStatus(i[0]);return `<div class="dt-row"><span style="flex:1;min-width:180px">${esc(i[0])}${why?`<span class="g-sub" style="display:block">${esc(why)}</span>`:''}</span><span class="dt-pills">${i[1]?`<span class="pill acc">${esc(i[1])}</span>`:''}<span class="pill ${DST[k][0]}">${DST[k][1]}</span></span></div>`}).join('')}</div></div></div>`).join('')
 +`<p class="g-note">“Se registra” quiere decir que hay datos de las últimas 2 semanas (de los tests, del último mes). Los minutos jugados, los goles, los cambios y la pelota parada se cargan en la planilla de cada partido.</p>`;
}
/* metros cuadrados por jugador en tareas */
function taskPlayers(t){
 if(isNum(t.np)&&+t.np>0)return +t.np;
 const s=(t.name||'')+' · '+(t.org||'');let m=s.match(/(\d+)\s*v\s*(\d+)(?:\s*\+\s*(\d+)(?!\s*arquer))?/i);
 if(m)return +m[1]+ +m[2]+(m[3]?+m[3]:0);
 m=s.match(/(\d+)\s*jugadores/i);return m?+m[1]:0;
}
const dimArea=v=>{const m=String(v||'').match(/(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)/i);return m?parseFloat(m[1].replace(',','.'))*parseFloat(m[2].replace(',','.')):0};
function taskArea(t){const a=dimArea(t.space);if(a)return a;const sp=clubSpace(t.space);return sp?dimArea(sp.size):0}
function m2pp(t){const a=taskArea(t),n=taskPlayers(t);return a&&n?Math.round(a/n):0}
const m2Tag=t=>{const v=m2pp(t);return v?`<div class="t-mat">≈ ${v} m² por jugador</div>`:''};
function ssgMatch(v){let best=SSG[0],bd=1e9;SSG.forEach(x=>{const [a,b]=x.m2.split('–').map(Number);const d=Math.abs(v-(a+b)/2);if(d<bd){bd=d;best=x}});return best}

/* entrada en calor */
const WARM_NAME='Guía · Entrada en calor en 4 pasos';
function gWarm(){
 const has=S.routines.some(q=>q.name===WARM_NAME);
 return `<p class="g-note">Cuatro pasos antes de cada entrenamiento y del partido, más la parte de carrera en el campo. Las sesiones guía ya la traen como primera tarea.</p>
 <div class="tablewrap g-table"><table><thead><tr><th>Paso</th><th>Qué se hace</th><th>Dosis</th><th>Ejemplos</th><th class="r">Min</th></tr></thead><tbody>${WARMUP.map(w=>`<tr><td><span class="rk">${w.n}</span></td><td><b>${esc(w.t)}</b></td><td>${esc(w.dose)}</td><td>${esc(w.ex)}</td><td class="r num">${w.min}</td></tr>`).join('')}<tr class="sh-total"><td colspan="4">Total</td><td class="r num">${WARMUP.reduce((a,w)=>a+w.min,0)}</td></tr></tbody></table></div>
 <div class="panel"><h3>Cómo tiene que ser</h3><div class="body"><ul class="g-steps" style="list-style:disc">${WARMUP_RULES.map(r=>`<li>${esc(r)}</li>`).join('')}</ul><div style="margin-top:12px"><div class="tools" style="gap:8px">${has?`<span class="pill ok">Ya está en tus rutinas de campo</span>`:`<button class="btn" type="button" data-act="gwarm">Agregar a mis rutinas de campo</button>`}<button class="btn primary" type="button" data-act="gadd" data-src="warm">Agregar a una sesión</button></div></div></div></div>
 <div class="panel"><h3>Estiramientos en la vuelta a la calma</h3><div class="body"><div class="g-kv">${COOL_STRETCH.map(c=>`<div><span class="k">${esc(c[0])}</span><span>${esc(c[1])}</span></div>`).join('')}</div></div></div>`;
}
function addWarmRoutine(){
 if(S.routines.some(q=>q.name===WARM_NAME)){toast('Esa rutina ya está en Rutinas de campo.');return}
 const exercises=WARMUP.map(w=>({name:`${w.n}. ${w.t}`,sets:'',reps:w.dose,load:'',rest:'',notes:w.ex,block:'',prog:'',video:'',img:''}));
 setDoc(doc(collection(db,'routines')),{name:WARM_NAME,category:'Activación',duration:WARMUP.reduce((a,w)=>a+w.min,0),freq:3,target:'Todo el plantel',indications:'Antes de cada entrenamiento.',exercises,by:me.uid,at:new Date().toISOString()}).then(()=>toast('Rutina agregada a Rutinas de campo')).catch(err=>toast(errMsg(err)));
}

/* resistencia: calculadora de pasadas */
let RC={base:'ift',pre:'i15-15',work:15,pct:95,rest:'15 s',reps:'2 × 6 min',sh:0,turn:0,label:RC_PRESETS[1].label,tryv:''};
const RC_BASE={ift:{name:'30-15 IFT',lo:16,hi:21,mode:'time'},vam:{name:'VAM',lo:14,hi:19,mode:'dist'}};
const tnorm=s=>String(s||'').trim().toLowerCase();
function lastTest(pid,names){const ns=names.map(tnorm);return S.tests.filter(t=>t.player===pid&&ns.includes(tnorm(t.test))&&isNum(t.value)).sort(byDateDesc)[0]}
function playerSpeed(pid,base){
 if(base==='ift'){const t=lastTest(pid,['30-15 IFT','30-15']);return t?{v:+t.value,date:t.date,src:'30-15 IFT'}:null}
 const t=lastTest(pid,['VAM']);if(t)return {v:+t.value,date:t.date,src:'VAM'};
 const c=S.tests.filter(x=>x.player===pid&&tnorm(x.test).startsWith('cooper')&&isNum(x.value)).sort(byDateDesc)[0];
 return c?{v:Math.round(+c.value/200*1.07*10)/10,date:c.date,src:'estimada con Cooper'}:null;
}
const fmtSec=s=>s<60?String(Math.round(s*10)/10).replace('.',',')+' s':Math.floor(s/60)+':'+String(Math.round(s%60)).padStart(2,'0');
const rcRound=d=>d>100?Math.round(d/5)*5:Math.round(d);
function rcValue(v){return RC_BASE[RC.base].mode==='time'?rcRound(rcDist(v,RC.pct,RC.work,RC.turn?0:RC.sh))+' m':fmtSec(rcTime(v,RC.pct,RC.work))}
function rcGroups(rows){
 const B=RC_BASE[RC.base];const g={};
 rows.forEach(r=>{const k=Math.min(B.hi,Math.max(B.lo,Math.floor(r.s.v)));(g[k]=g[k]||[]).push(r)});
 return Object.keys(g).map(Number).sort((a,b)=>a-b).map(k=>{const list=g[k];const at=k===B.lo?Math.min(...list.map(r=>r.s.v)):k;
  return {k,label:k===B.lo?`Menos de ${B.lo+1} km/h`:k===B.hi?`${B.hi} km/h o más`:`${k} a ${k+1} km/h`,at,list}});
}
function rcData(){const rows=[],none=[];sortedPlayers().forEach(p=>{const s=playerSpeed(p.id,RC.base);s?rows.push({p,s}):none.push(p)});return {rows,none,groups:rcGroups(rows)}}
function rcOutHTML(){
 const B=RC_BASE[RC.base],time=B.mode==='time';const {rows,none,groups}=rcData();
 const what=time?`Distancia de cada pasada de ${RC.work} s`:`Tiempo para hacer ${RC.work} m`;
 const tryv=parseFloat(String(RC.tryv).replace(',','.'));
 const probe=`<div class="fld" style="max-width:260px"><label for="rc_try">Probar con una velocidad (km/h)</label><input id="rc_try" type="text" inputmode="decimal" value="${esc(RC.tryv)}" placeholder="Ej: 19"></div>${tryv>5&&tryv<30?`<p style="margin:4px 0 0;font-size:15px"><b>${esc(String(tryv).replace('.',','))} km/h:</b> ${rcValue(tryv)}</p>`:''}`;
 if(!rows.length)return `<p class="g-note">${S.players.length?`Todavía no hay resultados de ${esc(B.name)} en Tests.`:'Todavía no hay jugadores cargados.'} Cargá en Tests la prueba “${esc(B.name)}” en km/h${RC.base==='vam'?' (o el Cooper en metros, y se estima la VAM)':''} y acá aparece lo de cada jugador.</p>${probe}`;
 return `<h4 style="margin:4px 0 8px">${esc(what)} · por grupo</h4>
 <div class="tablewrap g-table"><table><thead><tr><th>Grupo</th><th>Jugadores</th><th class="r">${time?'Distancia':'Tiempo'}</th></tr></thead><tbody>${groups.map(g=>`<tr><td><b>${esc(g.label)}</b></td><td>${g.list.map(r=>esc(r.p.name)).join(', ')}</td><td class="r num"><b>${rcValue(g.at)}</b></td></tr>`).join('')}</tbody></table></div>
 <details class="g-det" style="margin-top:10px"><summary><span>Jugador por jugador</span><span class="num g-sub" style="margin-left:auto">${rows.length} con resultado${none.length?` · ${none.length} sin resultado`:''}</span></summary><div class="in"><div class="tablewrap sh-table"><table><thead><tr><th>Jugador</th><th class="r">${esc(B.name)}</th><th>Fecha</th><th class="r">${time?'Distancia':'Tiempo'}</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.p.name)}</td><td class="r num">${esc(String(r.s.v).replace('.',','))}${r.s.src.startsWith('estimada')?' *':''}</td><td class="num">${fdy(r.s.date)}</td><td class="r num">${rcValue(r.s.v)}</td></tr>`).join('')}</tbody></table></div>${rows.some(r=>r.s.src.startsWith('estimada'))?`<p class="g-note">* VAM estimada con el test de Cooper.</p>`:''}${none.length?`<p class="g-note">Sin resultado: ${none.map(p=>esc(p.name)).join(', ')}.</p>`:''}</div></details>
 <div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end">${probe}<button class="btn primary" type="button" data-act="rcsess">Crear una sesión con este trabajo</button></div>`;
}
function rcCtl(){
 const B=RC_BASE[RC.base],time=B.mode==='time';const pres=RC_PRESETS.filter(p=>p.base===RC.base);
 return `<div class="g-ctl" style="margin:0 0 12px">
 <div class="fld"><label for="rc_base">Test de referencia</label><select class="flt" id="rc_base"><option value="ift" ${RC.base==='ift'?'selected':''}>30-15 IFT (por tiempo)</option><option value="vam" ${RC.base==='vam'?'selected':''}>VAM (por distancia)</option></select></div>
 <div class="fld" style="min-width:240px;flex:1"><label for="rc_pre">Trabajo</label><select class="flt" id="rc_pre">${pres.map(p=>`<option value="${p.id}" ${RC.pre===p.id?'selected':''}>${esc(p.label)}</option>`).join('')}<option value="custom" ${RC.pre==='custom'?'selected':''}>Personalizado</option></select></div>
 <div class="fld" style="max-width:130px"><label for="rc_work">${time?'Pasada (s)':'Distancia (m)'}</label><input id="rc_work" type="number" inputmode="numeric" min="1" value="${esc(RC.work)}"></div>
 <div class="fld" style="max-width:110px"><label for="rc_pct">% del test</label><input id="rc_pct" type="number" inputmode="numeric" min="50" max="150" value="${esc(RC.pct)}"></div>
 <div class="fld" style="max-width:130px"><label for="rc_rest">Pausa</label><input id="rc_rest" type="text" value="${esc(RC.rest)}"></div>
 ${time?`<div class="fld"><label for="rc_sh">Recorrido</label><select class="flt" id="rc_sh" ${RC.turn?'disabled':''}>${[[0,RC.turn?'Zigzag con giros de 45°':'Línea recta'],[40,'Ida y vuelta de 40 m'],[20,'Ida y vuelta de 20 m']].map(o=>`<option value="${o[0]}" ${RC.sh===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></div>`:''}
 </div><p class="g-note" style="margin:-4px 0 10px">Repeticiones sugeridas: <b>${esc(RC.reps||'a criterio')}</b>.${time?' Con ida y vuelta se descuenta un poco menos de 1 s por cada giro de 180°; con giros de 45° la distancia casi no cambia.':' El tiempo es lo que tiene que tardar cada jugador en hacer la distancia.'}</p>`;
}
function rcRender(){const c=$('#rcCtl'),o=$('#rcOut');if(c)c.innerHTML=rcCtl();if(o)o.innerHTML=rcOutHTML()}
function rcInput(el){
 const id=el.id;
 if(id==='rc_base'){RC.base=el.value;const p=RC_PRESETS.find(x=>x.base===RC.base);rcSet(p);return rcRender()}
 if(id==='rc_pre'){if(el.value==='custom'){RC.pre='custom';RC.label='Personalizado';return rcRender()}rcSet(RC_PRESETS.find(x=>x.id===el.value));return rcRender()}
 if(id==='rc_sh'){RC.sh=+el.value;return rcRender()}
 if(id==='rc_try'){RC.tryv=el.value;const o=$('#rcOut');if(o){o.innerHTML=rcOutHTML();const t=$('#rc_try');if(t){t.focus();const n=t.value.length;t.setSelectionRange(n,n)}}return}
 const v=el.value;if(id==='rc_work')RC.work=Math.max(1,+v||1);if(id==='rc_pct')RC.pct=Math.max(1,+v||1);if(id==='rc_rest')RC.rest=v;
 if(['rc_work','rc_pct'].includes(id)){RC.pre='custom';RC.label='Personalizado';const s=$('#rc_pre');if(s)s.value='custom'}
 const o=$('#rcOut');if(o)o.innerHTML=rcOutHTML();
}
function rcSet(p){if(!p)return;Object.assign(RC,{pre:p.id,work:p.work,pct:p.pct,rest:p.rest,reps:p.reps,turn:p.turn||0,label:p.label});if(p.turn)RC.sh=0}
function rcSession(){
 const B=RC_BASE[RC.base],time=B.mode==='time';const {groups}=rcData();
 const head=time?`${RC.work} s al ${RC.pct} % del 30-15 IFT / ${RC.rest} de pausa`:`${RC.work} m al ${RC.pct} % de la VAM / pausa ${RC.rest}`;
 const desc=[RC.reps?RC.reps+' de '+head:head,...groups.map(g=>`${g.label}: ${rcValue(g.at)} (${g.list.map(r=>r.p.name).join(', ')})`),time&&RC.sh&&!RC.turn?`Ida y vuelta de ${RC.sh} m`:'',RC.turn?'Zigzag con giros de 45°':''].filter(Boolean).join('\n');
 const w=WARMUP;const tasks=[{part:'Entrada en calor',name:'Entrada en calor en 4 pasos',time:15,space:'Media cancha',org:'Todo el grupo',desc:w.slice(0,4).map(x=>`${x.n}. ${x.t}: ${x.dose}`).join('\n'),mat:'Rodillos, bandas'},
  {part:'Parte principal',name:'Resistencia: '+(RC.pre==='custom'?head:RC.label),time:time&&RC.work<=30?15:20,space:'Cancha completa',org:groups.length?`${groups.length} grupos por nivel`:'Grupos por nivel',desc,mat:'Conos de colores, uno por grupo'},
  {part:'Vuelta a la calma',name:'Elongación y charla',time:8,space:'',org:'Todo el grupo',desc:'Elongación suave. Cada jugador carga su RPE desde su link.',mat:''}];
 openForm('sessions',null,{tpl:{type:'Físico',focus:'Resistencia por grupos de nivel',objectives:'Estimular la potencia aeróbica con la carga ajustada a cada jugador',materials:'Conos de colores\nCronómetro y silbato',space:'Cancha completa',tasks}});
}
function gRes(){
 return `<p class="g-note">Cómo se reparte el trabajo de resistencia en la temporada, qué usar cada día y la distancia de cada jugador según su test.</p>
 <div class="panel"><h3>Con qué se trabaja la resistencia</h3><div class="body"><div class="g-mix">${RES_MIX.map(r=>`<div><div style="display:flex;gap:10px;align-items:baseline;flex-wrap:wrap"><b style="flex:1;min-width:160px">${esc(r.name)}</b><span class="num">≈ ${r.share} %</span></div><div class="g-bar"><i style="width:${r.share}%"></i></div><div class="g-sub">${esc(r.what)} ${esc(r.when)}</div></div>`).join('')}</div><p class="g-note" style="margin-top:8px">Es la referencia de un cuerpo técnico de primera división europea: sirve como orden de magnitud, no como regla.</p></div></div>
 <div class="panel"><h3>Reglas para elegir el formato</h3><div class="body"><ul class="g-steps" style="list-style:disc">${RES_RULES.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div></div>
 <div class="panel"><h3>Qué usar cada día</h3><div class="body"><div class="g-kv">${RES_WEEK.map(r=>`<div><span class="k">${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div></div></div>
 ${rcPanel()}
 <div class="panel"><h3>Suplentes: el día después del partido</h3><div class="tablewrap g-table" style="border:0;border-radius:0"><table><thead><tr><th>Próximo partido en</th><th>1. Primero</th><th>2. Después</th></tr></thead><tbody>${SUBS.map(r=>`<tr><td><b>${esc(r.d)}</b></td><td>${esc(r.a)}</td><td>${esc(r.b)}</td></tr>`).join('')}</tbody></table></div><div class="body"><p class="g-note" style="margin:0">${esc(SUBS_NOTE)}</p></div></div>
 <div class="panel"><h3>Fuerza y resistencia en la misma semana</h3><div class="body"><ul class="g-steps" style="list-style:disc">${RES_TOGETHER.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div></div>
 <div class="panel"><h3>Carrera continua: cuándo sí</h3><div class="tablewrap g-table" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>Método</th><th>Cómo</th><th>Cuándo</th></tr></thead><tbody>${RES_CONT.map(r=>`<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join('')}</tbody></table></div></div>`;
}

/* juegos reducidos */
let SSGC={l:'40',w:'30',n:'10'};
function ssgOutHTML(){
 const l=parseFloat(String(SSGC.l).replace(',','.')),w=parseFloat(String(SSGC.w).replace(',','.')),n=parseInt(SSGC.n,10);
 if(!(l>0&&w>0&&n>0))return `<p class="g-note" style="margin:0">Completá largo, ancho y jugadores de campo.</p>`;
 const v=Math.round(l*w/n),r=ssgMatch(v);
 return `<p style="margin:0;font-size:16px"><b class="num">${v} m² por jugador</b> · se parece a <b>${esc(r.f)}</b> (${esc(r.m2)} m²): ${esc(r.fx)}</p>`;
}
function gSsg(){
 return `<p class="g-note">El espacio por jugador es la variable que más cambia lo que pide un juego. Con menos espacio hay más frenos y duelos; con más espacio, más carrera y velocidad.</p>
 ${ssgPanel()}
 <div class="tablewrap g-table"><table><thead><tr><th>Formato</th><th class="r">m² por jugador</th><th>Ejemplo</th><th>Día</th><th>Tiempo</th><th>Pausa</th><th>Qué provoca</th><th></th></tr></thead><tbody>${SSG.map((r,i)=>`<tr><td><b>${esc(r.f)}</b></td><td class="r num">${esc(r.m2)}</td><td>${esc(r.ex)}</td><td>${esc(r.day)}</td><td class="num">${esc(r.work)}</td><td class="num">${esc(r.rest)}</td><td>${esc(r.fx)}</td><td>${gAddBtn('ssg',i)}</td></tr>`).join('')}</tbody></table></div>
 <div class="panel"><h3>Qué más se puede tocar</h3><div class="body"><div class="g-kv">${SSG_VARS.map(v=>`<div><span class="k">${esc(v[0])}</span><span>${esc(v[1])}</span></div>`).join('')}</div></div></div>`;
}

/* 1RM */
let RM={kg:'',reps:''};
function rmOutHTML(){
 const kg=parseFloat(String(RM.kg).replace(',','.')),r=parseInt(RM.reps,10);
 if(!(kg>0&&r>0))return `<p class="g-note" style="margin:0">Poné los kilos y las repeticiones que hizo el jugador hasta cerca del fallo, con buena técnica.</p>`;
 if(r>10)return `<p class="err" style="margin:0">La estimación es confiable hasta 10 repeticiones. Usá una carga más pesada.</p>`;
 const m=est1RM(kg,r),q=v=>Math.round(v/2.5)*2.5;
 return `<p style="margin:0 0 8px;font-size:16px">Máximo estimado: <b class="num">${String(q(m)).replace('.',',')} kg</b> · esa carga es el <span class="num">${String(Math.round((102.78-2.78*r)*10)/10).replace('.',',')} %</span> del máximo.</p><div class="g-pcts">${[95,90,85,80,75,70,60,50,40,30].map(p=>`<div><span class="k">${p} %</span><b class="num">${String(q(m*p/100)).replace('.',',')}</b></div>`).join('')}</div>`;
}
/* paneles de calculadoras (se usan en su pestaña y en Calculadoras) */
const rcPanel=()=>`<div class="panel"><h3>Pasadas de resistencia por jugador</h3><div class="body"><p class="g-note" style="margin:0 0 10px">Toma el último resultado de cada jugador cargado en Tests, arma grupos por velocidad y calcula la distancia (o el tiempo) de cada uno.</p><div id="rcCtl">${rcCtl()}</div><div id="rcOut">${rcOutHTML()}</div></div></div>`;
const ssgPanel=()=>`<div class="panel"><h3>Espacio por jugador en juegos reducidos</h3><div class="body"><div class="g-ctl" style="margin:0 0 10px"><div class="fld" style="max-width:120px"><label for="ssg_l">Largo (m)</label><input id="ssg_l" type="number" inputmode="numeric" min="1" value="${esc(SSGC.l)}"></div><div class="fld" style="max-width:120px"><label for="ssg_w">Ancho (m)</label><input id="ssg_w" type="number" inputmode="numeric" min="1" value="${esc(SSGC.w)}"></div><div class="fld" style="max-width:160px"><label for="ssg_n">Jugadores de campo</label><input id="ssg_n" type="number" inputmode="numeric" min="1" value="${esc(SSGC.n)}"></div></div><div id="ssgOut">${ssgOutHTML()}</div><p class="g-note" style="margin-top:10px">${esc(SSG_NOTE)} En las sesiones, si el espacio de una tarea está cargado como “40×30 m” y el nombre dice “5v5” (o completás los jugadores de campo), la hoja de sesión muestra los m² por jugador.</p></div></div>`;
const rmPanel=()=>`<div class="panel"><h3>Máximo (1RM) sin hacerlo</h3><div class="body"><div class="g-ctl" style="margin:0 0 10px"><div class="fld" style="max-width:140px"><label for="rm_kg">Kilos levantados</label><input id="rm_kg" type="text" inputmode="decimal" value="${esc(RM.kg)}" placeholder="Ej: 80"></div><div class="fld" style="max-width:140px"><label for="rm_reps">Repeticiones</label><input id="rm_reps" type="number" inputmode="numeric" min="1" max="20" value="${esc(RM.reps)}" placeholder="Ej: 6"></div></div><div id="rmOut">${rmOutHTML()}</div></div></div>`;
function gCalc(){return `<p class="g-note">Las tres calculadoras juntas. También están en Resistencia, Juegos reducidos y Gimnasio.</p>${rcPanel()}${ssgPanel()}${rmPanel()}`}
/* agregar un trabajo de la guía a una sesión */
const gAddBtn=(src,a,b='')=>`<button class="btn ghost sm" type="button" data-act="gadd" data-src="${src}" data-a="${a}" data-b="${b}">+ Sesión</button>`;
const PART_ORDER=['Entrada en calor','Parte principal','Vuelta a la calma'];
let GADD=null;
function gTask(src,a,b){
 if(src==='opt'){const p=OPT[a]&&OPT[a][+b];if(!p)return null;return {part:'Parte principal',name:p.name,time:p.min||'',space:p.space,org:p.players,desc:`${p.work} · pausa ${p.rest}\n${p.notes}`,mat:''}}
 if(src==='ssg'){const r=SSG[+a];if(!r)return null;return {part:'Parte principal',name:r.ex,time:'',space:(r.ex.match(/\d+\s*[x×]\s*\d+\s*m/)||[''])[0],org:r.f,desc:`${r.work} · pausa ${r.rest}\n${r.fx}`,mat:'Pecheras, conos y pelotas'}}
 if(src==='spr'){const x=SPRINTS[+a];if(!x)return null;const mn=(x.total.match(/(\d+)\s*min/)||[])[1];return {part:'Parte principal',name:'Sprint: '+x.name.charAt(0).toLowerCase()+x.name.slice(1),time:mn?+mn:'',space:'40 m',org:'Filas de 4–5',desc:`${x.work}\nPausa: ${x.rest}\n${x.notes}`,mat:'Conos'}}
 if(src==='warm')return {part:'Entrada en calor',name:'Entrada en calor en 4 pasos',time:WARMUP.reduce((s,w)=>s+w.min,0),space:'Media cancha',org:'Todo el grupo',desc:WARMUP.map(w=>`${w.n}. ${w.t}: ${w.dose}`).join('\n'),mat:'Rodillos, bandas'};
 return null;
}
function openGAdd(b){
 const t=gTask(b.dataset.src,b.dataset.a,b.dataset.b);if(!t)return;GADD=t;const NUM=sessNums();
 const up=sessOrder().filter(s=>!s.cancel&&s.date>=today()).slice(0,8);
 $('#mTitle').textContent='Agregar a una sesión';
 $('#mBody').innerHTML=`<form class="form" id="gaFrm" novalidate>
 <div class="fld full"><div class="ga-task"><b>${esc(t.name)}</b>${t.time?` · ${t.time} min`:''}${t.space?` · ${esc(t.space)}`:''}<div class="g-sub" style="white-space:pre-wrap">${esc(t.desc)}</div></div></div>
 <div class="fld full"><span class="lb">¿A qué sesión?</span><div class="cx-why">${up.map((s,i)=>`<label><input type="radio" name="ga_s" value="${s.id}" ${i===0?'checked':''}><span>${DOW[parse(s.date).getDay()]} ${fd(s.date)} · N° ${NUM[s.id]} ${esc(s.type||'Sesión')} <span class="g-sub">(${sessTasks(s).length} tareas)</span></span></label>`).join('')}<label><input type="radio" name="ga_s" value="" ${up.length?'':'checked'}><span>Una sesión nueva</span></label></div></div>
 <div class="fld full"><label for="ga_part">Parte de la sesión</label><select id="ga_part">${PART_ORDER.map(p=>`<option ${p===t.part?'selected':''}>${p}</option>`).join('')}</select></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Agregar</button></div></form>`;
 showModal();
}
function saveGAdd(f){
 if(!GADD)return;const r=f.querySelector('input[name="ga_s"]:checked');const task={...GADD,part:$('#ga_part').value};
 if(!r||!r.value){closeModal();openForm('sessions',null,{tpl:{tasks:[task]},date:today()});return}
 const s=S.sessions.find(x=>x.id===r.value);if(!s)return;const tasks=sessTasks(s).map(x=>({...x}));const pi=x=>{const i=PART_ORDER.indexOf(x.part);return i<0?1:i};
 let at=0;tasks.forEach((x,i)=>{if(pi(x)<=pi(task))at=i+1});tasks.splice(at,0,task);
 const body={...s,tasks,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;
 setDoc(doc(db,'sessions',s.id),body).catch(err=>toast(errMsg(err)));closeModal();toast(`Agregado a la sesión N° ${sessNums()[s.id]} (${DOW[parse(s.date).getDay()]} ${fd(s.date)})`);
}
/* armar la temporada completa */
function openGuideYear(kind){
 const g=gset();const sh=kind==='short';let st=today();do{st=addDays(st,1)}while(parse(st).getDay()!==1);
 editing=null;$('#mTitle').textContent='Armar la temporada';
 $('#mBody').innerHTML=`<form class="form" id="gyFrm" novalidate>
 <div class="fld full"><span style="font-size:14px">Crea los mesociclos y los microciclos de todo el año: uno por semana en la pretemporada y de partido a partido en la competencia. Las fechas que ya tengan un microciclo no se tocan.</span></div>
 <div class="fld"><label for="gy_start">Inicio de la pretemporada</label><input id="gy_start" type="date" value="${st}"></div>
 <div class="fld"><label for="gy_kind">Pretemporada</label><select id="gy_kind"><option value="std" ${sh?'':'selected'}>Elegir la cantidad de semanas</option><option value="short" ${sh?'selected':''}>Corta de 5 semanas</option></select></div>
 <div class="fld"><label for="gy_pre">Semanas de pretemporada</label><input id="gy_pre" type="number" inputmode="numeric" min="2" max="12" value="${sh?5:6}" ${sh?'disabled':''}></div>
 <div class="fld"><label for="gy_end">Último partido de la temporada</label><input id="gy_end" type="date" value="${addDays(st,7*44)}"></div>
 <div class="fld"><label for="gy_trans">Semanas de transición</label><input id="gy_trans" type="number" inputmode="numeric" min="0" max="8" value="4"></div>
 <div class="fld"><label for="gy_match">Día de partido</label><select id="gy_match">${dayOpts(g.matchDay)}</select></div>
 <div class="fld"><label for="gy_match2">Segundo partido en la semana</label><select id="gy_match2">${dayOpts(g.match2,'No hay')}</select></div>
 <div class="fld"><span class="lb">Días de entrenamiento</span>${dayChecks(g.trainDays,'data-gyday')}</div>
 <div class="fld"><label for="gy_time">Hora de entrenamiento</label><input id="gy_time" type="time" value="${esc(g.time)}"></div>
 <div class="fld full" id="gySum"></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Crear temporada</button></div></form>`;
 showModal();gySum();
}
function gyRead(){const n=(id,lo,hi,d)=>{const v=parseInt($(id).value,10);return isNaN(v)?d:Math.min(hi,Math.max(lo,v))};
 const short=$('#gy_kind').value==='short';
 return {short,start:$('#gy_start').value,preWeeks:short?5:n('#gy_pre',2,12,6),seasonEnd:$('#gy_end').value,transWeeks:n('#gy_trans',0,8,4),matchDay:+$('#gy_match').value,match2:+$('#gy_match2').value,trainDays:[...document.querySelectorAll('#gyFrm [data-gyday]:checked')].map(c=>+c.value),time:$('#gy_time').value||'19:00'}}
function gySum(){
 const el=$('#gySum');if(!el)return null;const p=gyRead();
 if(!p.start||!p.seasonEnd){el.innerHTML=`<p class="err" style="margin:0">Completá las dos fechas.</p>`;return null}
 const pl=planYear(p);
 if(!pl.compWeeks){el.innerHTML=`<p class="err" style="margin:0">El último partido tiene que ser posterior al final de la pretemporada (${fdy(pl.preEnd)}).</p>`;return null}
 const comp=pl.micros.filter(m=>m.gperiod==='C');
 el.innerHTML=`<span class="lb">Así queda</span><div class="mini"><div><span>Pretemporada${p.short?' corta':''}</span><span class="num">${p.preWeeks} semanas · ${fdy(p.start)} al ${fdy(pl.preEnd)}</span></div><div><span>Primer partido oficial</span><span class="num">${DOW[parse(pl.firstMatch).getDay()]} ${fdy(pl.firstMatch)}</span></div><div><span>Competencia</span><span class="num">${pl.compWeeks} semanas · hasta el ${fdy(comp[comp.length-1].end)}</span></div><div><span>Transición</span><span class="num">${p.transWeeks} semanas</span></div><div><span>Se crean</span><span class="num">${pl.mesos.length} mesociclos y ${pl.micros.length} microciclos</span></div></div>`;
 return pl;
}
function createYear(e){
 e.preventDefault();const p=gyRead();if(!p.trainDays.length){toast('Elegí al menos un día de entrenamiento.');return}
 const pl=gySum();if(!pl){toast('Revisá las fechas.');return}
 let nm=0,nc=0,skip=0;const fail=err=>{if(err&&err.code==='permission-denied')toast('Falta actualizar las reglas de Firebase para guardar la planificación.')};
 pl.mesos.forEach(m=>{if(S.mesos.some(v=>v.start===m.start&&v.end===m.end))return;setDoc(doc(collection(db,'mesos')),{...m,notes:'',squad:sq()}).catch(fail);nm++});
 pl.micros.forEach(c=>{if(S.micros.some(v=>v.start<=c.end&&v.end>=c.start)){skip++;return}setDoc(doc(collection(db,'micros')),{...c,plannedLoad:TYPE_LOAD[c.type]||'',notes:'',squad:sq()}).catch(fail);nc++});
 closeModal();tab='plan';saveGuide({matchDay:p.matchDay,match2:p.match2,trainDays:p.trainDays,time:p.time});
 toast(`Temporada armada: ${nm} mesociclos y ${nc} microciclos.`+(skip?` ${skip} semanas ya tenían microciclo y no se tocaron.`:''));window.scrollTo({top:0});
}
/* sesiones guía de un microciclo */
let GM=null;
function periodOfMicro(c){if(c.gperiod)return c.gperiod;const m=S.mesos.find(v=>inRange(c.start,v));const map={Pretemporada:'PG',Precompetitivo:'PE',Competitivo:'C','Transición':'T'};return (m&&map[m.phase])||'C'}
function openGuideMicro(id){
 const c=S.micros.find(v=>v.id===id);if(!c)return;const g=gset();const per=periodOfMicro(c);
 GM={id,rows:[],per};editing=null;$('#mTitle').textContent='Sesiones guía · MC '+microNum(c);
 $('#mBody').innerHTML=`<form class="form" id="gmFrm" novalidate>
 <div class="fld full"><span style="font-size:14px">Semana del ${fd(c.start)} al ${fd(c.end)}. Elegí cómo viene la semana y se arman las sesiones con objetivos, materiales y tareas. Después las podés editar.</span></div>
 <div class="fld"><label for="gmPeriod">Período</label><select id="gmPeriod">${perOpts(per)}</select></div>
 <div class="fld"><label for="gmModel">Modelo de semana</label><select id="gmModel">${modelOpts(g.model)}</select></div>
 <div class="fld full"><label for="gmTime">Hora</label><input id="gmTime" type="time" value="${esc(g.time)}"></div>
 <div class="fld"><label for="gmMatch">Día de partido</label><select id="gmMatch">${dayOpts(g.matchDay,'Sin partido esta semana')}</select></div>
 <div class="fld"><label for="gmMatch2">Segundo partido</label><select id="gmMatch2">${dayOpts(per==='C'?g.match2:-1,'No hay')}</select></div>
 <div class="fld full" id="gmList"></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary" id="gmGo">Crear sesiones</button></div></form>`;
 showModal();gmRender();
}
function gmRender(){
 const c=S.micros.find(v=>v.id===GM.id);const el=$('#gmList');if(!c||!el)return;
 const per=$('#gmPeriod').value,md=+$('#gmMatch').value,m2=+$('#gmMatch2').value;
 $('#gmMatch').disabled=per==='PG'||per==='T';$('#gmModel').disabled=per==='PG'||per==='T';$('#gmMatch2').disabled=per!=='C'||md<0;
 GM.rows=[];$('#gmGo').disabled=true;
 if(per==='T'){el.innerHTML=`<p class="g-note">En la transición no hay sesiones de club. Mandale a cada jugador la rutina “Guía · Transición (general)” desde Gimnasio.</p>`;return}
 const eff=md<0?'PG':per;GM.per=per;
 const lay=weekLayout({period:eff,matchDay:md,match2:m2,trainDays:gset().trainDays,gweek:per==='PG'&&c.gperiod==='PG'?c.gweek:2,model:$('#gmModel').value});
 for(let d=c.start,i=0;d<=c.end&&i<14;d=addDays(d,1),i++){const e=lay.find(v=>v.wd===parse(d).getDay());if(e&&e.key)GM.rows.push({date:d,e,has:S.sessions.some(s=>s.date===d)})}
 if(!GM.rows.length){el.innerHTML=`<p class="g-note">No hay días de entrenamiento en esta semana. Revisá los días de entrenamiento en Guía → Microciclo.</p>`;return}
 $('#gmGo').disabled=false;
 el.innerHTML=`<span class="lb">Sesiones que se crean</span><div class="list">${GM.rows.map((r,i)=>`<label class="gm-row" for="gm_${i}"><input type="checkbox" id="gm_${i}" data-gm="${i}" ${r.has?'':'checked'}><span class="num" style="min-width:74px">${DOW[parse(r.date).getDay()]} ${fd(r.date)}</span>${mdPill(r.e)}<span style="flex:1;min-width:140px">${esc(INFO[r.e.key].t)}${r.e.last?' + previa del partido':''}${r.has?`<span class="g-sub">Ya hay una sesión ese día</span>`:''}</span></label>`).join('')}</div>${per==='PG'&&md>=0?'':md<0&&per!=='PG'?`<p class="g-note">Sin partido: se arma como una semana de carga.</p>`:''}`;
}
function createGuideSessions(e){
 e.preventDefault();if(!GM)return;const now=new Date().toISOString();const time=$('#gmTime').value||'';let n=0;
 document.querySelectorAll('#gmFrm [data-gm]:checked').forEach(c=>{const r=GM.rows[+c.dataset.gm];if(!r)return;
  setDoc(doc(collection(db,'sessions')),{date:r.date,time,...sessionFor(r.e,GM.per==='T'?'C':GM.per),routine:'',notes:'',squad:sq(),by:me.uid,at:now}).catch(err=>toast(errMsg(err)));n++});
 if(!n){toast('Marcá al menos una sesión.');return}
 closeModal();toast(n===1?'Se creó 1 sesión.':`Se crearon ${n} sesiones.`);
}

/* ---------- biblioteca de ejercicios ---------- */
let libPat=LIB_PATTERNS[0];
function libAll(){
 const ov={};S.exercises.forEach(d=>{ov[d.id]=d});
 const base=LIB.map(e=>{const o=ov[e.id];return o?{...e,video:safeUrl(o.video),img:okMedia(o.img)?o.img:'',cue:o.cue||e.cue,mat:o.mat,zones:o.zones}:{...e,video:'',img:''}});
 const custom=S.exercises.filter(d=>d.custom&&d.name).map(d=>({id:d.id,custom:true,pattern:d.pattern||LIB_PATTERNS[0],group:d.group||'Propios',name:d.name,level:+d.level||1,cue:d.cue||'',video:safeUrl(d.video),img:okMedia(d.img)?d.img:'',mat:d.mat,zones:d.zones}));
 return [...base,...custom].map(e=>({...e,mat:Array.isArray(e.mat)?e.mat:guessMat(e),zones:Array.isArray(e.zones)?e.zones:guessZones(e)}));
}
const libGroups=pat=>{const g=[];libAll().filter(e=>e.pattern===pat).forEach(e=>{if(!g.includes(e.group))g.push(e.group)});return g};
const lvlPill=l=>`<span class="pill ${l===1?'ok':l===2?'acc':'amber'}">${LEVELS[l]||''}</span>`;
/* material y zonas: se deducen del nombre y se pueden corregir */
const MATS=[['Barra',/barra|landmine|sentadilla (frontal|trasera)|peso muerto (convencional|sumo|rumano$)|hip thrust|press (estricto|con impulso|inclinado)|segundo tiempo/],['Mancuernas o pesa rusa',/mancuerna|pesa rusa|kettlebell|goblet|granjero|carga de un solo lado|con pesa/],['Banda elástica',/banda|el[aá]stic|goma/],['Cajón o banco',/caj[oó]n|banco|step/],['Polea',/polea/],['Máquina',/m[aá]quina/],['Pelota o rueda',/pelota|rueda/],['Deslizador',/deslizador/],['Anillas o barra fija',/anillas|dominada|sost[eé]n arriba|remo invertido/],['Lastre o chaleco',/lastre|chaleco/],['Disco',/disco/],['Conos o vallas',/cono|valla|zigzag|5-0-5|color o n[uú]mero/],['Trineo',/trineo/],['Bastón',/bast[oó]n/]];
const ZONES=[['Isquiotibiales',/isquio|n[oó]rdic|peso muerto|bisagra|buenos d[ií]as|balanceo|sprint/],['Aductores',/aductor|copenhague|sentadilla lateral|patinador|desplazamiento lateral|paso cruzado|paso abierto/],['Tobillo y pantorrilla',/tobillo|pogo|aterrizaje|salto|multisalto|skipping/],['Cuádriceps y rodilla',/sentadilla|zancada|subida al banco|split|aterrizaje|frenada|salto con ca[ií]da|profundidad/],['Glúteo y cadera',/gl[uú]teo|hip thrust|empuje de cadera|puente|cadera|almeja|caminata lateral/],['Core',/plancha|pallof|bicho muerto|perro de caza|rollout|curl-up|sierra|reloj|le[nñ]ador|granjero|levantamiento turco|elevaci[oó]n de tronco|rotaci[oó]n/],['Hombro y tren superior',/press|remo|dominada|flexiones|empuje a un brazo|sost[eé]n/],['Aceleración y cambios de dirección',/aceleraci|salida|sprint|5-0-5|zigzag|cambio|curva|espejo|persecuci|reacci/]];
const guessMat=e=>MATS.filter(([,re])=>re.test(noAcc(e.name))).map(x=>x[0]);
const guessZones=e=>{const n=noAcc(e.name+' '+e.group);const z=ZONES.filter(([,re])=>re.test(n)).map(x=>x[0]);if(!z.length&&e.pattern==='Core')z.push('Core');return z.slice(0,3)};
let libQ='',libLvl='',libF='',libZone='';
const libUse=()=>{const m={};S.routines.forEach(r=>(r.exercises||[]).forEach(x=>{if(x&&x.name){const k=noAcc(x.name).trim();(m[k]=m[k]||new Set()).add(r.id)}}));return m};
const usedIn=(e,U)=>(U[noAcc(e.name).trim()]||new Set()).size;
function libFiltered(){const q=noAcc(libQ).trim();return libAll().filter(e=>(!q||noAcc(e.name+' '+e.cue+' '+e.group).includes(q))&&(!libLvl||e.level===+libLvl)&&(!libF||(libF==='video'?e.video:libF==='novideo'?!e.video:libF==='propios'?e.custom:libF==='sinmat'?!e.mat.length:true))&&(!libZone||e.zones.includes(libZone)))}
function libRow(e,U){const n=usedIn(e,U);
 return `<div class="row r-lib click" data-act="libview" data-id="${esc(e.id)}">${e.img?`<img class="lib-thumb" data-media="${e.img}" alt="" hidden>`:'<span class="lib-thumb ph" aria-hidden="true"></span>'}<div class="main"><div class="t">${esc(e.name)} ${lvlPill(e.level)}${e.custom?' <span class="pill">Propio</span>':''}${e.video?' <span class="pill acc">▶ Video</span>':''}</div><div class="m"><span>${esc(e.cue)}</span></div><div class="m">${e.mat.length?`<span>${esc(e.mat.join(', '))}</span>`:'<span>Sin material</span>'}${e.zones.map(z=>`<span class="pill">${esc(z)}</span>`).join('')}${n?`<span>En ${n} rutina${n>1?'s':''}</span>`:''}</div></div><div class="acts"><button class="btn ghost sm" type="button" data-act="libtor" data-id="${esc(e.id)}">+ Rutina</button></div></div>`}
function vLib(){
 const all=libAll();const withVid=all.filter(e=>e.video).length;const U=libUse();const L=libFiltered();const searching=libQ||libLvl||libF||libZone;
 let out=`<div class="bar"><div><h2>Ejercicios</h2><p>Biblioteca por patrón de movimiento, de lo más simple a lo más complejo. ${all.length} ejercicios, ${withVid} con video cargado. Tocá uno para ver su ficha.</p></div><div class="tools"><button class="btn" type="button" data-act="libpdf">PDF</button><button class="btn primary" type="button" data-act="libnew">+ Ejercicio propio</button></div></div>
 <div class="pl-ctl lib-ctl"><input class="flt" id="libQ" type="search" placeholder="Buscar en toda la biblioteca" value="${esc(libQ)}" autocomplete="off" aria-label="Buscar ejercicio"><select class="flt" id="libLvl" aria-label="Nivel"><option value="">Todos los niveles</option>${[1,2,3].map(l=>`<option value="${l}" ${+libLvl===l?'selected':''}>${LEVELS[l]}</option>`).join('')}</select><select class="flt" id="libZone" aria-label="Zona"><option value="">Todas las zonas</option>${ZONES.map(z=>[z[0],all.filter(e=>e.zones.includes(z[0])).length]).filter(z=>z[1]).map(z=>`<option value="${z[0]}" ${libZone===z[0]?'selected':''}>${z[0]} (${z[1]})</option>`).join('')}</select><select class="flt" id="libF" aria-label="Filtro"><option value="">Todos</option>${[['video','Con video'],['novideo','Sin video'],['sinmat','Sin material'],['propios','Propios']].map(o=>`<option value="${o[0]}" ${libF===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select>${searching?'<button class="btn ghost sm" type="button" data-act="libclear">Limpiar</button>':''}</div><div id="libList">`;
 if(searching){out+=L.length?`<div class="panel"><h3>Resultados <small>${L.length}</small></h3><div class="list" style="border:0;border-radius:0 0 12px 12px">${L.sort((a,b)=>LIB_PATTERNS.indexOf(a.pattern)-LIB_PATTERNS.indexOf(b.pattern)||a.level-b.level).map(e=>libRow(e,U)).join('')}</div></div>`:`<div class="empty"><strong>No hay ejercicios con esos filtros</strong><p>Probá con otra palabra o sacá algún filtro.</p></div>`;return out+'</div>'}
 const top=all.map(e=>({e,n:usedIn(e,U)})).filter(x=>x.n).sort((a,b)=>b.n-a.n).slice(0,6);
 if(top.length)out+=`<div class="panel"><h3>Los más usados en tus rutinas</h3><div class="list" style="border:0;border-radius:0 0 12px 12px">${top.map(x=>libRow(x.e,U)).join('')}</div></div>`;
 out+=`<div class="subnav">${LIB_PATTERNS.map(p=>`<button class="sub ${libPat===p?'on':''}" type="button" data-act="lpat" data-k="${esc(p)}">${esc(p)}<span class="num" style="margin-left:6px;opacity:.75">${all.filter(e=>e.pattern===p).length}</span></button>`).join('')}</div>`;
 libGroups(libPat).forEach(g=>{const rows=all.filter(e=>e.pattern===libPat&&e.group===g).sort((a,b)=>a.level-b.level);
  out+=`<div class="panel"><h3>${esc(g)} <small>${rows.length} · de lo más fácil a lo más difícil</small></h3><div class="list" style="border:0;border-radius:0 0 12px 12px">${rows.map(e=>libRow(e,U)).join('')}</div></div>`});
 return out+`</div><p class="g-note">Al armar una rutina de gimnasio podés elegir los ejercicios de esta biblioteca: se copian con su video e imagen.</p>`;
}
/* ficha del ejercicio */
const ytEmbed=u=>{const m=String(u||'').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([A-Za-z0-9_-]{6,15})/);return m?m[1]:''};
function libNeighbors(e){const g=libAll().filter(x=>x.pattern===e.pattern&&x.group===e.group).sort((a,b)=>a.level-b.level);const i=g.findIndex(x=>x.id===e.id);return {prev:i>0?g[i-1]:null,next:i>=0&&i<g.length-1?g[i+1]:null}}
function openLibView(id){
 const e=libAll().find(v=>v.id===id);if(!e)return;const nb=libNeighbors(e);const rs=S.routines.filter(r=>(r.exercises||[]).some(x=>x&&noAcc(x.name).trim()===noAcc(e.name).trim()));const yt=ytEmbed(e.video);
 openDoc(`<div class="eyebrow">${esc(e.pattern)} · ${esc(e.group)}</div><h1 class="sh-title">${esc(e.name)}</h1>
 <div class="sh-meta">${[['Nivel',LEVELS[e.level]],['Material',e.mat.length?e.mat.join(', '):'Sin material'],['Zonas',e.zones.join(', ')],['Usado en',rs.length?rs.map(r=>r.name).join(', '):'']].filter(x=>x[1]).map(m=>`<div><div class="k">${m[0]}</div><div class="v">${esc(m[1])}</div></div>`).join('')}</div>
 ${yt?`<div class="lib-vid noprint"><iframe src="https://www.youtube-nocookie.com/embed/${yt}" title="Video de ${esc(e.name)}" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`:e.video?`<div class="noprint"><a class="btn" href="${esc(e.video)}" target="_blank" rel="noopener">▶ Ver video</a></div>`:''}
 ${e.img?`<img class="lib-big" data-media="${e.img}" alt="Imagen de ${esc(e.name)}" hidden>`:''}
 ${e.cue?`<div class="sh-sec"><h3>Cómo se hace</h3><div style="font-size:16px">${esc(e.cue)}</div></div>`:''}
 ${nb.prev||nb.next?`<div class="sh-sec"><h3>Progresión</h3><div class="lib-nb">${nb.prev?`<button class="lib-nbb" type="button" data-act="libview" data-id="${esc(nb.prev.id)}"><span class="eyebrow">Si le cuesta · más fácil</span><b>${esc(nb.prev.name)}</b>${lvlPill(nb.prev.level)}</button>`:'<span></span>'}${nb.next?`<button class="lib-nbb" type="button" data-act="libview" data-id="${esc(nb.next.id)}"><span class="eyebrow">Si le sale fácil · más difícil</span><b>${esc(nb.next.name)}</b>${lvlPill(nb.next.level)}</button>`:''}</div></div>`:''}`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="libtor" data-id="${esc(e.id)}">Agregar a una rutina</button><button class="btn" type="button" data-act="libedit" data-id="${esc(e.id)}">Editar</button></div></div>`);
}
/* agregar a una rutina */
function openLibToRoutine(id){
 const e=libAll().find(v=>v.id===id);if(!e)return;closeDoc();const R_=S.routines.filter(isGym).sort((a,b)=>(a.name||'').localeCompare(b.name||''));
 if(!R_.length){toast('Primero creá una rutina de gimnasio.');return}
 const blocks=r=>[...new Set((r.exercises||[]).map(x=>x&&x.block).filter(Boolean))];
 $('#mTitle').textContent='Agregar a una rutina';
 $('#mBody').innerHTML=`<form class="form" id="ltrFrm" data-id="${esc(id)}" novalidate><div class="fld full"><div class="ga-task"><b>${esc(e.name)}</b> ${lvlPill(e.level)}<div class="g-sub">${esc(e.cue)}</div></div></div>
 <div class="fld full"><span class="lb">Rutina</span><div class="cx-why">${R_.map((r,i)=>`<label><input type="radio" name="ltr_r" value="${r.id}" ${i===0?'checked':''}><span>${esc(r.name)} <span class="g-sub">(${(r.exercises||[]).filter(x=>x&&x.name).length} ejercicios${blocks(r).length?' · '+blocks(r).join(', '):''})</span></span></label>`).join('')}</div></div>
 <div class="fld"><label for="ltr_b">Bloque (opcional)</label><input id="ltr_b" list="ltr_bl" placeholder="Ej: Fuerza"><datalist id="ltr_bl">${[...new Set(R_.flatMap(blocks))].map(b=>`<option value="${esc(b)}">`).join('')}</datalist></div>
 <div class="fld"><label for="ltr_sr">Series × reps</label><input id="ltr_sr" placeholder="Ej: 3 × 10"></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Agregar</button></div></form>`;showModal();
}
function saveLibToRoutine(f){
 const e=libAll().find(v=>v.id===f.dataset.id);const r=f.querySelector('input[name="ltr_r"]:checked');if(!e||!r)return;const rt=S.routines.find(x=>x.id===r.value);if(!rt)return;
 const m=$('#ltr_sr').value.match(/(\d+)\s*[x×]\s*(.+)/i);const blk=$('#ltr_b').value.trim();
 const row={name:e.name,sets:m?m[1]:'',reps:m?m[2].trim():'',load:'',rest:'',notes:e.cue||'',block:blk,video:e.video||'',img:e.img||''};
 const ex=(rt.exercises||[]).filter(x=>x&&x.name).map(x=>({...x}));let at=ex.length;if(blk){const li=ex.map(x=>x.block).lastIndexOf(blk);if(li>=0)at=li+1}ex.splice(at,0,row);
 const body={...rt,exercises:ex,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;
 setDoc(doc(db,'routines',rt.id),body).then(()=>{if(rt.shareId)ensureShare({...body,id:rt.id})}).catch(err=>toast(errMsg(err)));closeModal();toast(`Agregado a “${rt.name}”`);
}
/* PDF de la biblioteca */
function libPdf(){
 const U=libUse();const L=(libQ||libLvl||libF||libZone)?libFiltered():libAll().filter(e=>e.pattern===libPat);const title=(libQ||libLvl||libF||libZone)?'Ejercicios · selección':'Ejercicios · '+libPat;
 const groups=[];L.forEach(e=>{const k=e.pattern+' · '+e.group;let g=groups.find(x=>x.k===k);if(!g){g={k,L:[]};groups.push(g)}g.L.push(e)});
 openDoc(sheetHead(esc(title))+groups.map(g=>`<div class="sh-sec"><h3>${esc(g.k)}</h3><div class="tablewrap sh-table"><table><thead><tr><th>Ejercicio</th><th>Nivel</th><th>Cómo se hace</th><th>Material</th></tr></thead><tbody>${g.L.sort((a,b)=>a.level-b.level).map(e=>`<tr><td><b>${esc(e.name)}</b>${e.video?'<div class="g-sub">Con video en la app</div>':''}</td><td>${LEVELS[e.level]}</td><td style="white-space:normal">${esc(e.cue)}</td><td>${esc(e.mat.join(', ')||'—')}</td></tr>`).join('')}</tbody></table></div></div>`).join(''),
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`);
}
function openLibEdit(id){
 const e=id?libAll().find(v=>v.id===id):null;const isNew=!e;const custom=isNew||e.custom;
 editing={lib:id||null,custom};$('#mTitle').textContent=isNew?'Ejercicio propio':e.name;
 const pat=e?e.pattern:libPat;
 $('#mBody').innerHTML=`<form class="form" id="libFrm" novalidate>
 ${custom?`<div class="fld full"><label for="lb_name">Nombre *</label><input id="lb_name" value="${esc(e?e.name:'')}" required></div>
 <div class="fld"><label for="lb_pat">Patrón</label><select id="lb_pat">${LIB_PATTERNS.map(p=>`<option ${p===pat?'selected':''}>${esc(p)}</option>`).join('')}</select></div>
 <div class="fld"><label for="lb_lvl">Nivel</label><select id="lb_lvl">${[1,2,3].map(l=>`<option value="${l}" ${e&&e.level===l?'selected':''}>${LEVELS[l]}</option>`).join('')}</select></div>
 <div class="fld full"><label for="lb_group">Grupo</label><input id="lb_group" value="${esc(e?e.group:'')}" list="lb_groups" placeholder="Ej: Una pierna"><datalist id="lb_groups">${libGroups(pat).map(g=>`<option value="${esc(g)}">`).join('')}</datalist></div>`
 :`<div class="fld full"><span style="font-size:14px;color:var(--muted)">${esc(e.pattern)} · ${esc(e.group)} · ${LEVELS[e.level]}</span></div>`}
 <div class="fld full"><label for="lb_cue">Indicaciones</label><textarea id="lb_cue" rows="3">${esc(e?e.cue:'')}</textarea></div>
 <div class="fld full"><span class="lb">Material</span><div class="g-days lb-chk">${MATS.map(m=>`<label><input type="checkbox" data-lbmat value="${m[0]}" ${e&&e.mat.includes(m[0])?'checked':''}><span>${m[0]}</span></label>`).join('')}</div><span class="hint">Si no marcás nada, queda como “sin material”.</span></div>
 <div class="fld full"><span class="lb">Zonas que trabaja</span><div class="g-days lb-chk">${ZONES.map(z=>`<label><input type="checkbox" data-lbzone value="${z[0]}" ${e&&e.zones.includes(z[0])?'checked':''}><span>${z[0]}</span></label>`).join('')}</div></div>
 <div class="fld full"><label for="lb_video">Video (link de YouTube)</label><input id="lb_video" type="url" inputmode="url" autocapitalize="off" value="${esc(e?e.video:'')}" placeholder="https://youtu.be/…"><span class="hint">Para un video propio, subilo a YouTube como “no listado” y pegá el link acá. En la ficha del ejercicio se ve adentro de la app.</span></div>
 <div class="fld full"><label for="lb_img">Imagen del ejercicio</label>${imgField('lb_img',e?e.img:'','img')}</div>
 <div class="formacts">${e&&e.custom?`<button type="button" class="btn ghost danger" data-act="del" data-col="exercises" data-id="${esc(e.id)}">Borrar</button>`:''}<button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;
 hydrateMedia($('#mBody'));showModal();
}
function saveLib(ev){
 ev.preventDefault();if(!editing)return;const {lib:id,custom}=editing;
 let video=$('#lb_video').value.trim();if(video&&!/^https?:\/\//i.test(video))video='https://'+video;
 if(video&&!safeUrl(video)){toast('Ese link de video no es válido.');return}
 const img=$('#libFrm .imgfld input[type=hidden]').value;
 const body={cue:$('#lb_cue').value.trim(),video,img:okMedia(img)?img:'',mat:[...document.querySelectorAll('[data-lbmat]:checked')].map(c=>c.value),zones:[...document.querySelectorAll('[data-lbzone]:checked')].map(c=>c.value),editBy:me.uid,editAt:new Date().toISOString()};
 if(custom){const name=$('#lb_name').value.trim();if(!name){toast('Escribí el nombre del ejercicio.');return}
  Object.assign(body,{custom:true,name,pattern:$('#lb_pat').value,level:+$('#lb_lvl').value,group:$('#lb_group').value.trim()||'Propios'});libPat=body.pattern}
 const ref=id?doc(db,'exercises',id):doc(collection(db,'exercises'));
 setDoc(ref,body).catch(err=>toast(err&&err.code==='permission-denied'?'Falta actualizar las reglas de Firebase para guardar ejercicios.':errMsg(err)));
 closeModal();toast('Ejercicio guardado');
}
const libPickHTML=()=>`<div class="libpick"><span class="lb" style="flex-basis:100%">Agregar de la biblioteca</span><select id="lp_pat" aria-label="Patrón de movimiento">${LIB_PATTERNS.map(p=>`<option>${esc(p)}</option>`).join('')}</select><select id="lp_ex" aria-label="Ejercicio">${libPickOpts(LIB_PATTERNS[0])}</select><button type="button" class="btn sm" data-act="libadd">Agregar</button></div>`;
function libPickOpts(pat){const all=libAll().filter(e=>e.pattern===pat);return libGroups(pat).map(g=>`<optgroup label="${esc(g)}">${all.filter(e=>e.group===g).sort((a,b)=>a.level-b.level).map(e=>`<option value="${esc(e.id)}">${esc(e.name)}${e.video?' ▶':''}</option>`).join('')}</optgroup>`).join('')}

/* ---------- asistencia ---------- */

function inAttRange(s){const t=today();if(!s.date)return false;
 if(attRange==='30')return inLastDays(s.date,30);if(attRange==='mes')return s.date.slice(0,7)===t.slice(0,7);
 if(attRange==='micro'){const m=microOf(t);return m?inRange(s.date,m):false}if(attRange==='meso'){const m=mesoOf(t);return m?inRange(s.date,m):false}
 if(attRange==='custom')return (!attFrom||s.date>=attFrom)&&(!attTo||s.date<=attTo);return true}
const attSessions=()=>S.sessions.filter(s=>!s.cancel&&hasAtt(s)&&inAttRange(s));
const ATT_RANGES=[['30','Últimos 30 días'],['mes','Este mes'],['micro','Microciclo actual'],['meso','Mesociclo actual'],['todo','Toda la temporada'],['custom','Elegir fechas']];
const attRangeName=()=>attRange==='custom'?`del ${attFrom?fdy(attFrom):'inicio'} al ${attTo?fdy(attTo):'hoy'}`:(ATT_RANGES.find(x=>x[0]===attRange)||ATT_RANGES[0])[1].toLowerCase();
function cxLine(){const L=S.sessions.filter(s=>s.cancel&&inAttRange(s));if(!L.length)return '';const g={};L.forEach(s=>{g[s.cancel]=(g[s.cancel]||0)+1});
 return `<p class="cx-line">Sesiones suspendidas en el período: <b>${L.length}</b> (${CX.filter(c=>g[c[0]]).map(c=>g[c[0]]+' '+c[3]).join(', ')}). <button class="linkbtn" type="button" data-act="tab" data-k="sessions">Ver</button></p>`}
const ATT_CL={P:'ok',T:'amber',I:'warn',L:'mut'};const attCl=v=>v?(ATT_CL[v]||'acc'):'';
const ATT_SH={P:'P',D:'D',T:'T',I:'I',L:'L',JE:'E',JT:'Tr',JS:'Es',JP:'Pe',JV:'V',JN:'Se',JO:'O'};
function attRows(ss){return sortedPlayers().map(p=>({p,c:attStats(p.id,ss)})).filter(r=>r.c.n).sort((a,b)=>(a.c.pct??101)-(b.c.pct??101))}
function vAtt(){
 const opt=ATT_RANGES.map(([v,l])=>`<option value="${v}" ${attRange===v?'selected':''}>${l}</option>`).join('');
 const ss=attSessions();
 const h=`<div class="bar"><div><h2>Asistencia</h2><p>Se toma desde cada sesión con el botón Asistencia. El % no cuenta los días de lesión ni las sesiones suspendidas.</p></div><div class="tools"><select class="flt" id="attRange" aria-label="Período">${opt}</select>${ss.length?`<button class="btn" type="button" data-act="attwa">Resumen por WhatsApp</button><button class="btn" type="button" data-act="attxls">Excel</button><button class="btn" type="button" data-act="attpdf">PDF</button>`:''}</div></div>
 ${attRange==='custom'?`<div class="g-ctl"><div class="fld"><label for="attFrom">Desde</label><input id="attFrom" type="date" value="${esc(attFrom)}"></div><div class="fld"><label for="attTo">Hasta</label><input id="attTo" type="date" value="${esc(attTo)}"></div></div>`:''}`;
 if(!S.players.length)return h+empty('Sin jugadores','Cargá el plantel para empezar a tomar asistencia.','players','Agregar jugador');
 if(!ss.length)return h+cxLine()+`<div class="empty"><strong>Sin asistencias en este período</strong><p>Abrí una sesión y tocá <b>Asistencia</b> para marcar presentes, tardes y ausencias con su motivo.</p></div>`;
 const rows=attRows(ss);const grp=Math.round(ss.map(sessGroupPct).filter(x=>x!=null).reduce((a,b,_,A)=>a+b/A.length,0)*100);
 const cell=v=>v?`<td class="r num">${v}</td>`:`<td class="r num" style="color:var(--muted)">–</td>`;
 const view=`<div class="seg2 att-view"><label><input type="radio" name="attview" value="tabla" ${attView==='tabla'?'checked':''}><span>Tabla</span></label><label><input type="radio" name="attview" value="grilla" ${attView==='grilla'?'checked':''}><span>Grilla por sesión</span></label></div>`;
 let body;
 if(attView==='grilla'){const L=[...ss].sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||''));
  body=`<div class="tablewrap att-grid"><table><thead><tr><th class="ag-p">Jugador</th>${L.map(s=>`<th class="ag-d" title="${esc(s.type||'')}"><span>${DOW[parse(s.date).getDay()].slice(0,2)}</span><span class="num">${fd(s.date)}</span></th>`).join('')}<th class="r">%</th></tr></thead><tbody>${sortedPlayers().filter(p=>L.some(s=>attMap(s)[p.id])).map(p=>{const c=attStats(p.id,L);return `<tr><td class="ag-p"><button class="linkbtn" type="button" data-act="player" data-id="${p.id}">${esc(p.name)}</button></td>${L.map(s=>{const v=attMap(s)[p.id];return `<td class="ag-c">${v?`<span class="ag-dot ${attCl(v)}" title="${esc(fd(s.date)+' · '+(ATT_LABEL[v]||''))}">${ATT_SH[v]||''}</span>`:''}</td>`}).join('')}<td class="r"><span class="pill ${c.pct==null?'':c.pct>=85?'ok':c.pct>=70?'amber':'warn'}">${c.pct==null?'–':c.pct+'%'}</span></td></tr>`}).join('')}</tbody></table></div>
  <div class="att-legend">${[['P','Presente'],['D','Diferenciado'],['T','Tarde'],['E','Enfermedad'],['Tr','Trabajo'],['Es','Estudio'],['Pe','Permiso del CT'],['V','Viaje'],['Se','Selección'],['O','Otra justificada'],['I','Injustificada'],['L','Lesionado']].map(x=>`<span><span class="ag-dot ${attCl(Object.keys(ATT_SH).find(k=>ATT_SH[k]===x[0]))}">${x[0]}</span>${x[1]}</span>`).join('')}</div>`}
 else body=`<div class="tablewrap"><table><thead><tr><th>Jugador</th><th class="r">Ses.</th><th class="r">Pres.</th><th class="r">Tarde</th><th class="r">Justif.</th><th class="r">Injust.</th><th class="r">Lesión</th><th class="r">%</th></tr></thead><tbody>
 ${rows.map(({p,c})=>{const jt=ATT.filter(a=>a[0][0]==='J'&&c[a[0]]).map(a=>a[1].replace('Justificada · ','')+': '+c[a[0]]).join(', ');return `<tr class="click" data-act="player" data-id="${p.id}"><td><span class="num" style="color:var(--muted)">${isNum(p.number)?+p.number:''}</span> ${esc(p.name)}</td>${cell(c.n)}${c.D?`<td class="r num">${c.P+c.D} <span class="g-sub">(${c.D} dif.)</span></td>`:cell(c.P)}${c.T?`<td class="r num">${c.T}${c.late?` <span class="g-sub">(${c.late}')</span>`:''}</td>`:cell(0)}${c.J?`<td class="r num" title="${esc(jt)}">${c.J}<div class="g-sub" style="white-space:normal;font-size:11px">${esc(jt)}</div></td>`:cell(0)}${c.I?`<td class="r num" style="color:var(--warn);font-weight:600">${c.I}</td>`:cell(0)}${cell(c.L)}<td class="r"><span class="pill ${c.pct==null?'':c.pct>=85?'ok':c.pct>=70?'amber':'warn'}">${c.pct==null?'–':c.pct+'%'}</span></td></tr>`}).join('')}
 </tbody></table></div>`;
 return h+`<div class="stats"><div class="stat"><div class="k">Asistencia del grupo</div><div class="v">${grp} %</div><div class="s">${attRangeName()}</div></div><div class="stat"><div class="k">Sesiones</div><div class="v">${ss.length}</div><div class="s">con asistencia tomada</div></div><div class="stat"><div class="k">Injustificadas</div><div class="v ${rows.some(r=>r.c.I)?'warn':''}">${rows.reduce((a,r)=>a+r.c.I,0)}</div><div class="s">en el período</div></div><div class="stat"><div class="k">Llegadas tarde</div><div class="v">${rows.reduce((a,r)=>a+r.c.T,0)}</div><div class="s">${rows.reduce((a,r)=>a+r.c.late,0)?rows.reduce((a,r)=>a+r.c.late,0)+' min en total':'en el período'}</div></div></div>`
 +view+body+`<p style="margin:0;font-size:13px;color:var(--muted)">Tocá un jugador para ver su ficha.</p>`+cxLine();
}
function attSummaryText(){
 const ss=attSessions();const rows=attRows(ss);const grp=Math.round(ss.map(sessGroupPct).filter(x=>x!=null).reduce((a,b,_,A)=>a+b/A.length,0)*100);
 const abs=rows.filter(r=>r.c.J||r.c.I).sort((a,b)=>(b.c.J+b.c.I)-(a.c.J+a.c.I));const lt=rows.filter(r=>r.c.T).sort((a,b)=>b.c.T-a.c.T);
 const why=c=>[...ATT.filter(a=>a[0][0]==='J'&&c[a[0]]).map(a=>c[a[0]]+' '+a[1].replace('Justificada · ','')),c.I?c.I+' sin justificar':''].filter(Boolean).join(', ');
 return [`Asistencia · ${attRangeName()}${squads().length>1?' · '+sqName():''}`,`${ss.length} sesiones · ${grp} % del grupo`,abs.length?'\nFaltaron:\n'+abs.map(r=>`- ${r.p.name}: ${r.c.J+r.c.I} (${why(r.c)})`).join('\n'):'\nNo faltó nadie.',lt.length?'\nLlegaron tarde:\n'+lt.map(r=>`- ${r.p.name}: ${r.c.T}${r.c.late?' ('+r.c.late+' min)':''}`).join('\n'):'',(()=>{const low=rows.filter(r=>r.c.pct!=null&&r.c.pct<70);return low.length?'\nPor debajo del 70 %: '+low.map(r=>`${r.p.name} (${r.c.pct} %)`).join(', '):''})()].filter(Boolean).join('\n');
}
function openAttWa(){const txt=attSummaryText();$('#mTitle').textContent='Resumen de asistencia';$('#mBody').innerHTML=`<div class="form">${waBox(txt)}</div>`;showModal()}
function attTableData(){const ss=attSessions();const rows=attRows(ss);
 const cols=[['N°',r=>isNum(r.p.number)?+r.p.number:''],['Jugador',r=>r.p.name],['Sesiones',r=>r.c.n],['Presentes',r=>r.c.P+(r.c.D||0)],['Diferenciado',r=>r.c.D||0],['Tarde',r=>r.c.T],['Minutos tarde',r=>r.c.late||''],...ATT.filter(a=>a[0][0]==='J').map(a=>[a[1].replace('Justificada · ','Just. '),r=>r.c[a[0]]||'']),['Injustificadas',r=>r.c.I],['Lesionado',r=>r.c.L],['%',r=>r.c.pct??'']];
 return {ss,rows,cols}}
function attXls(){const {rows,cols}=attTableData();const q=v=>{const x=String(v??'');return /[;"\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x};
 const csv='﻿'+[cols.map(c=>q(c[0])).join(';'),...rows.map(r=>cols.map(c=>q(c[1](r))).join(';'))].join('\r\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`asistencia-${today()}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}}
function attPdf(){const {ss,rows,cols}=attTableData();const keep=cols.filter((c,i)=>i<2||rows.some(r=>c[1](r)!==''&&c[1](r)!==0));
 openDoc(`${sheetHead('Asistencia · '+esc(attRangeName())+(squads().length>1?' · '+esc(sqName()):''))}<p style="margin:0;font-size:13px;color:var(--muted)">${ss.length} sesiones con asistencia. El % no cuenta los días de lesión ni las sesiones suspendidas.</p><div class="tablewrap sh-table"><table><thead><tr>${keep.map(c=>`<th>${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${keep.map(c=>`<td>${esc(c[1](r))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn" type="button" data-act="attxls">Excel</button><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`)}
/* ficha del jugador */
function playerAttHTML(id,as){
 const AS=sessOrder().filter(s=>!s.cancel&&hasAtt(s)&&attMap(s)[id]).reverse();if(!AS.length)return '<div style="color:var(--muted)">Sin registros de asistencia.</div>';
 const first=attMap(AS[0])[id];let n=0;const pres=x=>isPres(x);for(const s of AS){const v=attMap(s)[id];if(v==='L')continue;if(pres(v)===pres(first)||first==='L')n++;else break}
 const streak=first==='L'?'':n===1?(pres(first)?'Vino a la última sesión':'Faltó a la última sesión'):pres(first)?`Vino a las últimas ${n} sesiones`:`Faltó a las últimas ${n} sesiones`;
 const abs=AS.filter(s=>isAbs(attMap(s)[id])).slice(0,5);const mo=today().slice(0,7);const lt=AS.filter(s=>s.date.slice(0,7)===mo&&attMap(s)[id]==='T');const ltm=lt.reduce((a,s)=>a+(s.late&&isNum(s.late[id])?+s.late[id]:0),0);
 return `<div class="mini">${[['Últimos 30 días',as.pct!=null?as.pct+' % ('+as.n+' sesiones)':'—'],['Racha',streak],['Tarde este mes',lt.length?lt.length+(ltm?` (${ltm} min)`:''):'']].filter(x=>x[1]).map(f=>`<div><span style="color:var(--muted)">${f[0]}</span><span>${esc(f[1])}</span></div>`).join('')}</div>
 ${abs.length?`<div style="margin-top:8px;font-size:14px"><span style="color:var(--muted)">Últimas ausencias:</span> ${abs.map(s=>`${DOW[parse(s.date).getDay()]} ${fd(s.date)} (${esc((ATT_LABEL[attMap(s)[id]]||'').replace('Justificada · ','').toLowerCase())})`).join(' · ')}</div>`:''}`;
}
/* confirmaciones de los jugadores */
const CONF_WHY=[['Enfermedad','JE'],['Trabajo','JT'],['Estudio','JS'],['Viaje','JV'],['Otro','JO']];
const confOf=(pid,date)=>S.checkins.filter(c=>c.kind==='conf'&&c.player===pid&&c.date===date).sort((a,b)=>(b.at||'').localeCompare(a.at||''))[0];
const confNo=c=>!!c&&/^No voy/.test(c.activity||'');
const confWhy=c=>{const m=String(c&&c.activity||'').split(' · ')[1]||'';return m};
function confCounts(s){const scope=sGroup(s)?S.players.filter(p=>sGroup(s).includes(p.id)):S.players;let y=0,n=0,q=0;scope.forEach(p=>{const c=confOf(p.id,s.date);if(!c)q++;else if(confNo(c))n++;else y++});return {y,n,q,tot:scope.length}}
function confLine(s){const c=confCounts(s);if(!c.y&&!c.n)return '';return `<span class="conf-line">Confirmaron <b>${c.y}</b> · No vienen <b>${c.n}</b> · Sin responder ${c.q}</span>`}
/* toma de asistencia rápida */
function attDefault(p,s){const a=availability(p.id)[0];if(a==='Lesionado'||a==='Readaptación')return 'L';if(a==='Con permiso')return 'JP';if(a==='Enfermo')return 'JE';const c=confOf(p.id,s.date);if(confNo(c)){const w=CONF_WHY.find(x=>x[0]===confWhy(c));return w?w[1]:'JO'}return ''}
const attGrp=v=>!v?'':isPres(v)||v==='L'?v:'A';
function attExtra(v,late,c){
 if(attGrp(v)==='A')return `<select data-reason aria-label="Motivo">${ATT.filter(a=>a[0][0]==='J'||a[0]==='I').map(a=>`<option value="${a[0]}" ${a[0]===v?'selected':''}>${a[1]}</option>`).join('')}</select>`;
 if(v==='T')return `<input data-late type="number" inputmode="numeric" min="1" max="180" value="${esc(late??'')}" placeholder="Minutos tarde (opcional)">`;
 return '';
}
function attRowHTML(p,s,v,late){const c=confOf(p.id,s.date);const av=availability(p.id);
 const tags=`${av[0]!=='Disponible'?` <span class="pill ${av[1]}">${av[0]}</span>`:''}${c?(confNo(c)?` <span class="pill acc">Avisó que no viene${confWhy(c)?' · '+esc(confWhy(c).toLowerCase()):''}</span>`:` <span class="pill ok">Confirmó</span>`):''}`;
 return `<div class="att-row2" data-row-att="${p.id}"><div class="ar-nm"><span class="n">${isNum(p.number)?+p.number:''}</span><span class="nm">${esc(p.name)}${tags}${c&&c.note?`<span class="g-sub" style="display:block">${esc(c.note)}</span>`:''}</span></div>
 <div class="ar-btns">${[['P','Presente'],['D','Dif.'],['T','Tarde'],['A','Ausente'],['L','Lesión']].map(b=>`<button type="button" class="ab ab-${b[0]} ${attGrp(v)===b[0]?'on':''}" data-act="attv" data-v="${b[0]}">${b[1]}</button>`).join('')}</div>
 <div class="ar-x">${attExtra(v,late,c)}</div><input type="hidden" data-att="${p.id}" value="${esc(v)}"></div>`}
function attRowSet(row,g){const pid=row.dataset.rowAtt;const s=S.sessions.find(x=>x.id===(editing&&editing.id));const h=row.querySelector('[data-att]');const cur=h.value;
 let v=g;if(g==='A'){v=attGrp(cur)==='A'?cur:(()=>{const d=s?attDefault(pl(pid)||{id:pid},s):'';return attGrp(d)==='A'?d:'I'})()}
 h.value=v;row.querySelectorAll('.ab').forEach(b=>b.classList.toggle('on',b.dataset.v===attGrp(v)));row.querySelector('.ar-x').innerHTML=attExtra(v,(row.querySelector('[data-late]')||{}).value,null);attCount()}
function openAtt(sid){
 const s=S.sessions.find(x=>x.id===sid);if(!s)return;
 if(s.cancel){toast('La sesión está suspendida. Reactivala para tomar asistencia.');return}
 if(!S.players.length){toast('Primero cargá el plantel.');return}
 const m=attMap(s)||{};const NUM=sessNums();const had=hasAtt(s);const late=s.late||{};
 editing={key:'att',col:'sessions',id:sid};
 $('#mTitle').textContent='Asistencia · Sesión N° '+NUM[sid];
 $('#mBody').innerHTML=`<form class="form" id="attFrm" novalidate><div class="fld full" style="gap:8px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><span style="font-size:14px">${esc(s.type||'Sesión')} · ${DOW[parse(s.date).getDay()]} ${fdy(s.date)}${confLine(s)?' · '+confLine(s):''}</span><span class="tools" style="gap:4px"><button type="button" class="btn sm" data-act="attall">Todos presentes</button><button type="button" class="btn ghost sm" data-act="attclear">Limpiar</button></span></div>
 ${sGroup(s)?`<p class="hint" style="margin:0">Sesión para un grupo: ${sGroup(s).length} jugadores.</p>`:''}<div class="att-list">${sortedPlayers().filter(p=>!sGroup(s)||sGroup(s).includes(p.id)||m[p.id]).map(p=>attRowHTML(p,s,m[p.id]||(had?'':attDefault(p,s)),late[p.id])).join('')}</div>
 <div id="attCount" style="font-size:13px;color:var(--muted)"></div></div>
 <div class="fld"><label for="att_rpe">RPE promedio del grupo (1–10)</label><input id="att_rpe" type="number" inputmode="decimal" min="1" max="10" step="0.5" value="${esc(s.rpe??'')}"><span class="hint">Carga = RPE × ${sessDuration(s)||'minutos'} min.${(()=>{const pr=rpesOf(s.date).filter(c=>c.activity==='Equipo'&&isNum(c.rpe));if(!pr.length)return'';const av=Math.round(pr.reduce((a,c)=>a+ +c.rpe,0)/pr.length*2)/2;return ` Promedio que cargaron los jugadores: <b>${av}</b> (${pr.length} respuesta${pr.length>1?'s':''}). <button type="button" class="linkbtn" data-act="userpe" data-v="${av}">Usar</button>`})()}</span></div>
 <div class="fld full"><label for="att_notes">Observaciones de la sesión</label><textarea id="att_notes">${esc(s.notes||'')}</textarea></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar asistencia</button></div></form>`;
 showModal();attCount();
}
function attCount(){const sel=[...document.querySelectorAll('[data-att]')];const c={};sel.forEach(x=>{const g=attGrp(x.value);c[g]=(c[g]||0)+1});const el=$('#attCount');if(el)el.textContent=`Presentes ${(c.P||0)+(c.T||0)+(c.D||0)}${c.T||c.D?' ('+[c.T?c.T+' tarde':'',c.D?c.D+' dif.':''].filter(Boolean).join(', ')+')':''} · Ausentes ${c.A||0} · Lesionados ${c.L||0} · Sin marcar ${c['']||0}`}
function saveAtt(e){
 e.preventDefault();const sid=editing&&editing.id;const s=S.sessions.find(x=>x.id===sid);if(!s)return;
 const att={},late={};document.querySelectorAll('[data-row-att]').forEach(r=>{const pid=r.dataset.rowAtt;const v=r.querySelector('[data-att]').value;if(v)att[pid]=v;const l=r.querySelector('[data-late]');if(v==='T'&&l&&+l.value>0)late[pid]=Math.round(+l.value)});
 let rpe=$('#att_rpe').value.trim();if(rpe!==''){rpe=Number(rpe.replace(',','.'));if(isNaN(rpe)||rpe<1||rpe>10){toast('El RPE va de 1 a 10.');return}}
 const body={...s,att,late,rpe,notes:$('#att_notes').value.trim(),editBy:me.uid,editAt:new Date().toISOString()};delete body.id;delete body.attendance;
 setDoc(doc(db,'sessions',sid),body).catch(err=>toast(errMsg(err)));closeModal();toast('Asistencia guardada');
}
/* próximas sesiones en el link de cada jugador */
const exKey=n=>{const w=noAcc(n).split(/[^a-zñ]+/).filter(x=>x.length>3&&!['maximo','estimado','trasera','frontal','barra','mancuerna','mancuernas','pierna','piernas','con','para'].includes(x));return w[0]||''};
function gymSets(pid){return S.checkins.filter(c=>c.kind==='gym'&&c.player===pid&&Array.isArray(c.ex)).flatMap(c=>c.ex.filter(e=>e&&e.n&&isNum(e.kg)&&e.kg>0).map(e=>({date:c.date,n:e.n,k:exKey(e.n),kg:+e.kg,reps:parseInt(e.r)||null})))}
function rmFor(pid,name){const k=exKey(name);if(!k)return null;
 const t=S.tests.filter(t=>t.player===pid&&/m[aá]ximo|1\s*rm/i.test(t.test||'')&&exKey(t.test)===k&&isNum(t.value)).sort(byDateDesc)[0];
 const est=gymSets(pid).filter(x=>x.k===k&&inLastDays(x.date,90)&&x.reps&&x.reps<=12).map(x=>({v:est1RM(x.kg,x.reps),date:x.date})).filter(x=>x.v).sort((a,b)=>b.v-a.v)[0];
 if(t&&(!est||t.date>=est.date))return {kg:+t.value,src:'test'};return est?{kg:Math.round(est.v),src:'estimado'}:t?{kg:+t.value,src:'test'}:null}
function rmMap(p,r){const m={};(r.exercises||[]).filter(x=>x&&x.name).forEach((x,i)=>{if(x.prog==='Sí'||pctOf(x.load)){const v=rmFor(p.id,x.name);if(v)m[i]=v.kg}});return m}
function rLast(r){const L=S.sessions.filter(s=>s.routine===r.id&&!s.cancel&&s.date<=today()).map(s=>s.date).sort();return L[L.length-1]||null}
function rDue(r){if(!isNum(r.freq)||r.freq===''||+r.freq<=0||isGym(r))return null;const last=rLast(r);const lim=Math.ceil(7/+r.freq)+1;const d=last?daysBetween(last,today()):null;return {last,d,late:d!=null&&d>lim,lim}}
function plRoutines(p){const inj=activeInj().filter(i=>i.player===p.id&&i.rehab).sort(byDateDesc)[0];
 const L=S.routines.filter(r=>Array.isArray(r.assigned)&&r.assigned.includes(p.id)||(inj&&inj.rehab===r.id));
 return L.map(r=>({name:r.name||'',sid:r.shareId||ensureShare(r),rm:isGym(r)?rmMap(p,r):{},phase:inj&&inj.rehab===r.id?inj.phase||'':r.vac?vacPhase(r):''}))}
const plNext=p=>sessOrder().filter(s=>!s.cancel&&s.date>=today()&&daysBetween(today(),s.date)<=7&&(!sGroup(s)||sGroup(s).includes(p.id))).slice(0,4).map(s=>({date:s.date,time:s.time||'',type:s.type||'Entrenamiento'}));
let plTimer=0;
function autoPlinks(){
 if(!me||!['players','sessions','routines','tests','checkins','injuries'].every(c=>LOADED.has(c)))return;clearTimeout(plTimer);
 plTimer=setTimeout(()=>{const ps=S.players.filter(p=>p.linkId);if(!ps.length)return;const sig=JSON.stringify(ps.map(p=>[p.id,p.linkId,p.name,plNext(p),S.routines.filter(r=>Array.isArray(r.assigned)&&r.assigned.includes(p.id)).map(r=>[r.id,r.shareId,isGym(r)?rmMap(p,r):0,r.vac?vacPhase(r):'']),activeInj().filter(i=>i.player===p.id&&i.rehab).map(i=>[i.rehab,i.phase])]));const key='ct_plsig_'+sq();
  let old='';try{old=localStorage.getItem(key)||''}catch(_){}if(old===sig)return;try{localStorage.setItem(key,sig)}catch(_){}
  ps.forEach(p=>{const routines=plRoutines(p);setDoc(doc(db,'plinks',p.linkId),{player:p.id,name:p.name||'',club:club.short||club.name||'',logo:okMedia(club.logo)?club.logo:'',routines,next:plNext(p),updatedAt:new Date().toISOString()}).catch(()=>{})})},2500);
}
/* ---------- suspender y pasar de día ---------- */
const CX=[['lluvia','Lluvia o cancha en mal estado','Lluvia','por lluvia o cancha','por lluvia'],['feriado','Feriado','Feriado','por feriado','por el feriado'],['partido','Partido reprogramado','Partido reprog.','por partido reprogramado','porque se reprogramó el partido'],['ct','Decisión del cuerpo técnico','Decisión del CT','por decisión del CT','por decisión del cuerpo técnico'],['otro','Otro motivo','Otro','por otro motivo','']];
const cxRow=k=>CX.find(x=>x[0]===k)||CX[4];
const cxLong=k=>cxRow(k)[1];
const cxShort=s=>cxRow(s.cancel)[2];
const dayLong=d=>`${DOWL[parse(d).getDay()]} ${fd(d)}`;
const relDay=d=>d===today()?'de hoy ':d===addDays(today(),1)?'de mañana ':'del ';
const nextActive=(s,from)=>sessOrder().find(x=>x.id!==s.id&&!x.cancel&&x.date>from);
function freeDays(s,after){
 const c=microOf(s.date);if(!c)return [];const t=today();const mds=microMatches(c).map(m=>m.date);const lim=mds.find(d=>d>s.date)||c.end;
 return microDays(c).filter(d=>d!==s.date&&d>=t&&d<lim&&(!after||d>s.date)&&!mds.includes(d)&&!S.sessions.some(x=>x.date===d&&!x.cancel&&x.id!==s.id));
}
const dayChips=(L,act,id)=>`<div class="cx-days">${L.map(d=>{const code=mdCode(d);return `<button class="chip" type="button" data-act="${act}" data-id="${id}" data-d="${d}"><b>${DOW[parse(d).getDay()]} ${fd(d)}</b>${code}</button>`}).join('')}</div>`;
function waBox(txt){return `<div class="fld full"><label for="wa_txt">Mensaje para el grupo</label><textarea id="wa_txt" rows="4">${esc(txt)}</textarea><span class="hint">Lo podés cambiar antes de mandarlo.</span></div><div class="formacts"><button type="button" class="btn" data-act="close">Listo</button><a class="btn primary" id="waLink" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">Enviar por WhatsApp</a></div>`}
function openCancel(sid){
 const s=S.sessions.find(x=>x.id===sid);if(!s)return;closeDoc();
 $('#mTitle').textContent='Suspender sesión';
 $('#mBody').innerHTML=`<form class="form" id="cxFrm" data-id="${sid}" novalidate>
 <div class="fld full"><span style="font-size:15px"><b>${esc(s.type||'Sesión')}</b> · ${DOW[parse(s.date).getDay()]} ${fdy(s.date)}${s.time?' · '+esc(s.time)+' h':''}</span></div>
 <div class="fld full"><span class="lb">Motivo</span><div class="cx-why">${CX.map((c,i)=>`<label><input type="radio" name="cx_r" value="${c[0]}" ${i===0?'checked':''}><span>${c[1]}</span></label>`).join('')}</div></div>
 <div class="fld full"><label for="cx_n">Nota (opcional)</label><input id="cx_n" maxlength="200" placeholder="Ej.: la cancha está inundada"></div>
 ${hasAtt(s)||isNum(s.rpe)?`<div class="banner full">Esta sesión ya tiene ${hasAtt(s)?'asistencia':''}${hasAtt(s)&&isNum(s.rpe)?' y ':''}${isNum(s.rpe)?'RPE':''} cargad${hasAtt(s)&&isNum(s.rpe)?'os':'a'}. Si la suspendés deja de contar; si después la reactivás, vuelve a contar como estaba.</div>`:''}
 <p class="g-sub full" style="margin:0">No cuenta para la asistencia ni para la carga, y no aparece en Pendientes. Lo planificado (tareas, objetivos) queda guardado.</p>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">${hasAtt(s)?'Suspender igual':'Suspender sesión'}</button></div></form>`;
 showModal();
}
function cxMsg(s,moved){
 const r=cxRow(s.cancel);let t=`Se suspende el entrenamiento ${relDay(s.date)}${dayLong(s.date)}${s.time?' ('+s.time+' h)':''}${r[4]?' '+r[4]:''}.`;
 if(s.cancelNote)t+=' '+s.cancelNote.replace(/\.?$/,'.');
 const n=moved||nextActive(s,s.date);
 if(moved)t+=`\nSe pasa al ${dayLong(moved.date)}${moved.time?' a las '+moved.time+' h':''}.`;
 else if(n)t+=`\nPróximo entrenamiento: ${dayLong(n.date)}${n.time?' a las '+n.time+' h':''}.`;
 return t;
}
function saveCancel(f){
 const s=S.sessions.find(x=>x.id===f.dataset.id);if(!s)return;const now=new Date().toISOString();
 const r=f.querySelector('input[name="cx_r"]:checked');
 const body={...s,cancel:r?r.value:'otro',cancelNote:$('#cx_n').value.trim(),cancelBy:me.uid,cancelAt:now,editBy:me.uid,editAt:now};delete body.id;
 setDoc(doc(db,'sessions',s.id),body).catch(err=>toast(errMsg(err)));
 cxDone({...body,id:s.id});
}
function cxDone(s,moved){
 const c=microOf(s.date);const left=c?S.sessions.filter(x=>inRange(x.date,c)&&!x.cancel&&x.id!==s.id).length:0;const fr=moved?[]:freeDays(s,true);
 $('#mTitle').textContent=moved?'Sesión pasada de día':'Sesión suspendida';
 $('#mBody').innerHTML=`<div class="form">
 ${moved?`<p class="full" style="margin:0">Quedó una copia de la sesión el <b>${dayLong(moved.date)}</b>. La suspendida queda registrada.</p>`:
  c?`<div class="full cx-offer"><b>El microciclo ${microNum(c)} queda con ${left} ${plural(left,'sesión','sesiones')}${c.plannedLoad?` (carga planificada: ${esc(c.plannedLoad)})`:''}.</b>${fr.length?` Si querés recuperarla, pasala a un día libre antes del partido:${dayChips(fr,'cxmove',s.id)}<span class="hint">Se crea una copia en ese día con el mismo horario y las mismas tareas.</span>`:' No quedan días libres antes del partido para recuperarla.'}</div>`:''}
 ${waBox(cxMsg(s,moved))}</div>`;
 if($('#modal').hidden)showModal();
}
function cxMove(b){
 const s=S.sessions.find(x=>x.id===b.dataset.id);if(!s)return;const d=b.dataset.d,now=new Date().toISOString();
 const body={...s,date:d,movedFrom:s.date,squad:s.squad||sq(),by:me.uid,at:now};['id','att','attendance','rpe','shareId','editBy','editAt','cancel','cancelNote','cancelBy','cancelAt','movedAt'].forEach(k=>delete body[k]);
 setDoc(doc(collection(db,'sessions')),body).catch(err=>toast(errMsg(err)));toast('Sesión copiada al '+dayLong(d));
 cxDone(s,body);
}
function cxUndo(id){
 const s=S.sessions.find(x=>x.id===id);if(!s)return;const body={...s,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;['cancel','cancelNote','cancelBy','cancelAt'].forEach(k=>delete body[k]);
 setDoc(doc(db,'sessions',id),body).catch(err=>toast(errMsg(err)));closeDoc();closeModal();toast('Sesión reactivada');
}
function openMove(sid){
 const s=S.sessions.find(x=>x.id===sid);if(!s)return;closeDoc();const fr=freeDays(s,false);
 $('#mTitle').textContent='Pasar a otro día';
 $('#mBody').innerHTML=`<form class="form" id="mvFrm" data-id="${sid}" novalidate>
 <div class="fld full"><span style="font-size:15px"><b>${esc(s.type||'Sesión')}</b> · hoy está el ${DOW[parse(s.date).getDay()]} ${fdy(s.date)}${s.time?' · '+esc(s.time)+' h':''}</span></div>
 ${fr.length?`<div class="fld full"><span class="lb">Días libres del microciclo</span>${dayChips(fr,'mvpick',sid)}</div>`:''}
 <div class="fld"><label for="mv_d">Nueva fecha</label><input id="mv_d" type="date" value="${fr[0]||addDays(s.date,1)}" required></div>
 <div class="fld"><label for="mv_t">Hora</label><input id="mv_t" type="time" value="${esc(s.time||'')}"></div>
 ${hasAtt(s)?`<div class="banner full">Esta sesión ya tiene asistencia cargada: se mueve con ella.</div>`:''}
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Pasar de día</button></div></form>`;
 showModal();
}
function saveMove(f){
 const s=S.sessions.find(x=>x.id===f.dataset.id);if(!s)return;const d=$('#mv_d').value,tm=$('#mv_t').value;
 if(!d){toast('Elegí la nueva fecha.');return}if(d===s.date&&tm===(s.time||'')){toast('Es el mismo día y horario.');return}
 const now=new Date().toISOString();const body={...s,date:d,time:tm,movedFrom:s.movedFrom||s.date,movedAt:now,editBy:me.uid,editAt:now};delete body.id;
 setDoc(doc(db,'sessions',s.id),body).catch(err=>toast(errMsg(err)));
 const txt=d===s.date?`Cambio de horario: el entrenamiento ${relDay(s.date)}${dayLong(s.date)} pasa a las ${tm} h.`:`Cambio de día: el entrenamiento ${relDay(s.date)}${dayLong(s.date)} pasa al ${dayLong(d)}${tm?' a las '+tm+' h':''}.`;
 $('#mTitle').textContent='Sesión pasada de día';
 $('#mBody').innerHTML=`<div class="form"><p class="full" style="margin:0">La sesión quedó el <b>${dayLong(d)}</b>${tm?' a las '+esc(tm)+' h':''}.</p>${waBox(txt)}</div>`;
}

/* ---------- gimnasio ---------- */
const weekStart=d=>{const x=parse(d||today());const k=(x.getDay()+6)%7;return addDays(d||today(),-k)};
function gymWeek(pid){const a=weekStart(),b=addDays(a,6);return new Set(gymAll().filter(g=>g.player===pid&&g.date>=a&&g.date<=b).map(g=>g.date)).size}
const gymRoutinesOf=pid=>S.routines.filter(r=>isGym(r)&&Array.isArray(r.assigned)&&r.assigned.includes(pid));
function vGym(){
 const h=`<div class="bar"><div><h2>Gimnasio</h2><p>Rutinas para enviar a los jugadores y registro de lo que hace cada uno.</p></div><div class="tools"><button class="btn" type="button" data-act="gymguide">Rutinas de la guía</button><button class="btn" type="button" data-act="add" data-col="gymlogs">+ Registro</button>${addBtn('gymroutines','Rutina de gimnasio')}</div></div>`;
 const doers=sortedPlayers().filter(p=>p.gym==='Sí'||gymRoutinesOf(p.id).length);const wk=gymAll().filter(g=>inLastDays(g.date,7));
 const behind=doers.filter(p=>isNum(p.gymDays)&&gymWeek(p.id)<+p.gymDays);
 let out=h+`<div class="stats"><div class="stat"><div class="k">Hacen gimnasio</div><div class="v">${doers.length}</div><div class="s">de ${S.players.length} jugadores</div></div><div class="stat"><div class="k">Registros 7 días</div><div class="v">${wk.length}</div><div class="s">${new Set(wk.map(g=>g.player)).size} jugador${new Set(wk.map(g=>g.player)).size===1?'':'es'}</div></div><div class="stat"><div class="k">Al día esta semana</div><div class="v">${doers.filter(p=>isNum(p.gymDays)&&gymWeek(p.id)>=+p.gymDays).length}</div><div class="s">${behind.length?`<button class="linkbtn" type="button" data-act="gymremind">Recordar a los ${behind.length} que faltan</button>`:'cumplieron los días previstos'}</div></div><div class="stat"><div class="k">Rutinas</div><div class="v">${S.routines.filter(isGym).length}</div><div class="s">de gimnasio</div></div></div>`;
 if(doers.length)out+=`<div class="panel"><h3>Seguimiento de la semana <small>${fd(weekStart())} al ${fd(addDays(weekStart(),6))}</small></h3><div class="tablewrap" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>Jugador</th><th>Rutina asignada</th><th class="r">Esta semana</th><th>Último</th></tr></thead><tbody>${doers.map(p=>{const n=gymWeek(p.id),pl_=isNum(p.gymDays)?+p.gymDays:null;const last=gymAll().filter(g=>g.player===p.id).sort(byDateDesc)[0];const rs=gymRoutinesOf(p.id);
  return `<tr class="click" data-act="player" data-id="${p.id}"><td><b>${esc(p.name)}</b>${p.gymPlace?`<div class="g-sub">${esc(p.gymPlace)}</div>`:''}</td><td style="white-space:normal">${rs.length?rs.map(r=>esc(r.name)).join('<br>'):'<span style="color:var(--muted)">Sin rutina</span>'}</td><td class="r"><span class="pill ${pl_==null?'':n>=pl_?'ok':n?'amber':'warn'}">${n}${pl_!=null?' de '+pl_:''}${pl_!=null&&n>=pl_?' ✓':''}</span></td><td>${last?`${DOW[parse(last.date).getDay()]} ${fd(last.date)}`:'<span style="color:var(--muted)">Nunca</span>'}</td></tr>`}).join('')}</tbody></table></div></div>`;
 {const n=S.routines.filter(isGym).length;out+=`<div class="panel"><div class="body" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span>${n?`<b>${n}</b> rutina${n>1?'s':''} de gimnasio`:'Todavía no hay rutinas de gimnasio'}. Se arman, se asignan y se mandan desde <b>Rutinas</b>.</span><span class="tools"><button class="btn sm" type="button" data-act="rutgym">Ver rutinas de gimnasio</button>${addBtn('gymroutines','Rutina de gimnasio')}</span></div></div>`}
 const sel=gymFilter&&pl(gymFilter);
 out+=`<div class="bar"><div><h2 style="font-size:22px">Registro</h2></div><div class="tools"><select class="flt" id="gymFilter" aria-label="Filtrar jugador"><option value="">Todos los jugadores</option>${sortedPlayers().map(p=>`<option value="${p.id}" ${gymFilter===p.id?'selected':''}>${esc(p.name)}</option>`).join('')}</select><button class="btn" type="button" data-act="gymxls">Excel</button></div></div>`;
 if(sel)out+=`<div class="panel"><h3>Progresión de cargas · ${esc(sel.name)}</h3><div class="body">${gymProgHTML(sel.id)}</div></div>`;
 const logs=gymAll().filter(g=>!gymFilter||g.player===gymFilter).sort(byDateDesc);
 out+=logs.length?`<div class="list">${logs.map(g=>{const r=S.routines.find(x=>x.id===g.routine);return `<div class="row r-std">${dateCell(g.date)}<div class="main"><div class="t">${esc(plName(g.player))}</div><div class="m">${r?`<span>${esc(r.name)}</span>`:g.rname?`<span>${esc(g.rname)}</span>`:''}${g.place?`<span>${esc(g.place)}</span>`:''}${g.self?'<span>Cargado por el jugador</span>':byline(g)}</div>${g.done?`<div class="m" style="white-space:pre-wrap">${esc(g.done)}</div>`:''}</div><div class="side"><div class="figs">${isNum(g.duration)?`<div class="fig"><div class="n">${+g.duration}</div><div class="l">min</div></div>`:''}${isNum(g.rpe)?`<div class="fig"><div class="n">${+g.rpe}</div><div class="l">RPE</div></div>`:''}</div>${g.self?(g.kind==='gym'||g.kind==='rpe'?`<div class="acts"><button class="btn ghost sm danger" type="button" data-act="del" data-col="checkins" data-id="${g.id}">Borrar</button></div>`:''):rowActs('gymlogs',g.id)}</div></div>`}).join('')}</div>`
  :`<div class="empty"><strong>Sin registros</strong><p>Los jugadores registran desde su link con "Hice esta rutina". También podés anotarlo vos: qué rutina, cuánto tiempo, el RPE y qué hizo.</p><button class="btn primary" type="button" data-act="add" data-col="gymlogs">+ Registro</button></div>`;
 return out;
}
/* progresión de cargas por ejercicio */
function gymProgHTML(pid){
 const L=gymSets(pid);if(!L.length)return `<div style="color:var(--muted)">Todavía no hay cargas registradas. Aparecen cuando el jugador completa "Hice esta rutina" con los kilos.</div>`;
 const by={};L.forEach(x=>{(by[x.k]=by[x.k]||{name:x.n,pts:[]}).pts.push(x)});
 return `<div class="prog-list">${Object.values(by).sort((a,b)=>b.pts.length-a.pts.length).map(e=>{const days={};e.pts.forEach(x=>{if(!days[x.date]||x.kg>days[x.date].kg)days[x.date]=x});const P=Object.values(days).sort((a,b)=>a.date.localeCompare(b.date)).slice(-10);const rm=rmFor(pid,e.name);
  const mn=Math.min(...P.map(x=>x.kg)),mx=Math.max(...P.map(x=>x.kg));const W=150,H=36;const xy=P.map((x,i)=>[P.length>1?i*(W-8)/(P.length-1)+4:W/2,mx>mn?H-4-(x.kg-mn)/(mx-mn)*(H-8):H/2]);
  return `<div class="prog-row"><div><b>${esc(e.name)}</b><div class="g-sub">${P.map(x=>kgTxt(x.kg)).join(' → ')} kg${rm?` · máximo ${rm.src==='test'?'(test)':'estimado'}: ${kgTxt(rm.kg)} kg`:''}</div></div><svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Progresión de ${esc(e.name)}"><polyline points="${xy.map(p=>p.join(',')).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2"/>${xy.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="2.5" fill="var(--accent)"/>`).join('')}</svg></div>`}).join('')}</div>`;
}
/* rutinas de la guía */
function openGymGuide(){
 $('#mTitle').textContent='Rutinas de la guía';
 $('#mBody').innerHTML=`<p style="margin:0 0 10px;font-size:14px;color:var(--muted)">Copiá la que te sirva a tus rutinas y después la editás, la asignás y la mandás.</p><div class="gg-sec"><div class="eyebrow">Campo · prevención y readaptación</div><div class="list">${PREV.map((r,i)=>{const has=S.routines.some(q=>q.name===r.name);return `<div class="row r-std"><div class="main"><div class="t">${esc(r.name)}</div><div class="m"><span>${r.duration} min</span><span>${r.exercises.length} ejercicios</span>${r.phases?`<span>${r.phases.length} fases</span>`:''}<span>${r.freq} por semana</span></div></div><div class="acts">${has?'<span class="pill ok">Ya está</span>':`<button class="btn sm primary" type="button" data-act="gprev" data-i="${i}">Copiar</button>`}</div></div>`}).join('')}</div></div><div class="eyebrow" style="margin:4px 0 6px">Gimnasio</div>${GYM.map((G,pi)=>`<div class="gg-sec"><div class="eyebrow">${esc(G.title||PERIOD_NAME[G.period])}</div><div class="list">${G.routines.map((r,ri)=>{const has=S.routines.some(q=>q.name===r.name);return `<div class="row r-std"><div class="main"><div class="t">${esc(r.name.replace('Guía · ',''))}</div><div class="m"><span>${r.duration} min</span><span>${r.exercises.length} ejercicios</span></div></div><div class="acts">${has?'<span class="pill ok">Ya está</span>':`<button class="btn sm primary" type="button" data-act="ggym" data-p="${pi}" data-i="${ri}">Copiar</button>`}</div></div>`}).join('')}</div></div>`).join('')}<div class="formacts"><button type="button" class="btn" data-act="close">Listo</button></div>`;showModal();
}
/* recordatorio de gimnasio */
function openGymRemind(){
 const L=sortedPlayers().filter(p=>(p.gym==='Sí'||gymRoutinesOf(p.id).length)&&isNum(p.gymDays)&&gymWeek(p.id)<+p.gymDays);
 const grp=`Recordatorio de gimnasio: registren la rutina desde su link ("Hice esta rutina") cada vez que la hagan.\nVan atrasados esta semana: ${L.map(p=>`${p.name} (${gymWeek(p.id)} de ${p.gymDays})`).join(', ')}.`;
 const one=p=>{const rs=gymRoutinesOf(p.id);return `Hola ${String(p.name||'').trim().split(/\s+/)[0]}! Esta semana llevás ${gymWeek(p.id)} de ${p.gymDays} días de gimnasio.${rs.length?' Te toca: '+rs.map(r=>r.name).join(', ')+'.':''} Cuando la hagas, registrala desde tu link.${p.linkId?'\n'+playerUrl(p.linkId):''}`};
 $('#mTitle').textContent='Recordatorio de gimnasio';
 $('#mBody').innerHTML=`<div class="form">${waBox(grp).replace('<div class="formacts"><button type="button" class="btn" data-act="close">Listo</button>','<div class="formacts">')}<div class="fld full"><span class="lb">De a uno</span><div class="list">${L.map(p=>`<div class="row r-std"><div class="main"><div class="t">${esc(p.name)}</div><div class="m"><span>${gymWeek(p.id)} de ${p.gymDays} esta semana</span>${p.phone?'':'<span>Sin celular cargado</span>'}</div></div><div class="acts"><a class="btn sm ${waPhone(p.phone)?'primary':''}" href="https://wa.me/${waPhone(p.phone)}?text=${encodeURIComponent(one(p))}" target="_blank" rel="noopener">WhatsApp</a></div></div>`).join('')}</div></div><div class="formacts"><button type="button" class="btn" data-act="close">Listo</button></div></div>`;showModal();
}
function gymXls(){
 const L=gymAll().filter(g=>!gymFilter||g.player===gymFilter).sort((a,b)=>a.date.localeCompare(b.date));const q=v=>{const x=String(v??'');return /[;"\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x};
 const head=['Fecha','Jugador','Rutina','Dónde','Duración (min)','RPE','Carga','Qué hizo','Cargado por'];
 const rows=L.map(g=>{const r=S.routines.find(x=>x.id===g.routine);return [fdy(g.date),plName(g.player),r?r.name:g.rname||'',g.place||'',g.duration??'',g.rpe??'',isNum(g.rpe)&&isNum(g.duration)?Math.round(g.rpe*g.duration):'',g.done||'',g.self?'Jugador':pname(g.by)]});
 const csv='﻿'+[head,...rows].map(r=>r.map(q).join(';')).join('\r\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`gimnasio-${today()}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}
}
function publicRoutine(r){
 return {type:'routine',kind:isGym(r)?'Gimnasio':'campo',club:club.short||club.name||'',logo:okMedia(club.logo)?club.logo:'',name:r.name||'',category:r.category||'',duration:r.duration??'',freq:r.freq??'',phases:rPhases(r).map(p=>({name:p.name||'',criteria:p.criteria||''})),target:r.target||'',indications:r.indications||'',start:r.start||'',weeks:(r.weeks||[]).filter(w=>w&&(w.sets||w.reps||w.pct)).map(w=>({sets:w.sets||'',reps:w.reps||'',pct:w.pct||'',notes:w.notes||''})),exercises:rEx(r).map(x=>({name:x.name||'',sets:x.sets||'',reps:x.reps||'',load:x.load||'',prog:x.prog||'',rest:x.rest||'',notes:x.notes||'',block:x.block||'',video:safeUrl(x.video),img:okMedia(x.img)?x.img:''})),updatedAt:new Date().toISOString()};
}
function shareRoutine(id){
 const r=S.routines.find(x=>x.id===id);if(!r)return;
 let sid=r.shareId;
 if(!sid){sid=randId(20);const body={...r,shareId:sid};delete body.id;setDoc(doc(db,'routines',id),body).catch(()=>{})}
 setDoc(doc(db,'public',sid),publicRoutine(r)).catch(err=>toast(err&&err.code==='permission-denied'?'Falta actualizar las reglas de Firebase para enviar rutinas.':errMsg(err)));
 const url=location.origin+location.pathname+'#r-'+sid;
 const text=`${club.name?club.name+' · ':''}${isGym(r)?'Rutina de gimnasio':'Rutina'}: ${r.name}`;
 editing=null;$('#mTitle').textContent='Enviar rutina';
 $('#mBody').innerHTML=`<p style="margin:0">Al jugador le llega un link para ver <b>${esc(r.name)}</b> en el teléfono, sin cuenta. No ve ningún otro dato del equipo. Si después editás la rutina, el link muestra la versión nueva.</p>
 <div class="fld"><label for="shareUrl">Link de la rutina</label><input id="shareUrl" value="${esc(url)}" readonly></div>
 <div class="formacts" style="justify-content:flex-start"><a class="btn primary" href="https://wa.me/?text=${encodeURIComponent(text+'\n'+url)}" target="_blank" rel="noopener">Enviar por WhatsApp</a>${navigator.share?`<button class="btn" type="button" data-act="nshare" data-url="${esc(url)}" data-text="${esc(text)}">Más opciones</button>`:''}<button class="btn" type="button" data-act="copylink">Copiar link</button><a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener">Ver como jugador</a></div>`;
 showModal();
}

/* ---------- hojas (sesión y rutina) ---------- */
function openDoc(html,bar){$('#docBar').innerHTML=bar;$('#docPage').innerHTML=html;hydrateMedia($('#docPage'));hydrateLogos($('#docPage'));$('#doc').hidden=false;$('#doc').scrollTop=0;document.body.style.overflow='hidden'}
function closeDoc(){if($('#doc').hidden)return;$('#doc').hidden=true;if($('#modal').hidden)document.body.style.overflow=''}
const sheetHead=(title,no)=>`<div class="sh-head"><img src="logo.png" ${okMedia(club.logo)?`data-logo="${club.logo}"`:''} alt="Escudo del club"><div style="min-width:0"><div class="sh-club">${esc(club.short||club.name||'Cuerpo técnico')}</div><div class="eyebrow">${title}</div></div>${no!=null?`<div class="sh-no"><div class="k">Sesión N°</div><div class="v">${no}</div></div>`:''}</div>`;
function bigTasks(s){const T=sessTasks(s);const r=s.routine&&S.routines.find(x=>x.id===s.routine);if(!r)return T;const ex=rEx(r);
 const t={part:['Activación','Movilidad','Prevención'].includes(r.category)?'Entrada en calor':'Parte principal',name:'Rutina: '+r.name,time:isNum(r.duration)?+r.duration:'',space:'',org:r.target||'',desc:ex.map(x=>x.name+([x.sets&&x.reps?x.sets+'×'+x.reps:(x.sets||x.reps||'')].filter(Boolean).length?' '+(x.sets&&x.reps?x.sets+'×'+x.reps:(x.sets||x.reps)):'')).join('\n'),mat:''};
 if(t.part==='Entrada en calor'){const i=T.findIndex(x=>x.part!=='Entrada en calor');const at=i<0?T.length:i;return [...T.slice(0,at),t,...T.slice(at)]}return [...T,t]}
const sGroup=s=>Array.isArray(s&&s.group)&&s.group.length?s.group:null;
function rpeRange(code){const i=INFO[code];if(!i||!i.rpe)return null;const n=String(i.rpe).match(/\d+(?:[.,]\d+)?/g);if(!n)return null;const v=n.map(x=>+x.replace(',','.'));return {lo:Math.min(...v),hi:Math.max(...v),txt:i.rpe}}
function sessOut(s){
 const scope=sGroup(s)?S.players.filter(p=>sGroup(s).includes(p.id)):S.players;
 return sortedPlayers().filter(p=>scope.includes(p)&&availability(p.id)[0]!=='Disponible').map(p=>{const inj=activeInj().filter(i=>i.player===p.id).sort(byDateDesc)[0];return {p,a:availability(p.id),inj}});
}
function sessSummary(s){
 const m=attMap(s);if(!m||!Object.keys(m).length)return '';const v=Object.entries(m).filter(([id])=>pl(id));
 const pres=v.filter(([,x])=>isPres(x)),late=v.filter(([,x])=>x==='T'),abs=v.filter(([,x])=>isAbs(x)),inj=v.filter(([,x])=>x==='L');const base=v.length-inj.length;
 const code=mdCode(s.date),rr=rpeRange(code);let cmp='';
 if(isNum(s.rpe)&&rr)cmp=+s.rpe>rr.hi?`<span class="pill amber">Más alto que lo previsto para ${code} (RPE ${esc(rr.txt)})</span>`:+s.rpe<rr.lo?`<span class="pill">Más bajo que lo previsto para ${code} (RPE ${esc(rr.txt)})</span>`:`<span class="pill ok">Dentro de lo previsto para ${code} (RPE ${esc(rr.txt)})</span>`;
 return `<div class="sh-sec sh-sum"><h3>Cómo salió</h3><div class="sh-meta">${[['Presentes',`${pres.length} de ${base}`],['Llegaron tarde',late.length?String(late.length):''],['Lesionados',inj.length?String(inj.length):''],['RPE del grupo',isNum(s.rpe)?String(+s.rpe):'Sin cargar'],['Duración',sessDuration(s)?sessDuration(s)+' min':''],['Carga',load(s)!=null?load(s).toLocaleString('es-AR'):'']].filter(x=>x[1]).map(x=>`<div><div class="k">${x[0]}</div><div class="v">${esc(x[1])}</div></div>`).join('')}</div>${cmp?`<div style="margin-top:8px">${cmp}</div>`:''}${abs.length?`<p style="margin:8px 0 0;font-size:14px"><b>Ausentes:</b> ${abs.map(([id,x])=>`${esc(plName(id))} (${esc((ATT_LABEL[x]||'').replace('Justificada · ','').toLowerCase())})`).join(', ')}</p>`:''}</div>`;
}
function sessionSheet(s){
 const NUM=sessNums();const mc=microOf(s.date), ms=mesoOf(s.date);const tasks=sessTasks(s);const dur=sessDuration(s);
 const resp=memberName(s.by);const code=mdCode(s.date);const grp=sGroup(s);
 const meta=[['Fecha',longDate(s.date)],['Pasada del',s.movedFrom?longDate(s.movedFrom):''],['Hora',s.time?s.time+' h':''],['Día',code],['Tipo',s.type],['Duración',dur?dur+' min':''],['Espacio',s.space],['Para',grp?`Grupo de ${grp.length}: ${grp.map(plName).join(', ')}`:''],['Metros',isNum(s.meters)||isNum(s.metMeters)?[isNum(s.meters)?(+s.meters).toLocaleString('es-AR')+' totales':'',isNum(s.metMeters)?(+s.metMeters).toLocaleString('es-AR')+' metabólicos':''].filter(Boolean).join(' · '):''],['Especificidad',(x=>x?`${nf1(x.v)} de 10${x.est?' (en parte estimada)':''}`:'')(sessSpec(s))],['Confirmaciones',!s.cancel&&s.date>=today()?(c=>c.y||c.n?`${c.y} vienen · ${c.n} no vienen · ${c.q} sin responder`:'')(confCounts(s)):''],['Microciclo',mc?`MC ${microNum(mc)}${mc.type?' · '+mc.type:''}`:''],['Mesociclo',ms?ms.name:''],['Responsable',resp]].filter(x=>x[1]);
 let lastPart=null;const total=tasks.reduce((a,t)=>a+(isNum(t.time)?+t.time:0),0);
 const out=!s.cancel&&!hasAtt(s)&&s.date>=today()?sessOut(s):[];const injOut=out.filter(o=>o.inj);
 return sheetHead('Hoja de sesión',s.cancel?null:NUM[s.id])
 +(s.cancel?`<div class="sh-cx"><b>Sesión suspendida</b> · ${esc(cxLong(s.cancel))}${s.cancelNote?' · '+esc(s.cancelNote):''}<span>No cuenta para la asistencia ni para la carga.</span></div>`:'')
 +`<div class="sh-meta">${meta.map(m=>`<div><div class="k">${m[0]}</div><div class="v">${esc(m[1])}</div></div>`).join('')}</div>`
 +sessSummary(s)
 +(()=>{const c=mdCode(s.date);if(c!=='MD+1'&&c!=='MD+2')return '';const m=S.matches.find(x=>x.date===addDays(s.date,c==='MD+1'?-1:-2));if(!m||!m.sheet)return '';const sh=m.sheet;const L=Object.keys(sh).map(pl).filter(p=>p&&(+sh[p.id].min||0)<45).concat((Array.isArray(m.squad)?m.squad:[]).map(pl).filter(p=>p&&!sh[p.id]));return L.length?`<div class="sh-sec sh-out"><h3>Compensatorio <small>jugaron menos de 45' vs ${esc(m.rival)}</small></h3><div class="sh-outl">${L.map(p=>`<div><b>${esc(p.name)}</b> <span class="g-sub">${sh[p.id]?(+sh[p.id].min||0)+"'":'no jugó'}</span></div>`).join('')}</div></div>`:''})()
 +(out.length?`<div class="sh-sec sh-out"><h3>No están disponibles <small>${out.length}</small></h3><div class="sh-outl">${out.map(o=>`<div><b>${esc(o.p.name)}</b> <span class="pill ${o.a[1]}">${esc(o.a[0])}</span>${o.inj?` <span class="g-sub">${esc([o.inj.zone,o.inj.side].filter(Boolean).join(' '))}${o.inj.eta?' · vuelve '+fd(o.inj.eta):''}</span>`:o.p.statusUntil?` <span class="g-sub">hasta ${fd(o.p.statusUntil)}</span>`:''}</div>`).join('')}</div>${injOut.length&&s.type!=='Readaptación'?`<div class="noprint" style="margin-top:8px"><button class="btn sm" type="button" data-act="sreadapt" data-id="${s.id}">Armar sesión de readaptación para ${injOut.length===1?'el lesionado':'los '+injOut.length+' lesionados'}</button></div>`:''}</div>`:'')
 +(()=>{const r=s.routine&&S.routines.find(x=>x.id===s.routine);if(!r)return '';const ex=rEx(r);return `<div class="sh-sec"><h3>Rutina: ${esc(r.name)}${isNum(r.duration)?` <small style="text-transform:none;letter-spacing:0;font-weight:400">· ${+r.duration} min</small>`:''}</h3><ol class="sh-rut">${ex.map(x=>`<li><b>${esc(x.name)}</b>${[x.sets&&x.reps?x.sets+' × '+x.reps:(x.sets||x.reps||''),x.load].filter(Boolean).length?' · '+esc([x.sets&&x.reps?x.sets+' × '+x.reps:(x.sets||x.reps||''),x.load].filter(Boolean).join(' · ')):''}${x.notes?`<span class="g-sub"> — ${esc(x.notes)}</span>`:''}</li>`).join('')}</ol></div>`})()
 +(s.focus?`<div class="sh-sec"><h3>Objetivo general</h3><div style="font-size:16px;font-weight:600">${esc(s.focus)}</div></div>`:'')
 +`<div class="sh-cols"><div class="sh-sec"><h3>Objetivos específicos</h3>${lines(s.objectives).length?`<ul>${lines(s.objectives).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<div style="color:var(--muted)">—</div>'}</div><div class="sh-sec"><h3>Materiales</h3>${lines(s.materials).length?`<ul>${lines(s.materials).map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<div style="color:var(--muted)">—</div>'}</div></div>`
 +`<div class="sh-sec"><h3>Tareas</h3>${tasks.length?`<div class="tablewrap sh-table"><table><thead><tr><th>#</th><th>Tarea y consignas</th><th>Organización</th><th>Espacio</th><th class="r" title="Parecido al partido, de 1 a 10">Esp.</th><th class="r">Min</th></tr></thead><tbody>${tasks.map((t,i)=>{const ph=t.part&&t.part!==lastPart?`<tr class="sh-part"><td colspan="6">${esc(t.part)}</td></tr>`:'';lastPart=t.part;
  return ph+`<tr><td class="num">${i+1}</td><td><div class="t-name">${esc(t.name)}</div>${t.desc?`<div class="t-desc">${esc(t.desc)}</div>`:''}${t.mat?`<div class="t-mat">Materiales: ${esc(t.mat)}</div>`:''}${mediaHTML(t)}</td><td>${esc(t.org||'')}</td><td>${esc(t.space||'')}${m2Tag(t)}</td><td class="r">${specTag(t)}</td><td class="r num">${isNum(t.time)?+t.time:''}</td></tr>`}).join('')}<tr class="sh-total"><td colspan="5">Tiempo total de tareas</td><td class="r num">${total||''}</td></tr></tbody></table></div><p class="g-note" style="margin:6px 0 0">Esp.: cuánto se parece la tarea al partido, de 1 (sin pelota) a 10 (el partido). Con ≈ está estimado por el nombre; se puede poner a mano al editar la tarea.</p>`:'<div style="color:var(--muted)">Todavía no se cargaron tareas. Tocá Editar para agregarlas.</div>'}</div>`
 +(s.notes?`<div class="sh-sec"><h3>Observaciones</h3><div style="white-space:pre-wrap">${esc(s.notes)}</div></div>`:'');
}
function openSessionDoc(sid){
 const s=S.sessions.find(x=>x.id===sid);if(!s)return;
 const more=`<details class="more"><summary class="btn">Más ▾</summary><div class="more-m">${s.cancel?'':`<button class="btn ghost" type="button" data-act="smove" data-id="${sid}">Pasar a otro día</button><button class="btn ghost" type="button" data-act="scx" data-id="${sid}">Suspender</button>`}<button class="btn ghost" type="button" data-act="dup" data-id="${sid}">Duplicar</button><button class="btn ghost" type="button" data-act="smodel" data-id="${sid}">Guardar como modelo</button><button class="btn ghost" type="button" data-act="print">Descargar PDF</button><button class="btn ghost danger" type="button" data-act="del" data-col="sessions" data-id="${sid}">Borrar</button></div></details>`;
 openDoc(sessionSheet(s),`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools">${s.cancel?`<button class="btn primary" type="button" data-act="cxundo" data-id="${sid}">Reactivar</button>`:`<button class="btn primary" type="button" data-act="big" data-id="${sid}">Pantalla grande</button><button class="btn" type="button" data-act="att" data-id="${sid}">Asistencia</button><button class="btn" type="button" data-act="smsg" data-id="${sid}">Mensajes</button>`}<button class="btn" type="button" data-act="edit" data-col="sessions" data-id="${sid}">Editar</button>${more}</div></div>`);
}
/* mensajes de la sesión: cuerpo técnico y utilero */
const hm=(t,d)=>{const m=String(t||'').match(/^(\d{1,2}):(\d{2})/);if(!m)return '';let v=+m[1]*60+ +m[2]-d;if(v<0)v+=1440;return String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0')};
function staffMsg(s){
 const NUM=sessNums();const code=mdCode(s.date);const tasks=sessTasks(s);const out=s.date>=today()?sessOut(s):[];
 return [`${NUM[s.id]?'Sesión N° '+NUM[s.id]+' · ':''}${dayLong(s.date)}${s.time?' · '+s.time+' h':''}${code?' · '+code:''}`,
  [s.type,s.space].filter(Boolean).join(' · '),s.focus?'Objetivo: '+s.focus:'',sGroup(s)?`Grupo: ${sGroup(s).map(plName).join(', ')}`:'',
  tasks.length?'\nTareas:\n'+tasks.map((t,i)=>`${i+1}. ${t.name}${isNum(t.time)?' · '+t.time+"'":''}${t.space?' · '+t.space:''}`).join('\n'):'',
  sessDuration(s)?`Total: ${sessDuration(s)} min`:'',out.length?'\nNo están: '+out.map(o=>`${o.p.name} (${o.a[0].toLowerCase()})`).join(', '):''].filter(Boolean).join('\n');
}
function utilMsg(s){
 const tasks=sessTasks(s);const spaces=[...new Set([s.space,...tasks.map(t=>t.space)].map(x=>String(x||'').trim()).filter(Boolean))];
 const mats=[...lines(s.materials),...tasks.filter(t=>t.mat).map(t=>`${t.name}: ${t.mat}`)];const ready=hm(s.time,30);
 return [`Hola! Entrenamiento ${relDay(s.date)}${dayLong(s.date)}${s.time?' a las '+s.time+' h':''}.`,spaces.length?'\nEspacios:\n'+spaces.map(x=>'- '+x).join('\n'):'',mats.length?'\nMateriales:\n'+mats.map(x=>'- '+x).join('\n'):'\nMateriales: los de siempre.',`\n${ready?'¿Lo podés tener listo para las '+ready+' h?':'¿Lo podés tener listo media hora antes?'} Gracias!`].filter(Boolean).join('\n');
}
const waHref=(txt,ph)=>`https://wa.me/${ph||''}?text=${encodeURIComponent(txt)}`;
const staffList=()=>(Array.isArray(club.staff)?club.staff:[]).filter(x=>x&&x.name);
const staffLinks=()=>staffList().filter(x=>waPhone(x.phone)&&!/utiler/i.test(x.role||'')).map(x=>`<a class="btn ghost sm" data-act="waone" data-ph="${waPhone(x.phone)}" href="#" target="_blank" rel="noopener">${esc(x.name.split(/\s+/)[0])}</a>`).join('');
const utilFromStaff=()=>{const u=staffList().find(x=>/utiler/i.test(x.role||'')&&waPhone(x.phone));return u?waPhone(u.phone):''};
function msgBoxes(s){const ph=((club.utilPhone||'').replace(/\D/g,''))||utilFromStaff();
 return `<div class="msg-box"><div class="msg-h"><b>Para el utilero</b><span class="g-sub">Espacios y materiales, para que prepare todo antes.</span></div><textarea id="wa_util" rows="8">${esc(utilMsg(s))}</textarea><div class="fld"><label for="util_ph">Celular del utilero (opcional)</label><input id="util_ph" type="tel" inputmode="tel" value="${esc(club.utilPhone||'')}" placeholder="Ej: 5491123456789"><span class="hint">Con código de país y sin el 0 ni el 15. Si lo cargás, el mensaje le llega directo.</span></div><a class="btn primary" id="waUtil" href="${waHref(utilMsg(s),ph)}" target="_blank" rel="noopener">Enviar al utilero</a></div>
 <div class="msg-box"><div class="msg-h"><b>Para el cuerpo técnico</b><span class="g-sub">Horario, objetivo y tareas.</span></div><textarea id="wa_staff" rows="8">${esc(staffMsg(s))}</textarea><div class="tools" style="gap:6px"><a class="btn" id="waStaff" href="${waHref(staffMsg(s))}" target="_blank" rel="noopener">Enviar por WhatsApp</a>${staffLinks()}</div></div>`}
function openMsgs(sid){const s=S.sessions.find(x=>x.id===sid);if(!s)return;closeDoc();
 $('#mTitle').textContent='Mensajes de la sesión';$('#mBody').innerHTML=`<div class="form">${msgBoxes(s)}<div class="formacts"><button type="button" class="btn" data-act="close">Listo</button></div></div>`;showModal()}
function sessSaved(s){
 $('#mTitle').textContent='Sesión guardada';
 $('#mBody').innerHTML=`<div class="form"><p class="full" style="margin:0">${esc(s.type||'Sesión')} · ${dayLong(s.date)}${s.time?' · '+esc(s.time)+' h':''}. ¿Avisás al utilero y al cuerpo técnico?</p>${msgBoxes(s)}<div class="formacts"><button type="button" class="btn" data-act="close">Ahora no</button></div></div>`;showModal();
}
function saveUtilPhone(v){const d=String(v||'').replace(/[^\d]/g,'');if(d===(club.utilPhone||''))return;club={...club,utilPhone:d};setDoc(doc(db,'config','club'),{...club}).catch(()=>{})}
/* sesión de readaptación */
function readaptSession(sid){
 const s=S.sessions.find(x=>x.id===sid);if(!s)return;const inj=sessOut(s).filter(o=>o.inj);if(!inj.length)return;closeDoc();
 const tasks=[{part:'Entrada en calor',name:'Movilidad y activación',time:10,space:'Gimnasio o costado de la cancha',org:'Individual',desc:'Movilidad de las zonas no lesionadas y activación general sin dolor.',mat:'Colchonetas, bandas'},
  ...inj.map(o=>({part:'Parte principal',name:'Trabajo individual: '+o.p.name,time:'',space:'',org:'Individual',desc:`${[o.inj.zone,o.inj.side].filter(Boolean).join(' ')}${o.inj.kind?' · '+o.inj.kind:''} · ${o.a[0].toLowerCase()}${o.inj.eta?' · vuelve '+fd(o.inj.eta):''}\nEjercicios según la etapa de la lesión y lo que indique el kinesiólogo.`,mat:''})),
  {part:'Parte principal',name:'Fuerza del resto del cuerpo',time:15,space:'Gimnasio',org:'Individual o en parejas',desc:'Mantener la fuerza de lo que no está lesionado: tren superior, core y la otra pierna.',mat:'Mancuernas, bandas'},
  {part:'Parte principal',name:'Carrera progresiva (si está autorizado)',time:10,space:'Perímetro de la cancha',org:'Individual',desc:'Trote, después progresiones y cambios de ritmo, según la etapa. Se corta si aparece dolor.',mat:'Conos'},
  {part:'Vuelta a la calma',name:'Elongación y registro del dolor',time:5,space:'',org:'Individual',desc:'Anotar el dolor de 0 a 10 al terminar y al día siguiente.',mat:''}];
 openForm('sessions',null,{tpl:{type:'Readaptación',focus:'Readaptación de lesionados',group:inj.map(o=>o.p.id),space:'Gimnasio y costado de la cancha',materials:'Colchonetas\nBandas elásticas\nMancuernas\nConos',time:s.time||'',tasks},date:s.date});
}
/* modelos de sesión propios */
const sModels=()=>Array.isArray(club.smodels)?club.smodels:[];
const MODEL_KEYS=['type','duration','space','focus','objectives','materials','tasks','routine'];
function openSaveModel(sid){const s=S.sessions.find(x=>x.id===sid);if(!s)return;closeDoc();const code=mdCode(s.date);
 $('#mTitle').textContent='Guardar como modelo';
 $('#mBody').innerHTML=`<form class="form" id="smFrm" data-id="${sid}" novalidate><div class="fld full"><label for="sm_name">Nombre del modelo</label><input id="sm_name" maxlength="60" value="${esc([code,s.type,s.focus].filter(Boolean).join(' · ').slice(0,60))}"><span class="hint">Se guardan el tipo, el espacio, los objetivos, los materiales y las tareas. Lo ve todo el cuerpo técnico.</span></div><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar modelo</button></div></form>`;showModal()}
function saveModel(f){const s=S.sessions.find(x=>x.id===f.dataset.id);const name=$('#sm_name').value.trim();if(!s)return;if(!name){toast('Poné un nombre.');return}
 const m={id:randId(8),name,by:me.uid,at:new Date().toISOString()};MODEL_KEYS.forEach(k=>{if(s[k]!=null&&s[k]!=='')m[k]=s[k]});
 club={...club,smodels:[...sModels().filter(x=>x.name!==name),m]};setDoc(doc(db,'config','club'),{...club}).catch(err=>toast(errMsg(err)));closeModal();toast('Modelo guardado');render()}
function openModels(){const L=sModels();
 $('#mTitle').textContent='Mis modelos de sesión';
 $('#mBody').innerHTML=L.length?`<div class="list">${[...L].sort((a,b)=>a.name.localeCompare(b.name)).map(m=>`<div class="row r-std"><div class="main"><div class="t">${esc(m.name)}</div><div class="m"><span>${esc(m.type||'')}</span><span>${(m.tasks||[]).filter(t=>t&&t.name).length} tareas</span><span>Guardado por ${esc(pname(m.by))}</span></div></div><div class="acts"><button class="btn primary sm" type="button" data-act="smuse" data-id="${m.id}">Crear sesión</button><button class="btn ghost sm danger" type="button" data-act="smdel" data-id="${m.id}">Borrar</button></div></div>`).join('')}</div>`:`<p style="margin:0">Todavía no hay modelos. Abrí una sesión que te guste, tocá <b>Más ▾</b> y <b>Guardar como modelo</b>.</p>`;showModal()}
function useModel(id,date){const m=sModels().find(x=>x.id===id);if(!m)return;const tpl={};MODEL_KEYS.forEach(k=>{if(m[k]!=null)tpl[k]=k==='tasks'?m[k].map(t=>({...t})):m[k]});closeModal();openForm('sessions',null,{tpl,date:date||today()})}
function delModel(b){if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Confirmar?';setTimeout(()=>{b.classList.remove('armed');b.textContent='Borrar'},4000);return}
 club={...club,smodels:sModels().filter(x=>x.id!==b.dataset.id)};setDoc(doc(db,'config','club'),{...club}).catch(err=>toast(errMsg(err)));toast('Modelo borrado');openModels()}
/* traer tareas de otras sesiones o de la guía */
let TPICK=[];
function tpickAll(){const seen=new Map();
 sessOrder().reverse().forEach(s=>sessTasks(s).forEach(t=>{const k=t.name.trim().toLowerCase();if(!seen.has(k))seen.set(k,{t,src:`${DOW[parse(s.date).getDay()]} ${fd(s.date)}`})}));
 Object.keys(OPT).forEach(k=>OPT[k].forEach((p,i)=>{const t=gTask('opt',k,i);const kk=t.name.toLowerCase();if(!seen.has(kk))seen.set(kk,{t,src:'Guía · '+k})}));
 SSG.forEach((r,i)=>{const t=gTask('ssg',i);const kk=t.name.toLowerCase();if(!seen.has(kk))seen.set(kk,{t,src:'Guía · juegos reducidos'})});
 SPRINTS.forEach((r,i)=>{const t=gTask('spr',i);const kk=t.name.toLowerCase();if(!seen.has(kk))seen.set(kk,{t,src:'Guía · velocidad'})});
 return [...seen.values()];
}
function tpickRender(){const q=($('#tpickQ')||{}).value||'';const qq=q.trim().toLowerCase();
 TPICK=tpickAll().filter(x=>!qq||(x.t.name+' '+(x.t.desc||'')+' '+(x.t.org||'')).toLowerCase().includes(qq)).slice(0,30);
 const el=$('#tpickList');if(el)el.innerHTML=TPICK.length?TPICK.map((x,i)=>`<button type="button" class="tp-it" data-act="tpick" data-i="${i}"><b>${esc(x.t.name)}</b><span class="g-sub">${esc([x.t.part,isNum(x.t.time)?x.t.time+' min':'',x.t.space,x.src].filter(Boolean).join(' · '))}</span></button>`).join(''):`<p class="g-note" style="margin:6px 0">No hay tareas que coincidan.</p>`}
function tpickAdd(i){const x=TPICK[+i];if(!x)return;const box=document.querySelector('[data-rows="tasks"]');if(!box)return;
 const t={...x.t};delete t.id;
 const empty=[...box.querySelectorAll('[data-row]')].find(c=>!c.querySelector('[data-c="name"]').value.trim()&&c.querySelector('[data-c="part"]').value===t.part);
 if(empty){empty.insertAdjacentHTML('afterend',rowCard('tasks',t,0));empty.remove()}else{const cards=[...box.querySelectorAll('[data-row]')];const pi=p=>{const k=PARTS.indexOf(p);return k<0?1:k};let after=null;cards.forEach(c=>{if(pi(c.querySelector('[data-c="part"]').value)<=pi(t.part))after=c});if(after)after.insertAdjacentHTML('afterend',rowCard('tasks',t,0));else box.insertAdjacentHTML('afterbegin',rowCard('tasks',t,0))}
 renumRows(box);hydrateMedia(box);toast('Tarea agregada: '+t.name)}
/* duplicar eligiendo el día */
function dupDays(){const t=today(),out=[];for(let i=0;i<21&&out.length<8;i++){const d=addDays(t,i);if(S.matches.some(m=>m.date===d))continue;if(S.sessions.some(s=>s.date===d&&!s.cancel))continue;if(!gset().trainDays.includes(parse(d).getDay()))continue;out.push(d)}return out}
function openDup(sid){const s=S.sessions.find(x=>x.id===sid);if(!s)return;closeDoc();const fr=dupDays();
 $('#mTitle').textContent='Duplicar sesión';
 $('#mBody').innerHTML=`<form class="form" id="dupFrm" data-id="${sid}" novalidate><div class="fld full"><span style="font-size:15px"><b>${esc(s.type||'Sesión')}</b>${s.focus?' · '+esc(s.focus):''}</span></div>${fr.length?`<div class="fld full"><span class="lb">Próximos días libres</span>${dayChips(fr,'duppick',sid)}</div>`:''}<div class="fld"><label for="dup_d">Fecha de la copia</label><input id="dup_d" type="date" value="${fr[0]||today()}"></div><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Seguir</button></div></form>`;showModal()}
const pctOf=t=>{const m=String(t||'').match(/(\d+(?:[.,]\d+)?)\s*%/);return m?+m[1].replace(',','.'):null};
const r25=x=>Math.round(x/2.5)*2.5;
const kgTxt=x=>String(x).replace('.',',');
function routineWeek(r,d){const W=(r.weeks||[]).filter(w=>w&&(w.sets||w.reps||w.pct));if(!W.length||!r.start)return null;const n=Math.floor(daysBetween(r.start,d||today())/7);if(n<0)return {i:0,W,before:true};return {i:Math.min(n,W.length-1),W,after:n>=W.length}}
function rxOf(r,x,wk){const w=wk&&x.prog==='Sí'?wk.W[wk.i]:null;return {sets:w&&w.sets||x.sets,reps:w&&w.reps||x.reps,pct:w&&w.pct?+String(w.pct).replace(',','.'):pctOf(x.load),load:w&&w.pct?w.pct+' %':x.load}}
function routineSheet(r,ctx={}){
 const ex=rEx(r);const wk=routineWeek(r);const rm=ctx.rm||{};const PH=rPhases(r);const crit=b=>{const p=PH.find(x=>noAcc(x.name).trim()===noAcc(b).trim());return p&&p.criteria?p.criteria:''};
 const meta=[['Objetivo',r.category],['Frecuencia',isNum(r.freq)&&r.freq!==''?r.freq+' por semana':''],[r.category==='Plan de vacaciones'?'Esta semana':'Fase actual',ctx.phase||''],['Duración',isNum(r.duration)&&r.duration!==''?r.duration+' min':''],['Para',r.target],['Semana',wk?(wk.before?`Empieza el ${fdy(r.start)}`:`${wk.i+1} de ${wk.W.length}${wk.after?' (terminó la progresión)':''}`):'']].filter(x=>x[1]);
 const rx=(x,i)=>{const p=rxOf(r,x,wk&&!wk.before?wk:null);const kg=p.pct&&rm[i]?r25(rm[i]*p.pct/100):null;return {...p,kg}};
 const loadTxt=p=>[p.load,p.kg?'→ '+kgTxt(p.kg)+' kg':''].filter(Boolean).join(' ');
 return `<div class="sh-head"><img src="logo.png" ${okMedia(r.logo||club.logo)?`data-logo="${r.logo||club.logo}"`:''} alt="Escudo del club"><div style="min-width:0"><div class="sh-club">${esc(r.club||club.short||club.name||'Cuerpo técnico')}</div><div class="eyebrow">${r.kind==='Gimnasio'||isGym(r)?'Rutina de gimnasio':'Rutina'+(r.category?' · '+esc(r.category):'')}</div></div></div>
 <h1 class="sh-title">${esc(r.name)}</h1>
 ${meta.length?`<div class="sh-meta">${meta.map(m=>`<div><div class="k">${m[0]}</div><div class="v">${esc(m[1])}</div></div>`).join('')}</div>`:''}
 ${r.indications?`<div class="sh-sec"><h3>Indicaciones</h3><div style="white-space:pre-wrap">${esc(r.indications)}</div></div>`:''}
 <div class="sh-sec"><h3>Ejercicios${wk&&!wk.before?` <small style="text-transform:none;letter-spacing:0;font-weight:400">· semana ${wk.i+1}</small>`:''}</h3>${ex.length?`<div class="tablewrap sh-table ex-table"><table><thead><tr><th>#</th><th>Ejercicio</th><th class="r">Series</th><th class="r">Reps</th><th>Carga</th><th>Pausa</th></tr></thead><tbody>${ex.map((x,i)=>{const p=rx(x,i);return `${x.block&&(i===0||ex[i-1].block!==x.block)?`<tr class="sh-part ${ctx.phase&&noAcc(ctx.phase)===noAcc(x.block)?'ph-cur':''}"><td colspan="6">${esc(x.block)}${ctx.phase&&noAcc(ctx.phase)===noAcc(x.block)?' · estás acá':''}${crit(x.block)?`<div class="ph-crit">${r.category==='Plan de vacaciones'?'':'Para pasar de fase: '}${esc(crit(x.block))}</div>`:''}</td></tr>`:''}<tr><td class="num">${i+1}</td><td><div class="t-name">${esc(x.name)}</div>${x.notes?`<div class="t-mat">${esc(x.notes)}</div>`:''}${mediaHTML(x)}</td><td class="r num">${esc(p.sets||'')}</td><td class="r num">${esc(p.reps||'')}</td><td>${esc(loadTxt(p))}</td><td>${esc(x.rest||'')}</td></tr>`}).join('')}</tbody></table></div>
 <div class="ex-cards">${ex.map((x,i)=>{const p=rx(x,i);return `${x.block&&(i===0||ex[i-1].block!==x.block)?`<div class="ex-block ${ctx.phase&&noAcc(ctx.phase)===noAcc(x.block)?'ph-cur':''}">${esc(x.block)}${ctx.phase&&noAcc(ctx.phase)===noAcc(x.block)?' · estás acá':''}${crit(x.block)?`<div class="ph-crit">${r.category==='Plan de vacaciones'?'':'Para pasar de fase: '}${esc(crit(x.block))}</div>`:''}</div>`:''}<div class="ex-card"><div class="nm"><span class="num" style="color:var(--muted)">${i+1}.</span> ${esc(x.name)}</div><div class="rx">${esc([p.sets&&p.reps?p.sets+' × '+p.reps:(p.sets?p.sets+' series':p.reps),loadTxt(p),x.rest?'pausa '+x.rest:''].filter(Boolean).join(' · '))}</div>${x.notes?`<div style="font-size:14px;color:var(--muted)">${esc(x.notes)}</div>`:''}${mediaHTML(x)}</div>`}).join('')}</div>`:'<div style="color:var(--muted)">Sin ejercicios.</div>'}</div>
 ${wk?`<div class="sh-sec"><h3>Progresión por semana</h3><div class="tablewrap sh-table"><table><thead><tr><th>Semana</th><th class="r">Series</th><th class="r">Reps</th><th class="r">% máx.</th><th>Nota</th></tr></thead><tbody>${wk.W.map((w,i)=>`<tr ${!wk.before&&i===wk.i?'class="wk-cur"':''}><td>${i+1}${r.start?` <span class="g-sub">desde ${fd(addDays(r.start,7*i))}</span>`:''}</td><td class="r num">${esc(w.sets)}</td><td class="r num">${esc(w.reps)}</td><td class="r num">${esc(w.pct)}</td><td>${esc(w.notes)}</td></tr>`).join('')}</tbody></table></div><p style="font-size:13px;color:var(--muted);margin:6px 0 0">Se aplica a los ejercicios que siguen la progresión. Los kilos salen del máximo de cada jugador.</p></div>`:''}
 ${ctx.extra||''}`;
}
function openRoutineDoc(rid){
 const r=S.routines.find(x=>x.id===rid);if(!r)return;closeModal();
 openDoc(routineSheet(r),`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="share" data-id="${rid}">Enviar</button><button class="btn" type="button" data-act="print">Descargar PDF</button><button class="btn" type="button" data-act="edit" data-col="gymroutines" data-id="${rid}">Editar</button></div></div>`);
}
let PR=null;
const isGymPub=r=>r.kind==='Gimnasio'||(!('kind' in r)&&!!(r.exercises||[]).length);
async function showPublic(id,tok){
 gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club"><h1>Cargando…</h1><p>Abriendo la rutina.</p>`);
 try{const snap=await getDoc(doc(db,'public',id));
  if(!snap.exists())return gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club"><h1>Rutina no disponible</h1><p>Este link ya no existe o la rutina fue borrada. Pedile al cuerpo técnico que te la vuelva a enviar.</p>`);
  const r=snap.data();document.title=r.name+' · Rutina';let L=null,rm={},PH_='';
  if(tok){try{const ps=await getDoc(doc(db,'plinks',tok));if(ps.exists()){L=ps.data();const e=(L.routines||[]).find(x=>x&&x.sid===id);rm=(e&&e.rm)||{};PH_=e&&e.phase||''}}catch(_){}}
  PR={id,tok,r,L,rm};$('#gate').hidden=true;
  openDoc(routineSheet(r,{rm,phase:PH_,extra:L&&isGymPub(r)?gymLogForm(r,rm):''}),`<div class="wrap">${L?`<a class="btn ghost" href="#j-${esc(tok)}">← Mi página</a>`:'<span class="eyebrow">Rutina de gimnasio</span>'}<div class="tools"><button class="btn" type="button" data-act="print">Descargar PDF</button></div></div>`);
 }catch(e){gateScreen(`<img class="crest-lg" src="logo.png" alt="Escudo del club"><h1>Sin conexión</h1><p>No se pudo abrir la rutina. Revisá la conexión y volvé a abrir el link.</p>`)}
}
function gymLogForm(r,rm){
 const ex=(r.exercises||[]).filter(x=>x&&x.name);const wk=routineWeek(r);
 const seg=`<div class="seg n10" role="radiogroup" aria-label="Esfuerzo">${Array.from({length:10},(_,i)=>`<label><input type="radio" name="g_rpe" value="${i+1}"><span>${i+1}</span></label>`).join('')}</div><div class="seg-ends"><span>Muy suave</span><span>Máximo</span></div>`;
 return `<form class="pcard noprint" id="gymLogFrm" novalidate><div><div class="eyebrow">Después de entrenar</div><h3>Hice esta rutina</h3></div>
 <div class="fld"><label for="g_date">Fecha</label><input id="g_date" type="date" value="${today()}" max="${today()}"></div>
 <div class="gl-list">${ex.map((x,i)=>{const p=rxOf(r,x,wk&&!wk.before?wk:null);const kg=p.pct&&rm[i]?r25(rm[i]*p.pct/100):'';const kgDef=kg||(String(x.load||'').match(/(\d+(?:[.,]\d+)?)\s*kg/i)||[])[1]||'';
  return `<div class="gl-row" data-i="${i}"><div class="gl-n">${esc(x.name)}</div><div class="gl-in"><label>Series<input data-g="s" type="text" inputmode="numeric" value="${esc(p.sets||'')}" maxlength="6"></label><label>Reps<input data-g="r" type="text" value="${esc(p.reps||'')}" maxlength="12"></label><label>Kg<input data-g="kg" type="text" inputmode="decimal" value="${esc(String(kgDef).replace('.',','))}" maxlength="6" placeholder="–"></label></div></div>`}).join('')}</div>
 <div class="fld"><span class="lb">Esfuerzo (RPE)</span>${seg}</div>
 <div class="fld"><label for="g_min">Duración (minutos)</label><input id="g_min" type="number" inputmode="numeric" min="1" max="300" value="${esc(r.duration||'')}"></div>
 <div class="fld"><label for="g_note">Comentario</label><textarea id="g_note" maxlength="400" placeholder="Opcional. Cómo te sentiste, si cambiaste algo"></textarea></div>
 <p class="err" id="gErr" hidden></p><button class="btn primary block" type="submit">Enviar lo que hice</button><p class="sent" id="gOk" hidden></p>
 <p style="margin:0;font-size:12px;color:var(--muted)">Con esto no hace falta cargar el gimnasio otra vez en "Mi esfuerzo".</p></form>`;
}
async function sendGymLog(e){
 e.preventDefault();if(!PR||!PR.L)return;const er=$('#gErr'),ok=$('#gOk');er.hidden=true;ok.hidden=true;
 const rpe=document.querySelector('input[name="g_rpe"]:checked');if(!rpe){er.textContent='Marcá el esfuerzo (RPE).';er.hidden=false;return}
 const ex=[...document.querySelectorAll('.gl-row')].map(row=>{const ex=(PR.r.exercises||[]).filter(x=>x&&x.name)[+row.dataset.i];const g=k=>(row.querySelector(`[data-g="${k}"]`).value||'').trim();const kg=parseFloat(g('kg').replace(',','.'));return {n:String(ex.name).slice(0,60),s:g('s').slice(0,6),r:g('r').slice(0,12),kg:isNaN(kg)?null:kg}}).slice(0,30);
 const mins=+$('#g_min').value;const data={token:PR.tok,player:PR.L.player,kind:'gym',at:new Date().toISOString(),date:$('#g_date').value||today(),activity:String(PR.r.name||'Rutina').slice(0,80),routine:PR.id,rpe:+rpe.value,minutes:mins>0?Math.round(mins):null,note:$('#g_note').value.trim().slice(0,400),ex};
 if(!navigator.onLine){er.textContent='Sin conexión. Probá de nuevo cuando tengas señal.';er.hidden=false;return}
 const btn=e.target.querySelector('button[type=submit]');btn.disabled=true;
 try{await Promise.race([setDoc(doc(collection(db,'checkins')),data),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),15000))]);ok.textContent='¡Listo! El cuerpo técnico ya tiene tu registro.';ok.hidden=false}
 catch(err){er.textContent=err&&err.code==='permission-denied'?'No se pudo enviar: avisale al cuerpo técnico que falta habilitar el registro de gimnasio.':'No se pudo enviar. Probá de nuevo.';er.hidden=false}
 btn.disabled=false;
}

/* ---------- pantalla grande ---------- */
let BIG=null;
function openBig(sid){
 const s=S.sessions.find(x=>x.id===sid);if(!s)return;
 closeModal();BIG={sid,i:0,left:null,run:false,iv:null,lock:null,ctx:null};
 const el=$('#big');el.hidden=false;document.body.style.overflow='hidden';
 try{const p=el.requestFullscreen&&el.requestFullscreen();p&&p.catch&&p.catch(()=>{})}catch(_){}
 try{navigator.wakeLock&&navigator.wakeLock.request('screen').then(l=>{if(BIG)BIG.lock=l}).catch(()=>{})}catch(_){}
 bigRender();
}
function closeBig(){
 if(!BIG)return;clearInterval(BIG.iv);try{BIG.lock&&BIG.lock.release()}catch(_){}
 try{document.fullscreenElement&&document.exitFullscreen()}catch(_){}
 BIG=null;$('#big').hidden=true;if($('#doc').hidden&&$('#modal').hidden)document.body.style.overflow='';
}
const mmss=n=>{n=Math.max(0,n);return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')};
function bigRender(){
 const s=S.sessions.find(x=>x.id===BIG.sid);if(!s)return closeBig();
 const tasks=bigTasks(s),n=sessNums()[s.id],i=BIG.i,t=tasks[i-1];const nx=tasks[i];const restMin=tasks.slice(i).reduce((a,x)=>a+(isNum(x.time)?+x.time:0),0);const remain=Math.ceil(((t?BIG.left||0:0)+restMin*60)/60);
 if(t&&BIG.left==null)BIG.left=isNum(t.time)?Math.round(+t.time*60):0;
 let main;
 if(!t){const objs=lines(s.objectives),mats=lines(s.materials);
  main=`<div class="big-eyebrow">${esc(s.type||'Sesión')} · ${sessDuration(s)?sessDuration(s)+' min':''}${s.space?' · '+esc(s.space):''}</div><h1 class="big-title">${esc(s.focus||'Sesión N° '+n)}</h1>
  <div class="big-cols">${objs.length?`<div><h3>Objetivos</h3><ul class="big-list">${objs.map(o=>`<li>${esc(o)}</li>`).join('')}</ul></div>`:''}<div><h3>Tareas</h3><ul class="big-list">${tasks.map((x,k)=>`<li><span class="tm">${isNum(x.time)?x.time+"'":''}</span><span>${k+1}. ${esc(x.name)}</span></li>`).join('')||'<li>Sin tareas cargadas</li>'}</ul></div>${mats.length?`<div><h3>Materiales</h3><ul class="big-list">${mats.map(o=>`<li>${esc(o)}</li>`).join('')}</ul></div>`:''}</div>`}
 else main=`<div class="big-eyebrow">${esc(t.part||'')} · Tarea ${i} de ${tasks.length}</div><h1 class="big-title">${esc(t.name)}</h1>
  <div class="big-meta">${isNum(t.time)?`<span>⏱ ${+t.time} min</span>`:''}${t.space?`<span>Espacio: ${esc(t.space)}${m2pp(t)?' · ≈ '+m2pp(t)+' m² por jugador':''}</span>`:''}${t.org?`<span>${esc(t.org)}</span>`:''}${t.mat?`<span>Materiales: ${esc(t.mat)}</span>`:''}</div><div class="big-body">${t.desc?`<div class="big-desc">${esc(t.desc)}</div>`:''}${okMedia(t.img)?`<img class="big-img" data-media="${t.img}" alt="" hidden>`:''}</div>${safeUrl(t.video)?`<div><a class="big-tbtn" style="text-decoration:none;display:inline-block" href="${esc(t.video)}" target="_blank" rel="noopener">▶ Ver video</a></div>`:''}`;
 $('#big').innerHTML=`<div class="big-top"><div class="l"><img src="logo.png" alt=""><div style="min-width:0"><div class="t">Sesión N° ${n}</div><div class="s">${remain?`Quedan ≈ ${remain} min · `:''}${esc(longDate(s.date))}${s.time?' · '+esc(s.time)+' h':''}</div></div></div><button class="big-x" type="button" data-act="bexit">Salir</button></div>
 <div class="big-prog">${[0,...tasks.map((_,k)=>k+1)].map(k=>`<i class="${k<=i?'on':''}"></i>`).join('')}</div>
 <div class="big-main">${main}${t&&nx?`<div class="big-next">Después: <b>${esc(nx.name)}</b>${isNum(nx.time)?' · '+nx.time+' min':''}${nx.space?' · '+esc(nx.space):''}</div>`:''}</div>
 <div class="big-bot"><button class="big-nav" type="button" data-act="bprev" ${i===0?'disabled':''}>← Anterior</button>
 <div class="big-timer">${t?`<span class="big-time ${BIG.left===0&&isNum(t.time)?'done':''}" id="bigTime">${mmss(BIG.left)}</span><button class="big-tbtn" type="button" data-act="btimer">${BIG.run?'Pausar':'Iniciar'}</button><button class="big-tbtn" type="button" data-act="breset">Reiniciar</button>`:`<span class="big-hint">Tocá Siguiente para empezar con la primera tarea</span>`}</div>
 <button class="big-nav" type="button" data-act="bnext" ${i>=tasks.length?'disabled':''}>Siguiente →</button></div>`;
 hydrateMedia($('#big'));
}
function bigGo(d){if(!BIG)return;const s=S.sessions.find(x=>x.id===BIG.sid);const max=bigTasks(s).length;const ni=Math.min(max,Math.max(0,BIG.i+d));if(ni===BIG.i)return;clearInterval(BIG.iv);BIG.run=false;BIG.i=ni;BIG.left=null;bigRender()}
function bigBeep(n=3){try{const ctx=BIG.ctx;if(!ctx)return;[0,.4,.8].slice(0,n).forEach(t=>{const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=880;o.connect(g);g.connect(ctx.destination);const at=ctx.currentTime+t;g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.5,at+.02);g.gain.exponentialRampToValueAtTime(.0001,at+.3);o.start(at);o.stop(at+.32)})}catch(_){}}
function bigToggle(){
 if(!BIG)return;
 if(!BIG.ctx){try{const C=window.AudioContext||window.webkitAudioContext;BIG.ctx=C?new C():null}catch(_){}}
 if(BIG.run){clearInterval(BIG.iv);BIG.run=false;bigRender();return}
 if(!BIG.left)return toast('Esta tarea no tiene tiempo cargado.');
 BIG.run=true;bigRender();
 BIG.iv=setInterval(()=>{if(!BIG)return;BIG.left--;const el=$('#bigTime');if(el){el.textContent=mmss(BIG.left);el.classList.toggle('warn10',BIG.left>0&&BIG.left<=10)}if(BIG.left===10)bigBeep(1);if(BIG.left<=0){clearInterval(BIG.iv);BIG.run=false;bigBeep();bigRender()}},1000);
}

/* ---------- bienestar y RPE de los jugadores ---------- */
/* ---------- bienestar: cálculos ---------- */
const wellList=pid=>S.checkins.filter(c=>c.kind==='well'&&c.player===pid);
function wellBase(pid,d){const from=addDays(d,-21);const L=wellList(pid).filter(c=>c.date<d&&c.date>=from);const by={};L.forEach(c=>{if(!by[c.date]||(c.at||'')>(by[c.date].at||''))by[c.date]=c});const v=Object.values(by);return v.length>=5?v.reduce((a,c)=>a+wellTotal(c),0)/v.length:null}
const noAcc=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
const painKey=z=>{const w=noAcc(z).split(/[^a-zñ]+/).filter(x=>x.length>3&&!['derecho','derecha','izquierdo','izquierda','zona','dolor','poco','leve','molestia','musculo'].includes(x));return w[0]||''};
function painRepeat(pid,d){const from=addDays(d,-6);const days={};wellList(pid).filter(c=>c.date>=from&&c.date<=d&&c.painZone).forEach(c=>{const k=painKey(c.painZone);if(k)(days[k]=days[k]||new Set()).add(c.date)});const best=Object.entries(days).sort((a,b)=>b[1].size-a[1].size)[0];return best&&best[1].size>=3?{k:best[0],n:best[1].size}:null}
function painRanking(d){const from=addDays(d,-13);const m={};S.checkins.filter(c=>c.kind==='well'&&c.painZone&&c.date>=from&&c.date<=d&&pl(c.player)).forEach(c=>{const k=painKey(c.painZone);if(!k)return;(m[k]=m[k]||{n:0,ps:new Set(),label:c.painZone}).n++;m[k].ps.add(c.player)});return Object.entries(m).map(([k,v])=>({k,n:v.n,ps:v.ps.size,label:v.label})).sort((a,b)=>b.n-a.n).slice(0,6)}
function wellFlags(pid,d,w){const f=[];if(!w)return f;if(WELL.some(x=>+w[x[0]]<=2))f.push(['warn','Algún valor en 1 o 2']);const b=wellBase(pid,d);if(b!=null&&b-wellTotal(w)>=3)f.push(['warn',`${Math.round(b-wellTotal(w))} puntos bajo su promedio`]);const pr=painRepeat(pid,d);if(pr)f.push(['amber',`Dolor repetido: ${pr.k} (${pr.n} días)`]);if(isNum(w.tqr)&&+w.tqr<=4)f.push(['amber',`Poco recuperado (${w.tqr} de 10)`]);return f}
/* carga individual: última semana contra el promedio de las 4 anteriores */
function loadItems(pid){const base=S.checkins.filter(c=>c.kind==='rpe'&&c.activity!=='Gimnasio'&&c.player===pid&&isNum(c.rpe)&&isNum(c.minutes));
 S.matches.forEach(m=>{const x=m.sheet&&m.sheet[pid];if(!x||!(+x.min>0))return;if(base.some(c=>c.date===m.date&&c.activity==='Partido'))return;base.push({date:m.date,rpe:isNum(m.rpe)?+m.rpe:7,minutes:+x.min,activity:'Partido'})});
 const g={};[...S.checkins.filter(c=>(c.kind==='gym'||(c.kind==='rpe'&&c.activity==='Gimnasio'))&&c.player===pid&&isNum(c.rpe)&&isNum(c.minutes)).map(c=>({date:c.date,rpe:+c.rpe,minutes:+c.minutes})),...S.gymlogs.filter(l=>l.player===pid&&isNum(l.rpe)&&isNum(l.duration)).map(l=>({date:l.date,rpe:+l.rpe,minutes:+l.duration}))].forEach(x=>{const v=x.rpe*x.minutes;if(!g[x.date]||v>g[x.date].rpe*g[x.date].minutes)g[x.date]=x});
 return [...base,...Object.values(g)]}
function acwr(pid,d){const L=loadItems(pid);const sum=(a,b)=>L.filter(c=>c.date>a&&c.date<=b).reduce((x,c)=>x+c.rpe*c.minutes,0);
 const a=sum(addDays(d,-7),d);const wk=[1,2,3,4].map(i=>sum(addDays(d,-7*(i+1)),addDays(d,-7*i)));const withData=wk.filter(x=>x>0).length;const ch=withData?wk.reduce((x,y)=>x+y,0)/withData:0;
 return {a:Math.round(a),ch:Math.round(ch),r:withData>=3&&ch>0?a/ch:null,withData}}
function dayLoads(pid,d,n=7){const L=loadItems(pid);return Array.from({length:n},(_,i)=>{const x=addDays(d,i-n+1);return L.filter(c=>c.date===x).reduce((a,c)=>a+c.rpe*c.minutes,0)})}
/* monotonía y strain (Foster): semana de 7 días, los días sin carga cuentan como cero */
function monoStrain(pid,d){const v=dayLoads(pid,d);const tot=v.reduce((a,b)=>a+b,0);const days=v.filter(x=>x>0).length;if(days<2)return {m:null,s:null,tot,days};const mean=tot/7;const sdv=Math.sqrt(v.reduce((a,x)=>a+(x-mean)**2,0)/6);const m=sdv>0?mean/sdv:null;return {m,s:m!=null?Math.round(tot*m):null,tot,days}}
function loadLight(r,m,tq){const why=[];let lv=0;
 if(r!=null&&r>1.5){lv=2;why.push('subió la carga de golpe')}else if(r!=null&&r>1.3){lv=1;why.push('la carga viene subiendo')}else if(r!=null&&r<0.8){lv=1;why.push('bajó mucho la carga')}
 if(m!=null&&m>2){lv=2;why.push('semana muy pareja, sin días suaves')}else if(m!=null&&m>1.5){lv=Math.max(lv,1);why.push('poca diferencia entre días')}
 if(tq!=null&&tq<=4){lv=Math.max(lv,1);why.push(`hoy marcó ${tq} de recuperación`)}
 if(r==null&&m==null&&tq==null)return {cl:'',t:'Sin datos',why:''};
 return {cl:['ok','amber','warn'][lv],t:['Verde','Amarillo','Rojo'][lv],why:why.join(', ')}}
const acwrState=r=>r==null?['','Pocos datos']:r>1.5?['warn','Subió de golpe']:r<0.8?['amber','Bajó']:['ok','Estable'];
const wcl=t=>t==null?'':t<=11?'lo':t<=14?'mid':'hi';
/* ---------- bienestar: vista ---------- */
function vWell(){
 const d=wellDate||today();
 const h=`<div class="bar"><div><h2>Bienestar y RPE</h2><p>Lo carga cada jugador desde su link personal, sin cuenta. Escala de 1 (mal) a 5 (muy bien).</p></div><div class="tools"><button class="btn primary" type="button" data-act="links">Links de los jugadores</button></div></div>`;
 if(!S.players.length)return h+empty('Sin jugadores','Cargá el plantel para generar el link de cada jugador.','players','Agregar jugador');
 const code=mdCode(d);
 const nav=`<div class="well-nav"><div class="well-day"><button class="btn sm" type="button" data-act="wday" data-v="-1" aria-label="Día anterior">←</button><input class="flt" type="date" id="wellDate" value="${d}" max="${today()}" aria-label="Fecha"><button class="btn sm" type="button" data-act="wday" data-v="1" aria-label="Día siguiente" ${d>=today()?'disabled':''}>→</button>${d!==today()?`<button class="btn ghost sm" type="button" data-act="wday" data-v="0">Hoy</button>`:''}<span class="g-sub">${DOWL[parse(d).getDay()]}${code?' · '+code:''}</span></div>
 <div class="seg2"><label><input type="radio" name="wellview" value="dia" ${wellView==='dia'?'checked':''}><span>Día</span></label><label><input type="radio" name="wellview" value="semana" ${wellView==='semana'?'checked':''}><span>Semana</span></label><label><input type="radio" name="wellview" value="carga" ${wellView==='carga'?'checked':''}><span>Carga y semáforo</span></label></div></div>`;
 return h+nav+(wellView==='semana'?wellWeek(d):wellView==='carga'?wellLoad(d):wellDay(d));
}
function wellDay(d){
 const ps=sortedPlayers();const rows=ps.map(p=>({p,w:wellOf(p.id,d)}));const ans=rows.filter(r=>r.w);const no=rows.filter(r=>!r.w&&availability(r.p.id)[0]!=='Lesionado');
 rows.forEach(r=>r.f=wellFlags(r.p.id,d,r.w));const alerts=rows.filter(r=>r.f.some(x=>x[0]==='warn'));const pains=rows.filter(r=>r.f.some(x=>/Dolor repetido/.test(x[1])));const rp=rpesOf(d);
 const avg=ans.length?(ans.reduce((a,r)=>a+wellTotal(r.w),0)/ans.length).toFixed(1):'–';
 const md1=mdCode(d)==='MD+1';const order=md1?['soreness','fatigue','sleep','stress']:WELL.map(w=>w[0]);const W=order.map(k=>WELL.find(w=>w[0]===k));
 const v=x=>`<td class="r"><span class="wv ${+x<=2?'lo':+x>=4?'hi':''}">${esc(x??'–')}</span></td>`;
 const delBtn=id=>`<button class="btn ghost sm danger" type="button" data-act="del" data-col="checkins" data-id="${id}">Borrar</button>`;
 let out=`<div class="stats"><div class="stat"><div class="k">Respondieron</div><div class="v">${ans.length}/${ps.length}</div><div class="s">${no.length?`<button class="linkbtn" type="button" data-act="wremind">Recordar a los ${no.length} que faltan</button>`:'respondieron todos'}</div></div><div class="stat"><div class="k">Bienestar promedio</div><div class="v">${avg}</div><div class="s">sobre 20${(()=>{const q=ans.map(r=>r.w.tqr).filter(isNum).map(Number);return q.length?` · recuperación ${(q.reduce((a,b)=>a+b,0)/q.length).toFixed(1).replace('.',',')} de 10`:''})()}</div></div><div class="stat"><div class="k">Alertas</div><div class="v ${alerts.length?'warn':''}">${alerts.length}</div><div class="s">valores en 1–2 o muy bajo su promedio</div></div><div class="stat"><div class="k">Dolor repetido</div><div class="v ${pains.length?'amber':''}">${pains.length}</div><div class="s">misma zona 3 días o más</div></div></div>`;
 let match=null,mins={};if(md1){match=S.matches.find(m=>m.date===addDays(d,-1));S.checkins.filter(c=>c.kind==='rpe'&&c.activity==='Partido'&&c.date===addDays(d,-1)&&isNum(c.minutes)).forEach(c=>mins[c.player]=+c.minutes);if(match&&match.sheet)Object.entries(match.sheet).forEach(([pid,x])=>{if(!(pid in mins)&&isNum(x.min))mins[pid]=+x.min});
  out+=`<div class="banner well-md1"><b>Día después del partido${match?' vs '+esc(match.rival):''}.</b> Primero dolor muscular y cansancio. ${Object.keys(mins).length?'Separados según los minutos de la planilla del partido o del RPE de cada uno.':'Cuando los jugadores cargan el RPE del partido con sus minutos, acá se separan los que jugaron 60 minutos o más.'}</div>`}
 const tqv=x=>`<td class="r"><span class="wv ${isNum(x)&&+x<=4?'lo':isNum(x)&&+x>=8?'hi':''}">${isNum(x)?esc(x):'–'}</span></td>`;
 const row=({p,w,f})=>w?`<tr class="click" data-act="player" data-id="${p.id}"><td><span class="num" style="color:var(--muted)">${isNum(p.number)?+p.number:''}</span> ${esc(p.name)}${f.length?`<div class="wfs">${f.map(x=>`<span class="pill ${x[0]} wf">${esc(x[1])}</span>`).join('')}${f.some(x=>/Dolor repetido/.test(x[1]))&&!activeInj().some(i=>i.player===p.id)?`<button class="btn ghost sm" type="button" data-act="wellinj" data-id="${p.id}">Registrar como lesión</button>`:''}${w.painZone&&!activeInj().some(i=>i.player===p.id)&&!S.protocols.some(x=>x.player===p.id&&(x.status==='act'||x.status==='seg'))?`<button class="btn ghost sm" type="button" data-act="prnew" data-id="${p.id}">Protocolo</button>`:''}</div>`:''}</td>${tqv(w.tqr)}${W.map(x=>v(w[x[0]])).join('')}<td class="r num"><b>${wellTotal(w)}</b>/20</td><td style="white-space:normal;min-width:140px">${esc([w.painZone,w.note].filter(Boolean).join(' · '))}</td><td>${delBtn(w.id)}</td></tr>`:`<tr class="click" data-act="player" data-id="${p.id}"><td><span class="num" style="color:var(--muted)">${isNum(p.number)?+p.number:''}</span> ${esc(p.name)}</td><td colspan="${WELL.length+4}" style="color:var(--muted)">Sin responder</td></tr>`;
 const sorted=L=>[...L].sort((a,b)=>(b.f.length-a.f.length)||((a.w?wellTotal(a.w):99)-(b.w?wellTotal(b.w):99)));
 const head=`<thead><tr><th>Jugador</th><th class="r" title="Qué tan recuperado está, de 1 a 10">Recup.</th>${W.map(w=>`<th class="r">${w[1]}</th>`).join('')}<th class="r">Total</th><th>Dolor / comentario</th><th></th></tr></thead>`;
 if(md1&&Object.keys(mins).length){const big=rows.filter(r=>(mins[r.p.id]||0)>=60),rest=rows.filter(r=>(mins[r.p.id]||0)<60);
  out+=`<h3 class="g-h">Jugaron 60' o más <small class="g-sub">${big.length}</small></h3><div class="tablewrap"><table>${head}<tbody>${sorted(big).map(row).join('')}</tbody></table></div><h3 class="g-h">Jugaron menos o no jugaron <small class="g-sub">${rest.length}</small></h3><div class="tablewrap"><table>${head}<tbody>${sorted(rest).map(row).join('')}</tbody></table></div>`}
 else out+=`<div class="tablewrap"><table>${head}<tbody>${sorted(rows).map(row).join('')}</tbody></table></div>`;
 const pr=painRanking(d);
 if(pr.length)out+=`<div class="panel"><h3>Zonas de dolor que más se repiten <small>últimos 14 días</small></h3><div class="body"><div class="mini">${pr.map(z=>`<div><span>${esc(z.k.charAt(0).toUpperCase()+z.k.slice(1))}</span><span>${z.n} ${plural(z.n,'vez','veces')} · ${z.ps} ${plural(z.ps,'jugador','jugadores')}</span></div>`).join('')}</div></div></div>`;
 {const sd=S.sessions.filter(x=>x.date===d);const cxd=sd.length&&sd.every(x=>x.cancel);
 out+=`<div class="bar"><div><h2 style="font-size:22px">Esfuerzo (RPE) del día</h2><p>Carga individual = RPE × minutos.${cxd?' <b>El entrenamiento de este día se suspendió</b>: los RPE de "Equipo" no corresponden a una sesión.':''}</p></div></div>`;}
 out+=rp.length?`<div class="tablewrap"><table><thead><tr><th>Jugador</th><th>Actividad</th><th class="r">RPE</th><th class="r">Min</th><th class="r">Carga</th><th>Comentario</th><th></th></tr></thead><tbody>${rp.sort((a,b)=>(b.rpe||0)-(a.rpe||0)).map(c=>`<tr><td>${esc(plName(c.player))}</td><td>${esc(c.activity||'')}</td><td class="r"><span class="wv ${+c.rpe>=8?'lo':''}">${esc(c.rpe)}</span></td><td class="r num">${esc(c.minutes??'')}</td><td class="r num">${isNum(c.minutes)?Math.round(c.rpe*c.minutes):''}</td><td style="white-space:normal;min-width:140px">${esc(c.note||'')}</td><td>${delBtn(c.id)}</td></tr>`).join('')}</tbody></table></div>`:`<div class="empty"><strong>Sin RPE ese día</strong><p>Después de entrenar, cada jugador carga su esfuerzo del 1 al 10 y los minutos desde su link.</p></div>`;
 return out;
}
function wellWeek(d){
 const days=Array.from({length:wellSpan},(_,i)=>addDays(d,i-wellSpan+1));const ps=sortedPlayers();
 const dayAvg=days.map(x=>{const L=ps.map(p=>wellOf(p.id,x)).filter(Boolean);return {n:L.length,avg:L.length?L.reduce((a,c)=>a+wellTotal(c),0)/L.length:null}});
 const mx=20,mn=Math.min(...dayAvg.filter(x=>x.avg!=null).map(x=>x.avg),12);
 return `<div class="g-ctl"><div class="fld"><label for="wellSpan">Días</label><select class="flt" id="wellSpan">${[7,14,28].map(n=>`<option value="${n}" ${wellSpan===n?'selected':''}>Últimos ${n} días</option>`).join('')}</select></div><button class="btn sm" type="button" data-act="wxls">Descargar Excel</button></div>
 <div class="panel"><h3>Promedio del plantel por día <small>sobre 20</small></h3><div class="body"><div class="wbars">${days.map((x,i)=>{const a=dayAvg[i];const code=mdCode(x);return `<div class="wbar ${x===d?'cur':''}" title="${esc(fd(x)+(a.avg!=null?' · '+a.avg.toFixed(1):''))}"><span class="wv-n">${a.avg!=null?a.avg.toFixed(1):''}</span><span class="wb-c"><span class="wb-f ${wcl(a.avg)}" style="height:${a.avg!=null?Math.max(6,Math.round((a.avg-mn+1)/(mx-mn+1)*100)):0}%"></span></span><span class="wb-d">${DOW[parse(x).getDay()].slice(0,2)}<br>${fd(x).slice(0,5)}</span><span class="wb-md ${code==='MD'?'m':''}">${code||''}</span></div>`}).join('')}</div><p class="g-note" style="margin:8px 0 0">Si el promedio cae siempre después de los días más pesados del microciclo, conviene revisar la carga de esos días.</p></div></div>
 <div class="tablewrap att-grid"><table><thead><tr><th class="ag-p">Jugador</th>${days.map(x=>`<th class="ag-d"><span>${DOW[parse(x).getDay()].slice(0,2)}</span><span class="num">${fd(x).slice(0,5)}</span>${mdCode(x)?`<span class="wb-md ${mdCode(x)==='MD'?'m':''}">${mdCode(x)}</span>`:''}</th>`).join('')}</tr></thead><tbody>${ps.map(p=>`<tr><td class="ag-p"><button class="linkbtn" type="button" data-act="player" data-id="${p.id}">${esc(p.name)}</button></td>${days.map(x=>{const w=wellOf(p.id,x);return `<td class="ag-c">${w?`<span class="wcell ${wcl(wellTotal(w))}" title="${esc(fd(x)+' · '+WELL.map(k=>k[1]+' '+w[k[0]]).join(' · '))}">${wellTotal(w)}</span>`:''}</td>`}).join('')}</tr>`).join('')}
 <tr class="ag-avg"><td class="ag-p">Promedio</td>${dayAvg.map(a=>`<td class="ag-c num">${a.avg!=null?a.avg.toFixed(1):''}</td>`).join('')}</tr><tr class="ag-avg"><td class="ag-p">Respondieron</td>${dayAvg.map(a=>`<td class="ag-c num">${a.n||''}</td>`).join('')}</tr></tbody></table></div>
 <div class="att-legend"><span><span class="wcell hi">16</span>15 a 20, bien</span><span><span class="wcell mid">13</span>12 a 14, atención</span><span><span class="wcell lo">10</span>11 o menos, alerta</span></div>`;
}
function wellLoad(d){
 const rows=sortedPlayers().map(p=>{const a=acwr(p.id,d),ms=monoStrain(p.id,d),w=wellOf(p.id,d);const L=loadLight(a.r,ms.m,w&&isNum(w.tqr)?+w.tqr:null);return {p,...a,ms,L,lv:{warn:3,amber:2,ok:1}[L.cl]||0}}).sort((a,b)=>b.lv-a.lv||(b.r??-1)-(a.r??-1));
 const red=rows.filter(r=>r.L.cl==='warn'),yel=rows.filter(r=>r.L.cl==='amber');const mv=rows.map(r=>r.ms.m).filter(x=>x!=null),sv=rows.map(r=>r.ms.s).filter(x=>x!=null);
 const n2=v=>v==null?'–':v.toFixed(2).replace('.',',');
 return `<div class="stats"><div class="stat"><div class="k">En rojo</div><div class="v ${red.length?'warn':''}">${red.length}</div><div class="s">bajarles la carga</div></div><div class="stat"><div class="k">En amarillo</div><div class="v ${yel.length?'amber':''}">${yel.length}</div><div class="s">mirar de cerca</div></div><div class="stat"><div class="k">Monotonía del plantel</div><div class="v">${mv.length?n2(avg(mv)):'–'}</div><div class="s">promedio · más de 2 es mucho</div></div><div class="stat"><div class="k">Strain promedio</div><div class="v">${sv.length?Math.round(avg(sv)).toLocaleString('es-AR'):'–'}</div><div class="s">carga semanal × monotonía</div></div></div>
 ${red.length?`<div class="banner">En rojo: ${red.map(r=>`<b>${esc(r.p.name)}</b> (${esc(r.L.why)})`).join(', ')}.</div>`:''}
 <div class="tablewrap"><table><thead><tr><th>Jugador</th><th>Semáforo</th><th class="r">Última semana</th><th class="r">Promedio 4 semanas</th><th class="r">Relación</th><th class="r">Monotonía</th><th class="r">Strain</th><th>Por qué</th></tr></thead><tbody>${rows.map(r=>`<tr class="click" data-act="player" data-id="${r.p.id}"><td><span class="num" style="color:var(--muted)">${isNum(r.p.number)?+r.p.number:''}</span> ${esc(r.p.name)}</td><td><span class="pill ${r.L.cl}"><span class="dot"></span>${r.L.t}</span></td><td class="r num">${r.a?r.a.toLocaleString('es-AR'):'–'}</td><td class="r num">${r.ch?r.ch.toLocaleString('es-AR'):'–'}</td><td class="r num">${r.r!=null?n2(r.r):'–'}</td><td class="r num">${n2(r.ms.m)}</td><td class="r num">${r.ms.s!=null?r.ms.s.toLocaleString('es-AR'):'–'}</td><td style="white-space:normal;min-width:160px" class="g-sub">${esc(r.L.why||(r.L.cl==='ok'?'Carga estable y variada':r.r==null&&r.withData<3?'Hace falta RPE de al menos 3 de las 4 semanas anteriores':''))}</td></tr>`).join('')}</tbody></table></div>
 <details class="g-det" style="margin-top:12px"><summary><span>Cómo se calcula</span></summary><div class="in"><ul class="g-steps" style="list-style:disc">
 <li><b>Carga:</b> RPE × minutos de todo lo que cargó cada jugador (entrenamientos, partido, gimnasio y lo que hizo por su cuenta; un día de gimnasio cargado dos veces cuenta una sola).</li>
 <li><b>Relación:</b> los 7 días hasta el ${fdy(d)} contra su promedio semanal de las 4 semanas anteriores (sin contar las semanas sin datos). Más de 1,5 = subió de golpe; menos de 0,8 = bajó mucho.</li>
 <li><b>Monotonía:</b> promedio de la carga diaria de la semana dividido por cuánto varía de un día a otro (los días sin carga cuentan como cero). Si todos los días se parecen, sube: más de 2 es riesgo, entre 1,5 y 2 conviene alternar días fuertes y suaves.</li>
 <li><b>Strain:</b> carga de la semana × monotonía. Sirve para comparar semanas del mismo jugador.</li>
 <li><b>Semáforo:</b> rojo si la relación pasa 1,5 o la monotonía pasa 2; amarillo si la relación pasa 1,3 o baja de 0,8, si la monotonía pasa 1,5 o si hoy marcó 4 o menos de recuperación.</li>
 <li>Todo depende de que los jugadores carguen el RPE siempre.</li></ul></div></details>`;
}
function wellGridPlayer(id){
 const d=today();const days=Array.from({length:14},(_,i)=>addDays(d,i-13));const L=days.map(x=>wellOf(id,x));if(!L.some(Boolean))return '<div style="color:var(--muted)">Sin respuestas en los últimos 14 días.</div>';
 return `<div class="tablewrap att-grid wgp"><table><thead><tr><th class="ag-p"></th>${days.map(x=>`<th class="ag-d"><span>${DOW[parse(x).getDay()].slice(0,1)}</span><span class="num">${parse(x).getDate()}</span></th>`).join('')}</tr></thead><tbody>${L.some(c=>c&&isNum(c.tqr))?`<tr><td class="ag-p">Recuperación</td>${L.map(c=>`<td class="ag-c">${c&&isNum(c.tqr)?`<span class="wv ${+c.tqr<=4?'lo':+c.tqr>=8?'hi':''}">${c.tqr}</span>`:''}</td>`).join('')}</tr>`:''}${WELL.map(w=>`<tr><td class="ag-p">${w[1]}</td>${L.map(c=>`<td class="ag-c">${c?`<span class="wv ${+c[w[0]]<=2?'lo':+c[w[0]]>=4?'hi':''}">${c[w[0]]??''}</span>`:''}</td>`).join('')}</tr>`).join('')}<tr class="ag-avg"><td class="ag-p">Total</td>${L.map(c=>`<td class="ag-c">${c?`<span class="wcell ${wcl(wellTotal(c))}">${wellTotal(c)}</span>`:''}</td>`).join('')}</tr></tbody></table></div>`;
}
/* recordatorio a los que no respondieron */
const waPhone=v=>{let x=String(v||'').replace(/\D/g,'');if(!x)return '';if(x.startsWith('00'))x=x.slice(2);if(x.startsWith('0'))x=x.slice(1);if(x.length===10)x='549'+x;return x};
function openWellRemind(){
 const d=wellDate||today();const no=sortedPlayers().filter(p=>!wellOf(p.id,d)&&availability(p.id)[0]!=='Lesionado');const hoy=d===today();
 const grp=`Recordatorio: carguen en su link cómo llegaron ${hoy?'hoy':'el '+dayLong(d)} (sueño, cansancio, dolor y estrés). Tarda 30 segundos.\nFaltan: ${no.map(p=>p.name).join(', ')}.`;
 const one=p=>`Hola ${String(p.name||'').trim().split(/\s+/)[0]}! Acordate de cargar cómo llegaste ${hoy?'hoy':'el '+dayLong(d)}. Tarda 30 segundos.${p.linkId?'\n'+playerUrl(p.linkId):''}`;
 $('#mTitle').textContent='Recordatorio de bienestar';
 $('#mBody').innerHTML=`<div class="form">${waBox(grp).replace('Mensaje para el grupo','Mensaje para el grupo del plantel').replace('<div class="formacts"><button type="button" class="btn" data-act="close">Listo</button>','<div class="formacts">')}
 <div class="fld full"><span class="lb">De a uno${no.some(p=>waPhone(p.phone))?'':' (cargá el celular de cada jugador en Plantel para mandarle directo)'}</span><div class="list">${no.map(p=>`<div class="row r-std"><div class="main"><div class="t">${esc(p.name)}</div>${p.phone?'':'<div class="m"><span>Sin celular cargado</span></div>'}</div><div class="acts"><a class="btn sm ${waPhone(p.phone)?'primary':''}" href="https://wa.me/${waPhone(p.phone)}?text=${encodeURIComponent(one(p))}" target="_blank" rel="noopener">WhatsApp</a></div></div>`).join('')}</div></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Listo</button></div></div>`;showModal();
}
/* Excel de bienestar y RPE */
function wellXls(){
 const d=wellDate||today();const from=addDays(d,-wellSpan+1);const q=v=>{const x=String(v??'');return /[;"\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x};
 const L=S.checkins.filter(c=>(c.kind==='well'||c.kind==='rpe')&&c.date>=from&&c.date<=d&&pl(c.player)).sort((a,b)=>a.date.localeCompare(b.date)||plName(a.player).localeCompare(plName(b.player)));
 const head=['Fecha','Día','Jugador','Tipo','Recuperación (1-10)',...WELL.map(w=>w[1]),'Total bienestar','Zona de dolor','Actividad','RPE','Minutos','Carga','Comentario'];
 const rows=L.map(c=>[fdy(c.date),mdCode(c.date),plName(c.player),c.kind==='well'?'Bienestar':'RPE',c.kind==='well'&&isNum(c.tqr)?c.tqr:'',...WELL.map(w=>c.kind==='well'?c[w[0]]??'':''),c.kind==='well'?wellTotal(c):'',c.painZone||'',c.activity||'',c.kind==='rpe'?c.rpe:'',c.kind==='rpe'?c.minutes??'':'',c.kind==='rpe'&&isNum(c.minutes)?Math.round(c.rpe*c.minutes):'',c.note||'']);
 const csv='﻿'+[head,...rows].map(r=>r.map(q).join(';')).join('\r\n');
 try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`bienestar-${from}-a-${d}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}
}
function ensureShare(r){
 let sid=r.shareId;
 if(!sid){sid=randId(20);r.shareId=sid;const body={...r};delete body.id;setDoc(doc(db,'routines',r.id),body).catch(()=>{})}
 setDoc(doc(db,'public',sid),publicRoutine(r)).catch(()=>{});return sid;
}
function syncPlink(p){
 let t=p.linkId;
 if(!t){t=randId(20);p.linkId=t;const body={...p};delete body.id;setDoc(doc(db,'players',p.id),body).catch(()=>{})}
 const routines=plRoutines(p);
 setDoc(doc(db,'plinks',t),{player:p.id,name:p.name||'',club:club.short||club.name||'',logo:okMedia(club.logo)?club.logo:'',routines,next:plNext(p),updatedAt:new Date().toISOString()}).catch(()=>{});
 return t;
}
function openLinks(pid){
 if(!S.players.length){toast('Primero cargá el plantel.');return}
 const ps=pid?[pl(pid)].filter(Boolean):sortedPlayers();if(!ps.length)return;
 const msg=(p,url)=>`Hola ${String(p.name||'').trim().split(/\s+/)[0]}! Este es tu link personal${club.name?' de '+club.name:''}. Avisá si venís a entrenar, antes de entrenar cargá cómo llegaste y después tu esfuerzo (RPE). Guardalo en favoritos.\n${url}`;
 editing=null;$('#mTitle').textContent=pid?'Link del jugador':'Links de los jugadores';
 $('#mBody').innerHTML=`<p style="margin:0">Cada jugador tiene su link personal. Desde ahí avisa si viene a los próximos entrenamientos, carga cómo llegó (sueño, cansancio, dolor, estrés), su esfuerzo después de entrenar y lo que hizo en el gimnasio, y ve las rutinas que tiene asignadas. No necesita cuenta y no ve ningún dato del equipo.</p>
 <div class="list">${ps.map(p=>{const url=playerUrl(syncPlink(p));return `<div class="row r-mail"><div class="main"><div class="t">${esc(p.name)}</div><div class="m"><span style="overflow-wrap:anywhere">${esc(url)}</span></div></div><div class="acts"><a class="btn sm primary" href="https://wa.me/?text=${encodeURIComponent(msg(p,url))}" target="_blank" rel="noopener">WhatsApp</a><button class="btn sm" type="button" data-act="copyurl" data-url="${esc(url)}">Copiar</button>${pid?`<a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noopener">Ver</a>`:''}</div></div>`}).join('')}</div>
 <p style="margin:0;font-size:13px;color:var(--muted)">El link es personal: quien lo tenga puede cargar datos a nombre de ese jugador, así que mandáselo solo a él.</p>`;
 showModal();
}

/* página del jugador (se abre con su link, sin cuenta) */
let PL=null;
async function showPlayer(tok){
 const crest=`<img class="crest-lg" src="logo.png" alt="Escudo del club">`;
 gateScreen(`${crest}<h1>Cargando…</h1><p>Abriendo tu página.</p>`);
 let L;
 try{const snap=await getDoc(doc(db,'plinks',tok));if(!snap.exists())return gateScreen(`${crest}<h1>Link no disponible</h1><p>Este link ya no existe. Pedile al cuerpo técnico que te mande uno nuevo.</p>`);L=snap.data()}
 catch(e){return gateScreen(`${crest}<h1>No se pudo abrir</h1><p>${navigator.onLine?'El link todavía no está habilitado. Avisale al cuerpo técnico.':'Revisá la conexión y volvé a abrir el link.'}</p>`)}
 PL={tok,L};document.title=(L.club?L.club+' · ':'')+L.name;$('#gate').hidden=true;
 const seg=(name,n,lo,hi)=>`<div class="seg n${n}" role="radiogroup" aria-label="${name}">${Array.from({length:n},(_,i)=>`<label><input type="radio" name="${name}" value="${i+1}" id="${name}_${i+1}"><span>${i+1}</span></label>`).join('')}</div><div class="seg-ends"><span>${lo}</span><span>${hi}</span></div>`;
 const rts=(L.routines||[]).filter(r=>r&&r.sid);
 openDoc(`<div class="sh-head"><img src="logo.png" alt="Escudo del club"><div style="min-width:0"><div class="sh-club">${esc(L.club||'Cuerpo técnico')}</div><div class="eyebrow">Mi registro</div></div></div>
 <h1 class="sh-title">Hola, ${esc(String(L.name||'').trim().split(/\s+/)[0])}</h1>
 ${(L.next||[]).filter(n=>n&&n.date>=today()).length?`<div class="pcard" id="confCard"><div><div class="eyebrow">Próximos entrenamientos</div><h3>¿Venís?</h3></div>${(L.next||[]).filter(n=>n&&n.date>=today()).map((n,i)=>{let prev='';try{prev=localStorage.getItem('conf_'+tok+'_'+n.date)||''}catch(_){}return `<div class="conf-it" data-ci="${i}" data-date="${n.date}"><div><b>${DOWL[parse(n.date).getDay()].replace(/^./,c=>c.toUpperCase())} ${fd(n.date)}</b>${n.time?' · '+esc(n.time)+' h':''} · ${esc(n.type||'')}</div><div class="conf-btns"><button type="button" class="btn ${prev==='Voy'?'primary':''}" data-act="pconf" data-v="Voy">Voy</button><button type="button" class="btn ${prev.startsWith('No voy')?'primary':''}" data-act="pconf" data-v="No">No voy</button></div><div class="conf-why" hidden><select aria-label="Motivo">${CONF_WHY.map(w=>`<option>${w[0]}</option>`).join('')}</select><input maxlength="200" placeholder="Comentario (opcional)"><button type="button" class="btn primary" data-act="pconfno">Avisar</button></div><p class="sent" ${prev?'':'hidden'}>${prev?'Ya avisaste: '+esc(prev)+'. Si cambia, tocá de nuevo.':''}</p><p class="err" hidden></p></div>`}).join('')}</div>`:''}
 <form class="pcard" id="wellFrm" novalidate><div><div class="eyebrow">Antes de entrenar</div><h3>Cómo llegué hoy</h3></div>
  <div class="fld"><span class="lb">¿Qué tan recuperado estás?</span>${seg('tqr',10,'Nada recuperado','Totalmente recuperado')}</div>
  ${WELL.map(w=>`<div class="fld"><span class="lb">${w[1]}</span>${seg(w[0],5,w[2],w[3])}</div>`).join('')}
  <div class="fld"><label for="w_zone">¿Te duele algo? ¿Dónde?</label><input id="w_zone" maxlength="80" placeholder="Opcional. Ej: isquiotibial derecho"></div>
  <div class="fld"><label for="w_note">Comentario</label><textarea id="w_note" maxlength="400" placeholder="Opcional"></textarea></div>
  <p class="err" id="wellErr" hidden></p><button class="btn primary block" type="submit">Enviar cómo llegué</button><p class="sent" id="wellOk" hidden></p></form>
 <form class="pcard" id="rpeFrm" novalidate><div><div class="eyebrow">Después de entrenar</div><h3>Mi esfuerzo</h3></div>
  <div class="form"><div class="fld"><label for="r_act">¿Qué hiciste?</label><select id="r_act"><option value="Equipo">Entrenamiento con el equipo</option><option value="Gimnasio">Gimnasio (si no lo registraste desde la rutina)</option><option value="Partido">Partido</option><option value="Otro">Otro, por mi cuenta</option></select></div>
  <div class="fld"><label for="r_date">Fecha</label><input id="r_date" type="date" value="${today()}" max="${today()}"></div></div>
  <div class="fld"><span class="lb">Esfuerzo (RPE)</span>${seg('rpe',10,'Muy suave','Máximo')}</div>
  <div class="fld"><label for="r_min">Duración (minutos)</label><input id="r_min" type="number" inputmode="numeric" min="1" max="300" placeholder="Ej: 90"></div>
  <div class="fld"><label for="r_note">Qué hiciste</label><textarea id="r_note" maxlength="400" placeholder="Opcional. En gimnasio: ejercicios y cargas"></textarea></div>
  <p class="err" id="rpeErr" hidden></p><button class="btn primary block" type="submit">Enviar mi esfuerzo</button><p class="sent" id="rpeOk" hidden></p></form>
 ${rts.length?`<div class="pcard"><div><div class="eyebrow">Gimnasio, prevención y readaptación</div><h3>Mis rutinas</h3></div><div class="list">${rts.map(r=>`<a class="row click" style="text-decoration:none;color:inherit" href="#r-${esc(r.sid)}.${esc(tok)}"><span class="t">${esc(r.name)}${r.phase?` <span class="pill acc">${esc(r.phase)}</span>`:''}</span><span style="color:var(--accent);font-weight:600">Ver →</span></a>`).join('')}</div></div>`:''}
 <p style="margin:0;font-size:13px;color:var(--muted)">Tus respuestas las ve solo el cuerpo técnico. Guardá esta página en favoritos o en la pantalla de inicio.</p>`,
 `<div class="wrap"><span class="eyebrow">${esc(L.name||'')}</span></div>`);
}
async function sendConf(row,going){
 if(!PL)return;const date=row.dataset.date;const sel=row.querySelector('.conf-why select'),inp=row.querySelector('.conf-why input');const ok=row.querySelector('.sent'),er=row.querySelector('.err');er.hidden=true;
 const act=going?'Voy':'No voy · '+sel.value;const data={token:PL.tok,player:PL.L.player,kind:'conf',at:new Date().toISOString(),date,activity:act,note:going?'':inp.value.trim().slice(0,200)};
 if(!navigator.onLine){er.textContent='Sin conexión. Probá de nuevo cuando tengas señal.';er.hidden=false;return}
 row.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{await Promise.race([setDoc(doc(collection(db,'checkins')),data),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),15000))]);
  try{localStorage.setItem('conf_'+PL.tok+'_'+date,going?'Voy':'No voy ('+sel.value.toLowerCase()+')')}catch(_){}
  ok.textContent=going?'¡Listo! Avisaste que venís.':'Listo, el cuerpo técnico ya sabe que no venís.';ok.hidden=false;row.querySelector('.conf-why').hidden=true;
  row.querySelectorAll('.conf-btns .btn').forEach(b=>b.classList.toggle('primary',(b.dataset.v==='Voy')===going));
 }catch(e){er.textContent=e&&e.code==='permission-denied'?'No se pudo enviar: avisale al cuerpo técnico que falta habilitar las confirmaciones.':'No se pudo enviar. Probá de nuevo.';er.hidden=false}
 row.querySelectorAll('button').forEach(b=>b.disabled=false);
}
async function sendCheckin(kind){
 if(!PL)return;const pre=kind==='well'?'well':'rpe';const errEl=$('#'+pre+'Err'),okEl=$('#'+pre+'Ok'),btn=$('#'+pre+'Frm button[type=submit]');
 const pick=n=>{const el=document.querySelector(`input[name="${n}"]:checked`);return el?+el.value:null};
 const fail=m=>{errEl.textContent=m;errEl.hidden=false;okEl.hidden=true};errEl.hidden=true;
 const data={token:PL.tok,player:PL.L.player,kind,at:new Date().toISOString()};
 if(kind==='well'){
  const tq=pick('tqr');if(!tq)return fail('Elegí qué tan recuperado estás, del 1 al 10.');data.tqr=tq;
  for(const w of WELL){const v=pick(w[0]);if(!v)return fail(`Elegí un valor en “${w[1]}”.`);data[w[0]]=v}
  data.date=today();data.painZone=$('#w_zone').value.trim().slice(0,80);data.note=$('#w_note').value.trim().slice(0,400);
 }else{
  const r=pick('rpe');if(!r)return fail('Elegí tu esfuerzo del 1 al 10.');
  const m=Number($('#r_min').value);if(!m||m<1||m>300)return fail('Escribí cuántos minutos duró (de 1 a 300).');
  const d=$('#r_date').value||today();if(d>today())return fail('La fecha no puede ser futura.');
  data.rpe=r;data.minutes=Math.round(m);data.date=d;data.activity=$('#r_act').value;data.note=$('#r_note').value.trim().slice(0,400);
 }
 if(!navigator.onLine)return fail('Sin conexión. Probá de nuevo cuando tengas señal.');
 btn.disabled=true;
 try{
  const put=()=>Promise.race([setDoc(doc(collection(db,'checkins')),data),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),15000))]);
  // Si todavía no se actualizaron las reglas de Firebase para la recuperación, se manda sin ese dato.
  try{await put()}catch(e){if(e&&e.code==='permission-denied'&&'tqr' in data){delete data.tqr;await put()}else throw e}
  okEl.textContent='Enviado a las '+new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',hour12:false})+' h. ¡Gracias!';okEl.hidden=false;
  if(kind==='rpe'){document.querySelectorAll('input[name="rpe"]').forEach(x=>x.checked=false);$('#r_min').value='';$('#r_note').value=''}
 }catch(e){fail('No se pudo enviar. Probá de nuevo en un momento; si sigue fallando, avisale al cuerpo técnico.')}
 btn.disabled=false;
}

/* ====================================================================
   Tests: percentil, z-score y perfil del jugador respecto del plantel
   ==================================================================== */
const sdev=v=>{if(v.length<2)return 0;const m=avg(v);return Math.sqrt(v.reduce((a,x)=>a+(x-m)**2,0)/(v.length-1))};
const nf1=v=>v==null||isNaN(v)?'–':(Math.round(v*10)/10).toFixed(1).replace('.',',');
// Peso y talla no tienen "mejor" o "peor": no se comparan con z-score.
const zUsable=name=>{const m=tmeta(name);return !(m&&m.low==null)};
function testGroup(name){const rows=S.tests.filter(t=>tnorm(t.test)===tnorm(name)&&isNum(t.value)&&pl(t.player)&&!pl(t.player).baja);const unit=(rows[0]||{}).unit||'';const low=tLow(name,unit);const m={};[...rows].sort(byDateDesc).forEach(t=>{if(!(t.player in m))m[t.player]=+t.value});const v=Object.values(m);return {m,v,mean:avg(v),s:sdev(v),low,unit,n:v.length}}
function zOf(G,pid){if(G.n<4||!G.s||!(pid in G.m))return null;const z=(G.m[pid]-G.mean)/G.s;return G.low?-z:z}
function pctlOf(G,pid){if(G.n<4||!(pid in G.m))return null;const x=G.m[pid];const b=G.v.filter(y=>G.low?y>x:y<x).length,e=G.v.filter(y=>y===x).length-1;return Math.round((b+e/2)/(G.n-1)*100)}
const zTxt=z=>z==null?'':(z>0.04?'+':z<-0.04?'−':'')+Math.abs(z).toFixed(1).replace('.',',');
const zCl=z=>z==null?'':z>=1?'ok':z<=-1?'warn':z<=-0.5?'amber':'';
const TCAT_ORD=['Composición','Fuerza','Saltos','Velocidad','Resistencia','Movilidad'];
function profileData(pid){const names=[...new Set(S.tests.filter(t=>t.player===pid&&isNum(t.value)).map(t=>t.test))].filter(zUsable);
 return names.map(n=>{const G=testGroup(n);const z=zOf(G,pid);return z==null?null:{n,z,p:pctlOf(G,pid),v:G.m[pid],unit:G.unit,cat:(tmeta(n)||{}).cat||'Otras',G}}).filter(Boolean).sort((a,b)=>((TCAT_ORD.indexOf(a.cat)+9)%9-(TCAT_ORD.indexOf(b.cat)+9)%9)||a.n.localeCompare(b.n))}
function profileHTML(pid){const L=profileData(pid);if(!L.length)return `<p class="g-note">Hace falta que la prueba la tengan al menos 4 jugadores para comparar.</p>`;
 const strong=L.filter(x=>x.z>=0.5).sort((a,b)=>b.z-a.z).slice(0,3),weak=L.filter(x=>x.z<=-0.5).sort((a,b)=>a.z-b.z).slice(0,3);
 return `<div class="zprof">${L.map(x=>{const w=Math.min(Math.abs(x.z),2.5)/2.5*50;return `<div class="zp-r"><span class="zp-n">${esc(x.n)} <span class="g-sub num">${nf(x.v)} ${esc(x.unit)}</span></span><span class="zp-bar" aria-hidden="true"><i class="${x.z>=0?'pos':'neg'} ${zCl(x.z)}" style="${x.z>=0?'left':'right'}:50%;width:${w.toFixed(1)}%"></i></span><span class="zp-v num">${zTxt(x.z)}</span><span class="zp-p num">P${x.p}</span></div>`}).join('')}</div>
 <p class="g-note" style="margin:6px 0 0">Barra a la derecha: mejor que el promedio del plantel; a la izquierda: peor. Cada desvío (±1) es una diferencia clara. P75 = supera al 75 % del plantel.</p>
 ${strong.length||weak.length?`<div class="zp-sw">${strong.length?`<div><b>Puntos fuertes</b><ul>${strong.map(x=>`<li>${esc(x.n)} <span class="g-sub">(${zTxt(x.z)})</span></li>`).join('')}</ul></div>`:''}${weak.length?`<div><b>A mejorar</b><ul>${weak.map(x=>`<li>${esc(x.n)} <span class="g-sub">(${zTxt(x.z)})</span></li>`).join('')}</ul></div>`:''}</div>`:''}`}
let perfPid='';
function testProfileView(){const ps=sortedPlayers().filter(p=>S.tests.some(t=>t.player===p.id));if(!ps.length)return `<p class="g-note">Todavía no hay mediciones.</p>`;
 if(!ps.some(p=>p.id===perfPid))perfPid=ps[0].id;
 return `<div class="panel"><h3>Perfil respecto del plantel</h3><div class="body" style="display:grid;gap:10px"><div class="g-ctl" style="margin:0"><div class="fld" style="min-width:220px"><label for="perfPid">Jugador</label><select class="flt" id="perfPid">${ps.map(p=>`<option value="${p.id}" ${p.id===perfPid?'selected':''}>${esc(p.name)}</option>`).join('')}</select></div><button class="btn sm" type="button" data-act="tcard" data-id="${perfPid}">Ficha de evaluación (PDF)</button></div>${profileHTML(perfPid)}</div></div>`}
/* 30-15 IFT: distancias de cada jugador */
const IFT_F=[['10 s / 20 s','110 %',10,110],['15 s / 15 s','95 %',15,95],['30 s / 30 s','90 %',30,90]];
function iftPanel(){const rows=sortedPlayers().map(p=>({p,s:playerSpeed(p.id,'ift')})).filter(r=>r.s);if(!rows.length)return '';
 return `<div class="panel"><h3>Pasadas de cada jugador <small>según su último 30-15 IFT · en línea recta</small></h3><div class="tablewrap" style="border:0;border-radius:0"><table><thead><tr><th>Jugador</th><th class="r">30-15</th>${IFT_F.map(f=>`<th class="r">${f[0]}<div class="g-sub">al ${f[1]}</div></th>`).join('')}</tr></thead><tbody>${rows.sort((a,b)=>b.s.v-a.s.v).map(r=>`<tr><td>${esc(r.p.name)}</td><td class="r num">${nf(r.s.v)}</td>${IFT_F.map(f=>`<td class="r num">${rcRound(rcDist(r.s.v,f[3],f[2],0))} m</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="body"><button class="btn sm" type="button" data-act="gocalc">Más formatos, grupos por nivel y armar la sesión</button></div></div>`}

/* ====================================================================
   Disponibilidad del plantel en la temporada
   ==================================================================== */
function injuredOn(pid,d){return S.injuries.some(i=>i.player===pid&&i.date&&i.date<=d&&(i.returned?i.returned>d:i.status!=='Alta'))}
// Quiénes estaban suspendidos en cada partido, según las tarjetas de las planillas anteriores.
function suspSet(L){const out={},acc={};let pend={};L.forEach(m=>{out[m.id]=new Set(Object.keys(pend));pend={};Object.entries(m.sheet||{}).forEach(([pid,x])=>{if(sent(x)&&!S.sanctions.some(z=>z.player===pid&&z.match===m.id))pend[pid]=1;else if(+x.y>0&&!sent(x)){acc[pid]=(acc[pid]||0)+(+x.y);if(acc[pid]%yLimit()===0)pend[pid]=1}})});S.sanctions.forEach(z=>sancInfo(z).cover.forEach(m=>{if(out[m.id])out[m.id].add(z.player)}));return out}
function availData(from,to){const st=from||seasonStart(),en=to||today();const L=S.matches.filter(m=>hasRes(m)&&m.date>=st&&m.date<=en).sort((a,b)=>a.date.localeCompare(b.date)||(a.time||'').localeCompare(b.time||''));const SU=suspSet(L);
 const ses=S.sessions.filter(s=>!s.cancel&&s.date>=st&&s.date<=en);
 const rows=sortedPlayers().map(p=>{const c={pj:0,cs:0,nc:0,les:0,sus:0,n:L.length};L.forEach(m=>{const x=sheetOf(m,p.id);if(x&&+x.min>0)c.pj++;else if(injuredOn(p.id,m.date))c.les++;else if(SU[m.id].has(p.id))c.sus++;else if((Array.isArray(m.squad)&&m.squad.includes(p.id))||x)c.cs++;else c.nc++});
  c.pct=c.n?Math.round((c.n-c.les-c.sus)/c.n*100):null;const as=attStats(p.id,ses);c.tn=as.n;c.tl=as.L;c.tpct=as.n?Math.round((as.n-as.L)/as.n*100):null;return {p,c}});
 const per=L.map(m=>({m,out:S.players.filter(p=>injuredOn(p.id,m.date)).length,sus:SU[m.id].size,n:S.players.length}));
 const v=rows.map(r=>r.c.pct).filter(x=>x!=null);
 return {L,rows,per,avg:v.length?Math.round(avg(v)):null,les:rows.reduce((a,r)=>a+r.c.les,0),sus:rows.reduce((a,r)=>a+r.c.sus,0)}}
function availHTML(){const A=availData();if(!A.L.length)return `<div class="empty"><strong>Todavía no hay partidos jugados en la temporada</strong><p>La disponibilidad se calcula con los partidos que tienen resultado: quién jugó, quién quedó afuera por lesión o por suspensión.</p></div>`;
 const seg=(c,k,cl)=>c[k]?`<i class="${cl}" style="width:${(c[k]/c.n*100).toFixed(1)}%" title="${c[k]}"></i>`:'';
 const mx=Math.max(3,...A.per.map(x=>x.out+x.sus));const full=A.rows.filter(r=>r.c.pct===100).length;
 return `<div class="stats"><div class="stat"><div class="k">Disponibilidad</div><div class="v">${A.avg!=null?A.avg+' %':'–'}</div><div class="s">promedio del plantel en ${A.L.length} partido${A.L.length>1?'s':''}</div></div><div class="stat"><div class="k">Afuera por lesión</div><div class="v ${A.les?'warn':''}">${A.les}</div><div class="s">partidos perdidos, sumando jugadores</div></div><div class="stat"><div class="k">Afuera por suspensión</div><div class="v ${A.sus?'amber':''}">${A.sus}</div><div class="s">partidos perdidos por tarjetas</div></div><div class="stat"><div class="k">Siempre disponibles</div><div class="v">${full}</div><div class="s">de ${A.rows.length} jugadores</div></div></div>
 <div class="panel"><h3>Bajas por partido <small>lesionados y suspendidos</small></h3><div class="body"><div class="av-strip">${A.per.map(x=>`<div class="av-c" title="${esc('vs '+x.m.rival+' · '+fd(x.m.date)+' · '+x.out+' lesionados, '+x.sus+' suspendidos')}"><span class="num av-n">${x.out+x.sus||''}</span><span class="av-b"><i class="les" style="height:${Math.round(x.out/mx*100)}%"></i><i class="sus" style="height:${Math.round(x.sus/mx*100)}%"></i></span><span class="av-l">${fd(x.m.date)}</span></div>`).join('')}</div><div class="att-legend" style="margin-top:6px"><span><i class="av-k les"></i>Lesionados</span><span><i class="av-k sus"></i>Suspendidos</span></div></div></div>
 <div class="tablewrap"><table><thead><tr><th>Jugador</th><th>Disponible</th><th class="r">Jugó</th><th class="r" title="Convocado sin jugar">Conv. sin jugar</th><th class="r">No conv.</th><th class="r">Lesión</th><th class="r">Susp.</th><th class="r" title="Entrenamientos con asistencia tomada en los que no estaba lesionado">Entrenó sano</th></tr></thead><tbody>${[...A.rows].sort((a,b)=>(a.c.pct??101)-(b.c.pct??101)||(a.p.name||'').localeCompare(b.p.name||'')).map(({p,c})=>`<tr class="click" data-act="player" data-id="${p.id}"><td>${esc(p.name)}</td><td><div class="av-row"><span class="av-bar">${seg(c,'pj','pj')}${seg(c,'cs','cs')}${seg(c,'nc','nc')}${seg(c,'les','les')}${seg(c,'sus','sus')}</span><b class="num">${c.pct!=null?c.pct+' %':'–'}</b></div></td><td class="r num">${c.pj||''}</td><td class="r num">${c.cs||''}</td><td class="r num">${c.nc||''}</td><td class="r num">${c.les||''}</td><td class="r num">${c.sus||''}</td><td class="r num">${c.tpct!=null?c.tpct+' %':''}</td></tr>`).join('')}</tbody></table></div>
 <div class="att-legend"><span><i class="av-k pj"></i>Jugó</span><span><i class="av-k cs"></i>Convocado sin jugar</span><span><i class="av-k nc"></i>No convocado</span><span><i class="av-k les"></i>Lesionado</span><span><i class="av-k sus"></i>Suspendido</span></div>
 <p class="g-note">Disponible = partidos en los que no estaba lesionado ni suspendido, sobre los partidos jugados desde el ${fdy(seasonStart())}. La lesión sale de Lesiones (fecha de la lesión y de alta) y la suspensión de las tarjetas de las planillas.</p>`}

/* ====================================================================
   Especificidad de las tareas: cuánto se parece al partido (1 a 10)
   ==================================================================== */
function specGuess(t){const s=noAcc([t.name,t.org,t.part==='Vuelta a la calma'?'vuelta a la calma':''].join(' '));const v=s.match(/(\d{1,2})\s*(?:v|vs|x|contra)\s*(\d{1,2})/);
 if(/\bpartido\b|futbol formal|11 ?v ?11|amistoso/.test(s)&&!/reducid|partidito/.test(s))return 9;
 if(v){const n=Math.max(+v[1],+v[2]);const goals=/arco|gol|porter|arquer|finaliz/.test(s);if(n>=9)return goals?9:8;if(n>=7)return goals?8:7;if(n>=5)return goals?7:6;if(/rondo/.test(s))return 4;return goals?6:5}
 if(/pelota parada|corner|\babp\b|tiro libre/.test(s))return 6;
 if(/juego de posicion|posesion|conservacion/.test(s))return 5;
 if(/rondo/.test(s))return 4;
 if(/finaliz|definicion|remate|centros?\b/.test(s))return 5;
 if(/circuito tecnico|\bpases?\b|control|conduccion|tecnic/.test(s))return 3;
 if(/sprint|velocidad|aceleracion|cambio de direccion|agilidad/.test(s))return 2;
 if(/resistencia|intermitente|pasadas|carrera|30-15|\bift\b|aerobic/.test(s))return 2;
 if(/fuerza|gimnasio|prevencion|movilidad|activacion|entrada en calor|elongacion|\bcore\b|nordic|pliometr|vuelta a la calma|charla|rutina/.test(s))return 1;
 return null}
const specOf=t=>isNum(t.spec)?{v:+t.spec,est:false}:(g=>g?{v:g,est:true}:null)(specGuess(t));
function sessSpec(s){const T=bigTasks(s).map(t=>({sp:specOf(t),m:isNum(t.time)?+t.time:0})).filter(x=>x.sp&&x.m>0);const tot=T.reduce((a,x)=>a+x.m,0);if(!tot)return null;return {v:T.reduce((a,x)=>a+x.sp.v*x.m,0)/tot,est:T.some(x=>x.sp.est),min:tot}}
const specTag=t=>{const x=specOf(t);return x?`<span class="spec ${x.v>=7?'hi':x.v>=4?'mid':'lo'}" title="Parecido al partido${x.est?' (estimado por el nombre)':''}">${x.est?'≈':''}${x.v}</span>`:''};

/* ====================================================================
   Pizarra táctica
   ==================================================================== */
const BD_FIELDS={half:{w:52.5,h:68,l:'Media cancha'},full:{w:105,h:68,l:'Cancha completa'},free:{w:40,h:30,l:'Espacio sin líneas'}};
const BD_TOOLS=[['sel','Mover'],['a','Equipo A'],['b','Equipo B'],['c','Comodín'],['gk','Arquero'],['cone','Cono'],['ball','Pelota'],['goal','Arco chico'],['pass','Pase'],['run','Desmarque'],['drib','Conducción'],['zone','Zona'],['txt','Texto']];
const BD_COL={a:'#1D4ED8',b:'#DC2626',c:'#EAB308',gk:'#15803D'};
const BD_LINE=['run','pass','drib','zone'];
let BD=null;
const PL_ST='fill="none" stroke="rgba(255,255,255,.88)" stroke-width="0.35"';
function pitchBox(w,h,dir){const gx=dir>0?0.6:w-0.6;const pa=16.5,pw=40.3,ga=5.5,gw=18.3;const cy=h/2;
 return `<rect x="${dir>0?gx:gx-pa}" y="${cy-pw/2}" width="${pa}" height="${pw}" ${PL_ST}/><rect x="${dir>0?gx:gx-ga}" y="${cy-gw/2}" width="${ga}" height="${gw}" ${PL_ST}/><circle cx="${gx+dir*11}" cy="${cy}" r="0.45" fill="rgba(255,255,255,.88)"/><path d="M ${gx+dir*pa} ${cy-7.31} A 9.15 9.15 0 0 ${dir>0?1:0} ${gx+dir*pa} ${cy+7.31}" ${PL_ST}/><rect x="${dir>0?gx-1.6:gx}" y="${cy-3.66}" width="1.6" height="7.32" fill="rgba(255,255,255,.35)" stroke="#fff" stroke-width="0.35"/>`}
function pitchLines(f,w,h){let s=`<rect x="0" y="0" width="${w}" height="${h}" fill="#3E8E50"/>`;if(f==='free')return s;
 const n=f==='full'?12:6;for(let i=0;i<n;i+=2)s+=`<rect x="${(i*w/n).toFixed(2)}" y="0" width="${(w/n).toFixed(2)}" height="${h}" fill="#47995A"/>`;
 s+=`<rect x="0.6" y="0.6" width="${w-1.2}" height="${h-1.2}" ${PL_ST}/>`;
 if(f==='full')s+=`<line x1="${w/2}" y1="0.6" x2="${w/2}" y2="${h-0.6}" ${PL_ST}/><circle cx="${w/2}" cy="${h/2}" r="9.15" ${PL_ST}/><circle cx="${w/2}" cy="${h/2}" r="0.45" fill="rgba(255,255,255,.88)"/>`+pitchBox(w,h,1)+pitchBox(w,h,-1);
 else s+=`<path d="M 0.6 ${h/2-9.15} A 9.15 9.15 0 0 1 0.6 ${h/2+9.15}" ${PL_ST}/>`+pitchBox(w,h,-1);
 return s}
const bdMarker=(id,c)=>`<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="2.6" markerHeight="2.6" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`;
function bdWavy(it){const dx=it.x2-it.x1,dy=it.y2-it.y1,L=Math.hypot(dx,dy);if(L<3)return `M ${it.x1} ${it.y1} L ${it.x2} ${it.y2}`;const ux=dx/L,uy=dy/L,px=-uy,py=ux;const run=L-1.8;const n=Math.max(2,Math.round(run/1.1));let d=`M ${it.x1} ${it.y1}`;for(let k=1;k<=n;k++){const t=k*run/n;const o=k===n?0:(k%2?0.55:-0.55);d+=` L ${(it.x1+ux*t+px*o).toFixed(2)} ${(it.y1+uy*t+py*o).toFixed(2)}`}return d+` L ${it.x2} ${it.y2}`}
function bdItem(it,i){const k=it.t,x=it.x,y=it.y,g=b=>`<g data-i="${i}">${b}</g>`;
 if(BD_COL[k])return g(`<circle cx="${x}" cy="${y}" r="1.9" fill="${BD_COL[k]}" stroke="#fff" stroke-width="0.35"/>${it.n?`<text x="${x}" y="${y+0.78}" text-anchor="middle" font-size="${String(it.n).length>2?1.5:2.1}" font-weight="700" fill="${k==='c'?'#111':'#fff'}" font-family="Arial,Helvetica,sans-serif">${esc(it.n)}</text>`:''}`);
 if(k==='cone')return g(`<path d="M ${x-1.1} ${y+0.9} L ${x} ${y-1.3} L ${x+1.1} ${y+0.9} Z" fill="#F97316" stroke="#fff" stroke-width="0.25"/>`);
 if(k==='ball')return g(`<circle cx="${x}" cy="${y}" r="0.85" fill="#fff" stroke="#111" stroke-width="0.3"/><circle cx="${x}" cy="${y}" r="0.3" fill="#111"/>`);
 if(k==='goal')return g(`<rect x="${x-0.7}" y="${y-2.2}" width="1.4" height="4.4" fill="rgba(255,255,255,.4)" stroke="#fff" stroke-width="0.4"/>`);
 if(k==='txt')return g(`<text x="${x}" y="${y}" font-size="2.6" font-weight="700" fill="#fff" stroke="#0b1a10" stroke-width="0.5" paint-order="stroke" text-anchor="middle" font-family="Arial,Helvetica,sans-serif">${esc(it.n||'')}</text>`);
 if(k==='zone')return g(`<rect x="${Math.min(it.x1,it.x2)}" y="${Math.min(it.y1,it.y2)}" width="${Math.abs(it.x2-it.x1)}" height="${Math.abs(it.y2-it.y1)}" fill="rgba(253,224,71,.22)" stroke="#FDE047" stroke-width="0.35" stroke-dasharray="1 0.6"/>`);
 const d=k==='drib'?bdWavy(it):`M ${it.x1} ${it.y1} L ${it.x2} ${it.y2}`;
 return g(`<path d="${d}" fill="none" stroke="${k==='drib'?'#FDE047':'#fff'}" stroke-width="0.45" ${k==='run'?'stroke-dasharray="1.1 0.8"':''} marker-end="url(#${k==='drib'?'bdAY':'bdA'})"/><path d="${d}" fill="none" stroke="transparent" stroke-width="2.6"/>`)}
function bdSelMark(it){if(!it)return '';if(BD_LINE.includes(it.t))return it.t==='zone'?`<rect x="${Math.min(it.x1,it.x2)-0.5}" y="${Math.min(it.y1,it.y2)-0.5}" width="${Math.abs(it.x2-it.x1)+1}" height="${Math.abs(it.y2-it.y1)+1}" fill="none" stroke="#38BDF8" stroke-width="0.4" stroke-dasharray="0.8 0.5" pointer-events="none"/>`:`<path d="M ${it.x1} ${it.y1} L ${it.x2} ${it.y2}" stroke="#38BDF8" stroke-width="1.6" opacity=".45" pointer-events="none"/>`;
 return `<circle cx="${it.x}" cy="${it.y}" r="2.8" fill="none" stroke="#38BDF8" stroke-width="0.45" pointer-events="none"/>`}
function bdSVG(b,exp){const F=BD_FIELDS[b.f]||BD_FIELDS.half;const W=F.w+2,H=F.h+2;
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${W} ${H}" ${exp?`width="${Math.round(W*12)}" height="${Math.round(H*12)}"`:'id="bdSvg" class="bd-svg"'} font-family="Arial,Helvetica,sans-serif"><defs>${bdMarker('bdA','#fff')}${bdMarker('bdAY','#FDE047')}</defs><rect x="-1" y="-1" width="${W}" height="${H}" fill="#2F7D42"/>${pitchLines(b.f,F.w,F.h)}${b.items.filter(x=>x.t==='zone').map(it=>bdItem(it,b.items.indexOf(it))).join('')}${b.items.map((it,i)=>it.t==='zone'?'':bdItem(it,i)).join('')}${!exp&&BD&&BD.tmp?bdItem(BD.tmp,-1):''}${!exp&&BD&&BD.sel!=null?bdSelMark(b.items[BD.sel]):''}</svg>`}
const BD_ICON={sel:'<path d="M5 3l12 8-6 1 3 7-2 1-3-7-4 4z" fill="currentColor"/>',a:'<circle cx="11" cy="11" r="7" fill="#1D4ED8"/>',b:'<circle cx="11" cy="11" r="7" fill="#DC2626"/>',c:'<circle cx="11" cy="11" r="7" fill="#EAB308"/>',gk:'<circle cx="11" cy="11" r="7" fill="#15803D"/>',cone:'<path d="M5 17L11 4l6 13z" fill="#F97316"/>',ball:'<circle cx="11" cy="11" r="6" fill="#fff" stroke="currentColor" stroke-width="1.6"/>',goal:'<rect x="7" y="4" width="8" height="14" fill="none" stroke="currentColor" stroke-width="2"/>',pass:'<path d="M3 17L17 5" stroke="currentColor" stroke-width="2"/><path d="M12 4h6v6" fill="none" stroke="currentColor" stroke-width="2"/>',run:'<path d="M3 17L17 5" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"/><path d="M12 4h6v6" fill="none" stroke="currentColor" stroke-width="2"/>',drib:'<path d="M3 17l3-1-1-3 3-1-1-3 3-1-1-3 3-1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 3h5v5" fill="none" stroke="currentColor" stroke-width="2"/>',zone:'<rect x="3" y="5" width="16" height="12" fill="rgba(234,179,8,.3)" stroke="#CA8A04" stroke-width="1.6" stroke-dasharray="3 2"/>',txt:'<path d="M5 5h12M11 5v13" stroke="currentColor" stroke-width="2.4"/>'};
const bdIcon=k=>`<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true">${BD_ICON[k]||''}</svg>`;
function openBoard(btn){const card=btn.closest('[data-row]');if(!card)return;const h=card.querySelector('[data-c="board"]');let b=null;try{b=h&&h.value?JSON.parse(h.value):null}catch(_){}
 BD={card,btn,b:b&&Array.isArray(b.items)&&BD_FIELDS[b.f]?b:{f:'half',items:[]},tool:'a',sel:null,hist:[],tmp:null,drag:null,dirty:false};
 let ov=$('#board');if(!ov){ov=document.createElement('div');ov.id='board';ov.setAttribute('role','dialog');ov.setAttribute('aria-label','Pizarra táctica');document.body.appendChild(ov)}
 ov.hidden=false;bdRender()}
function bdRender(){const ov=$('#board');if(!ov||!BD)return;BD.lblEdit=null;const nm=(BD.card.querySelector('[data-c="name"]')||{}).value||'';const sel=BD.sel!=null?BD.b.items[BD.sel]:null;const lab=sel&&(BD_COL[sel.t]||sel.t==='txt');
 ov.innerHTML=`<div class="bd-top"><div class="bd-ttl"><b>Pizarra</b>${nm?`<span>${esc(nm)}</span>`:''}</div><div class="tools"><button class="btn sm" type="button" data-act="bdcancel">Cancelar</button><button class="btn primary sm" type="button" data-act="bdsave">Guardar dibujo</button></div></div>
 <div class="bd-tools" role="toolbar" aria-label="Herramientas">${BD_TOOLS.map(([k,l])=>`<button type="button" class="bd-t ${BD.tool===k?'on':''}" data-act="bdtool" data-k="${k}" aria-pressed="${BD.tool===k}">${bdIcon(k)}<span>${l}</span></button>`).join('')}</div>
 <div class="bd-opts"><select id="bd_f" aria-label="Cancha">${Object.entries(BD_FIELDS).map(([k,f])=>`<option value="${k}" ${BD.b.f===k?'selected':''}>${f.l}</option>`).join('')}</select>${lab?`<label class="bd-lbl">${sel.t==='txt'?'Texto':'Número o nombre'}<input id="bd_lbl" maxlength="${sel.t==='txt'?40:6}" value="${esc(sel.n||'')}"></label>`:''}<button class="btn ghost sm" type="button" data-act="bdundo" ${BD.hist.length?'':'disabled'}>Deshacer</button><button class="btn ghost sm" type="button" data-act="bddel" ${sel?'':'disabled'}>Borrar el elegido</button><button class="btn ghost sm danger" type="button" data-act="bdclear" ${BD.b.items.length?'':'disabled'}>Vaciar</button></div>
 <div class="bd-stage" id="bdStage">${bdSVG(BD.b)}</div>
 <p class="bd-hint">${BD.tool==='sel'?'Tocá un elemento para elegirlo y arrastralo para moverlo.':BD_LINE.includes(BD.tool)?'Arrastrá desde donde empieza hasta donde termina.':'Tocá la cancha para ponerlo. Si tocás uno que ya está, lo movés.'} Pase: línea llena · Desmarque: punteada · Conducción: ondulada.</p>`}
function bdDraw(){const st=$('#bdStage');if(st&&BD)st.innerHTML=bdSVG(BD.b)}
function bdPush(){BD.hist.push(JSON.stringify(BD.b.items));if(BD.hist.length>60)BD.hist.shift();BD.dirty=true}
function bdPt(e){const svg=$('#bdSvg');const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(svg.getScreenCTM().inverse());const F=BD_FIELDS[BD.b.f];const r=v=>Math.round(v*10)/10;return {x:r(Math.max(-0.6,Math.min(F.w+0.6,q.x))),y:r(Math.max(-0.6,Math.min(F.h+0.6,q.y)))}}
function bdDown(e){if(!BD||!e.target.closest||!e.target.closest('#bdSvg'))return;e.preventDefault();const p=bdPt(e);const g=e.target.closest('[data-i]');const t=BD.tool;
 try{$('#bdSvg').setPointerCapture(e.pointerId)}catch(_){}
 if(BD_LINE.includes(t)){BD.tmp={t,x1:p.x,y1:p.y,x2:p.x,y2:p.y};BD.drag={mode:'new'};bdDraw();return}
 if(g&&+g.dataset.i>=0){const i=+g.dataset.i;const prev=BD.sel;BD.sel=i;BD.drag={mode:'move',i,p,orig:JSON.parse(JSON.stringify(BD.b.items[i])),moved:false};if(prev!==i)bdRender();else bdDraw();return}
 if(t==='sel'){if(BD.sel!=null){BD.sel=null;bdRender()}return}
 bdPush();const it={t,x:p.x,y:p.y};if(['a','b','c'].includes(t))it.n=String(BD.b.items.filter(x=>x.t===t).length+1);if(t==='txt')it.n='Texto';BD.b.items.push(it);
 BD.sel=t==='txt'?BD.b.items.length-1:null;bdRender();if(t==='txt'){const i=$('#bd_lbl');if(i){i.focus();i.select()}}}
function bdMove(e){if(!BD||!BD.drag)return;const p=bdPt(e);
 if(BD.drag.mode==='new'){BD.tmp.x2=p.x;BD.tmp.y2=p.y;bdDraw();return}
 const d=BD.drag,o=d.orig,dx=p.x-d.p.x,dy=p.y-d.p.y;if(!d.moved&&Math.hypot(dx,dy)<0.4)return;if(!d.moved){d.moved=true;BD.hist.push(JSON.stringify(BD.b.items.map((x,j)=>j===d.i?o:x)));BD.dirty=true}
 const it=BD.b.items[d.i];const r=v=>Math.round(v*10)/10;if('x' in o){it.x=r(o.x+dx);it.y=r(o.y+dy)}else{it.x1=r(o.x1+dx);it.y1=r(o.y1+dy);it.x2=r(o.x2+dx);it.y2=r(o.y2+dy)}bdDraw()}
function bdUp(){if(!BD||!BD.drag)return;const d=BD.drag;BD.drag=null;
 if(d.mode==='new'){const it=BD.tmp;BD.tmp=null;const L=Math.hypot(it.x2-it.x1,it.y2-it.y1);if(L>=1.5&&(it.t!=='zone'||(Math.abs(it.x2-it.x1)>=1&&Math.abs(it.y2-it.y1)>=1))){bdPush();BD.b.items.push(it)}bdRender();return}
 if(d.moved)bdRender()}
document.addEventListener('pointerdown',bdDown);document.addEventListener('pointermove',bdMove);document.addEventListener('pointerup',bdUp);document.addEventListener('pointercancel',bdUp);
function closeBoard(){const ov=$('#board');if(ov){ov.hidden=true;ov.innerHTML=''}BD=null}
function svgToJpeg(svg,W,H){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>{try{const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,W,H);g.drawImage(im,0,0,W,H);res(c.toDataURL('image/jpeg',.86))}catch(e){rej(e)}};im.onerror=()=>rej(new Error('svg'));im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)})}
async function bdSave(){if(!BD)return;const B=BD;const b={f:B.b.f,items:B.b.items};const card=B.card;
 if(!b.items.length){card.querySelector('[data-c="board"]').value='';const bb=card.querySelector('[data-act="bdopen"]');if(bb)bb.textContent='Dibujar en la pizarra';closeBoard();return}
 const F=BD_FIELDS[b.f];const W=Math.round((F.w+2)*12),H=Math.round((F.h+2)*12);
 try{const data=await svgToJpeg(bdSVG(b,true),W,H);const id=randId(20);MEDIA.set(id,Promise.resolve(data));
  setDoc(doc(db,'public',id),{type:'img',data,at:new Date().toISOString()}).catch(err=>toast(err&&err.code==='permission-denied'?'Falta actualizar las reglas de Firebase para guardar imágenes.':'No se pudo guardar el dibujo. Revisá la conexión.'));
  const box=card.querySelector('.imgfld');if(box){box.querySelector('input[type=hidden]').value=id;const im=box.querySelector('img');im.src=data;im.hidden=false;im.dataset.media=id;box.querySelector('[data-act=imgdel]').hidden=false}
  card.querySelector('[data-c="board"]').value=JSON.stringify(b);const bb=card.querySelector('[data-act="bdopen"]');if(bb)bb.textContent='Editar el dibujo';
  closeBoard();toast('Dibujo listo. Guardá la sesión para que quede.')}
 catch(e){toast('No se pudo preparar la imagen del dibujo.')}}

/* ====================================================================
   Formación del partido
   ==================================================================== */
// Cancha vertical de 68 × 105: el arco propio abajo. [x, y, rótulo]
const FORMS={
 '4-4-2':[[34,98,'ARQ'],[9,81,'LI'],[26,85,'DFC'],[42,85,'DFC'],[59,81,'LD'],[9,57,'MI'],[26,61,'MC'],[42,61,'MC'],[59,57,'MD'],[26,31,'DC'],[42,31,'DC']],
 '4-3-3':[[34,98,'ARQ'],[9,81,'LI'],[26,85,'DFC'],[42,85,'DFC'],[59,81,'LD'],[18,58,'MC'],[34,64,'MC'],[50,58,'MC'],[11,33,'EI'],[34,27,'DC'],[57,33,'ED']],
 '4-2-3-1':[[34,98,'ARQ'],[9,81,'LI'],[26,85,'DFC'],[42,85,'DFC'],[59,81,'LD'],[25,65,'MC'],[43,65,'MC'],[11,45,'EI'],[34,46,'MP'],[57,45,'ED'],[34,25,'DC']],
 '4-1-4-1':[[34,98,'ARQ'],[9,81,'LI'],[26,85,'DFC'],[42,85,'DFC'],[59,81,'LD'],[34,68,'MC'],[9,50,'MI'],[26,52,'MC'],[42,52,'MC'],[59,50,'MD'],[34,26,'DC']],
 '3-5-2':[[34,98,'ARQ'],[18,84,'DFC'],[34,86,'DFC'],[50,84,'DFC'],[6,57,'CAR'],[22,60,'MC'],[34,66,'MC'],[46,60,'MC'],[62,57,'CAR'],[26,31,'DC'],[42,31,'DC']],
 '3-4-3':[[34,98,'ARQ'],[18,84,'DFC'],[34,86,'DFC'],[50,84,'DFC'],[8,59,'MI'],[26,62,'MC'],[42,62,'MC'],[60,59,'MD'],[11,33,'EI'],[34,27,'DC'],[57,33,'ED']],
 '5-3-2':[[34,98,'ARQ'],[6,75,'CAR'],[20,85,'DFC'],[34,87,'DFC'],[48,85,'DFC'],[62,75,'CAR'],[18,57,'MC'],[34,61,'MC'],[50,57,'MC'],[26,31,'DC'],[42,31,'DC']]};
const ROLE_POS={ARQ:['Arquero'],LI:['Lateral izquierdo'],LD:['Lateral derecho'],DFC:['Defensor central'],CAR:['Lateral izquierdo','Lateral derecho'],MC:['Volante central','Volante interno'],MI:['Extremo','Volante interno'],MD:['Extremo','Volante interno'],MP:['Enganche','Volante interno'],EI:['Extremo'],ED:['Extremo'],DC:['Delantero centro']};
const shortName=n=>{const s=String(n||'').trim();if(s.length<=13)return s;const w=s.split(/\s+/);return w.length>1?`${w[0].slice(0,11)} ${w[w.length-1][0]}.`:s.slice(0,12)+'…'};
function lineupSVG(m,f,l,exp){const F=FORMS[f]||FORMS['4-4-2'];const top=exp?13:0;const W=70,H=107+top;
 const slots=F.map((s,i)=>{const p=pl(l[i]);const col=s[2]==='ARQ'?'#15803D':'#163C84';return `<g><circle cx="${s[0]}" cy="${s[1]}" r="3" fill="${col}" stroke="#fff" stroke-width="0.45"/><text x="${s[0]}" y="${s[1]+1.05}" text-anchor="middle" font-size="${p&&isNum(p.number)?2.8:2}" font-weight="700" fill="#fff">${p&&isNum(p.number)?+p.number:esc(s[2])}</text>${p?`<text x="${s[0]}" y="${s[1]+5.6}" text-anchor="middle" font-size="2.2" font-weight="700" fill="#fff" stroke="#0b1a10" stroke-width="0.55" paint-order="stroke">${esc(shortName(p.name))}</text>`:''}</g>`}).join('');
 const head=exp?`<rect x="-1" y="-1" width="${W}" height="${top+1}" fill="#163C84"/><text x="1.5" y="5.2" font-size="3.6" font-weight="700" fill="#fff">vs ${esc(m.rival||'')}</text><text x="1.5" y="10" font-size="2.4" fill="rgba(255,255,255,.85)">${esc([dayLong(m.date),m.time?m.time+' h':'',f].filter(Boolean).join(' · '))}</text>`:'';
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${W} ${H}" ${exp?`width="${W*12}" height="${H*12}"`:'class="lu-svg"'} font-family="Arial,Helvetica,sans-serif">${head}<g transform="translate(0,${top})"><rect x="-1" y="-1" width="${W}" height="107" fill="#2F7D42"/><g transform="translate(68,0) rotate(90)">${pitchLines('full',105,68)}</g>${slots}</g></svg>`}
let LU=null;
function openLineup(mid){const m=S.matches.find(x=>x.id===mid);if(!m)return;closeDoc();const sq_=(Array.isArray(m.squad)?m.squad:[]).filter(pl);const pool=sq_.length?sq_:sortedPlayers().map(p=>p.id);
 LU={id:mid,f:FORMS[m.formation]?m.formation:'4-4-2',l:(Array.isArray(m.lineup)?m.lineup:[]).slice(0,11).map(x=>pool.includes(x)?x:''),pool:[...pool].sort((a,b)=>lineOf(pl(a))-lineOf(pl(b))||(pl(a).name||'').localeCompare(pl(b).name||''))};while(LU.l.length<11)LU.l.push('');luRender();showModal()}
function luRender(){const m=S.matches.find(x=>x.id===LU.id);if(!m)return;const F=FORMS[LU.f];const bench=LU.pool.filter(p=>!LU.l.includes(p));
 $('#mTitle').textContent='Formación · vs '+m.rival;
 $('#mBody').innerHTML=`<form class="form" id="luFrm" novalidate><div class="fld"><label for="lu_f">Sistema</label><select id="lu_f">${Object.keys(FORMS).map(k=>`<option ${k===LU.f?'selected':''}>${k}</option>`).join('')}</select></div><div class="fld" style="align-self:end"><button type="button" class="btn sm" data-act="luauto">Completar según la posición de cada uno</button></div>
 <div class="fld full lu-wrap"><div class="lu-pitch">${lineupSVG(m,LU.f,LU.l)}</div><div class="lu-slots">${F.map((s,i)=>`<label class="lu-s"><span class="lu-r">${s[2]}</span><select data-lu="${i}" aria-label="${s[2]}"><option value="">—</option>${LU.pool.map(pid=>{const p=pl(pid);const at=LU.l.indexOf(pid);return `<option value="${pid}" ${LU.l[i]===pid?'selected':''}>${isNum(p.number)?+p.number+' · ':''}${esc(p.name)}${p.position?' · '+esc(p.position):''}${at>=0&&at!==i?' (ya está de '+F[at][2]+')':''}</option>`}).join('')}</select></label>`).join('')}</div></div>
 <div class="fld full"><span class="lb">Suplentes · ${bench.length}</span><div class="g-sub">${bench.map(p=>esc(plName(p))).join(', ')||'—'}</div>${(Array.isArray(m.squad)?m.squad:[]).filter(pl).length?'':'<span class="hint">Todavía no elegiste convocados: aparece todo el plantel. Los convocados se eligen editando el partido.</span>'}</div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar formación</button></div></form>`}
function luAuto(){const F=FORMS[LU.f];const used=new Set(LU.l.filter(Boolean));const order=F.map((s,i)=>i).sort((a,b)=>(F[a][2]==='ARQ'?0:1)-(F[b][2]==='ARQ'?0:1));
 for(let pass=0;pass<2;pass++)order.forEach(i=>{if(LU.l[i])return;const want=ROLE_POS[F[i][2]]||[];const c=LU.pool.find(pid=>{if(used.has(pid))return false;const p=pl(pid);return pass===0?want.includes(p.position):want.includes(p.position2)});if(c){LU.l[i]=c;used.add(c)}});
 luRender();const left=LU.l.filter(x=>!x).length;toast(left?`Falta${left>1?'n':''} ${left} puesto${left>1?'s':''}: no hay convocados con esa posición cargada.`:'Listo, revisalo antes de guardar.')}
function saveLineup(){const m=S.matches.find(x=>x.id===LU.id);if(!m)return;const body={...m,formation:LU.f,lineup:LU.l,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;setDoc(doc(db,'matches',m.id),body).catch(err=>toast(errMsg(err)));const id=m.id;LU=null;closeModal();toast('Formación guardada');setTimeout(()=>openMatch(id),60)}
async function shareImage(svg,W,H,name,text){try{const data=await svgToJpeg(svg,W,H);const blob=await (await fetch(data)).blob();const file=new File([blob],name,{type:'image/jpeg'});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],text});return}catch(e){if(e&&e.name==='AbortError')return}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},800);toast('Imagen descargada')}catch(_){toast('No se pudo armar la imagen.')}}
function lineupImage(mid){const m=S.matches.find(x=>x.id===mid);if(!m||!Array.isArray(m.lineup))return;const f=FORMS[m.formation]?m.formation:'4-4-2';shareImage(lineupSVG(m,f,m.lineup,true),70*12,120*12,`formacion-vs-${noAcc(m.rival).replace(/[^a-z0-9]+/g,'-')}.jpg`,`Formación vs ${m.rival}`)}
const hasLineup=m=>Array.isArray(m.lineup)&&m.lineup.some(pl);

/* ====================================================================
   Video del partido con marcas por minuto
   ==================================================================== */
const TAGK=[['gf','Gol a favor','ok'],['gc','Gol en contra','warn'],['of','Ocasión a favor','ok'],['oc','Ocasión en contra','warn'],['ppf','Pelota parada a favor','acc'],['ppc','Pelota parada en contra','amber'],['bien','Buena acción','ok'],['corr','Para corregir','warn'],['rec','Recuperación','acc'],['per','Pérdida','amber'],['otro','Otra','']];
const tagK=k=>TAGK.find(x=>x[0]===k)||TAGK[TAGK.length-1];
const tmmss=s=>{s=Math.max(0,Math.round(s));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(x).padStart(2,'0')};
const parseT=v=>{const p=String(v||'').trim().split(/[:.,]/).map(x=>x.trim());if(!p.length||p.some(x=>!/^\d+$/.test(x)))return null;return p.reduce((a,x)=>a*60+ +x,0)};
let YTP=null,ytReady=null,TAGF={k:'',p:''},MV_ID='';
function ytApi(){if(window.YT&&window.YT.Player)return Promise.resolve(window.YT);if(ytReady)return ytReady;
 ytReady=new Promise((res,rej)=>{const prev=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{if(prev)try{prev()}catch(_){}res(window.YT)};const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.async=true;s.onerror=()=>{ytReady=null;rej(new Error('yt'))};document.head.appendChild(s);setTimeout(()=>rej(new Error('timeout')),15000)});return ytReady}
function ytAttach(){YTP=null;if(!$('#ytf'))return;ytApi().then(YT=>{try{const p=new YT.Player('ytf',{events:{onReady:()=>{YTP=p;const b=$('#tagNow');if(b)b.hidden=false}}})}catch(_){}}).catch(()=>{})}
const ytSrc=(vid,start,auto)=>`https://www.youtube-nocookie.com/embed/${vid}?enablejsapi=1&rel=0&playsinline=1&origin=${encodeURIComponent(location.origin)}${start?'&start='+Math.floor(start):''}${auto?'&autoplay=1':''}`;
function ytSeek(s){if(YTP&&YTP.seekTo){try{YTP.seekTo(s,true);YTP.playVideo&&YTP.playVideo();const f=$('#ytf');if(f)f.scrollIntoView({behavior:'smooth',block:'center'});return}catch(_){}}const f=$('#ytf');if(f){f.src=ytSrc(f.dataset.vid,s,1);f.scrollIntoView({behavior:'smooth',block:'center'})}}
function matchVideoHTML(m){if(MV_ID!==m.id){TAGF={k:'',p:''};MV_ID=m.id}const vid=ytEmbed(m.video);const tags=Array.isArray(m.tags)?m.tags:[];const pool=((Array.isArray(m.squad)&&m.squad.filter(pl).length)?m.squad.filter(pl):sortedPlayers().map(p=>p.id));
 if(!vid&&!tags.length)return `<div class="sh-sec noprint"><h3>Video del partido</h3><p style="margin:0" class="g-sub">Pegá el link de YouTube del partido (puede ser oculto, no hace falta que sea público) y marcá las jugadas con el minuto: quedan ordenadas por tipo y por jugador. <button class="btn sm" type="button" data-act="edit" data-col="matches" data-id="${m.id}">Agregar link</button></p></div>`;
 return `<div class="sh-sec mv-sec"><h3>Video del partido <small>${tags.length} marca${tags.length===1?'':'s'}</small></h3>
 ${vid?`<div class="mv-frame noprint"><iframe id="ytf" data-vid="${vid}" src="${ytSrc(vid)}" title="Video del partido" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>
 <form class="mv-add noprint" id="tagFrm" data-id="${m.id}" novalidate><div class="fld"><label for="tag_t">Minuto del video</label><div style="display:flex;gap:6px"><input id="tag_t" inputmode="numeric" placeholder="12:30" style="max-width:100px"><button type="button" class="btn sm" id="tagNow" data-act="tagnow" hidden>Ahora</button></div></div><div class="fld"><label for="tag_k">Qué pasó</label><select id="tag_k">${TAGK.map(k=>`<option value="${k[0]}">${k[1]}</option>`).join('')}</select></div><div class="fld"><label for="tag_p">Jugador</label><select id="tag_p"><option value="">Del equipo</option>${pool.map(pid=>`<option value="${pid}">${esc(plName(pid))}</option>`).join('')}</select></div><div class="fld" style="flex:1;min-width:180px"><label for="tag_n">Nota</label><input id="tag_n" maxlength="200" placeholder="Opcional"></div><div class="fld" style="align-self:end"><button class="btn primary" type="submit">Marcar</button></div></form>`:`<p class="g-sub noprint" style="margin:0 0 8px">El link del video no es de YouTube. <button class="btn sm" type="button" data-act="edit" data-col="matches" data-id="${m.id}">Cambiar link</button></p>`}
 <div id="mtags">${tagsHTML(m)}</div></div>`}
function tagsHTML(m){const all=(Array.isArray(m.tags)?m.tags:[]).slice().sort((a,b)=>a.s-b.s);if(!all.length)return `<p class="g-sub" style="margin:6px 0 0">Todavía no hay marcas. Pausá el video, tocá <b>Ahora</b> (o escribí el minuto) y elegí qué pasó.</p>`;
 const L=all.filter(t=>(!TAGF.k||t.k===TAGF.k)&&(!TAGF.p||t.p===TAGF.p));const kinds=[...new Set(all.map(t=>t.k))],pls=[...new Set(all.map(t=>t.p).filter(Boolean))];const vid=ytEmbed(m.video);
 return `<div class="mv-flt noprint"><select class="flt" id="tagFk" aria-label="Filtrar por tipo"><option value="">Todas (${all.length})</option>${kinds.map(k=>`<option value="${k}" ${TAGF.k===k?'selected':''}>${tagK(k)[1]} (${all.filter(t=>t.k===k).length})</option>`).join('')}</select><select class="flt" id="tagFp" aria-label="Filtrar por jugador"><option value="">Todos los jugadores</option>${pls.map(p=>`<option value="${p}" ${TAGF.p===p?'selected':''}>${esc(plName(p))} (${all.filter(t=>t.p===p).length})</option>`).join('')}</select></div>
 <div class="mv-list">${L.map(t=>{const k=tagK(t.k);return `<div class="mv-it">${vid?`<button type="button" class="mv-t num" data-act="tagseek" data-s="${t.s}" title="Ir a ese momento">▶ ${tmmss(t.s)}</button>`:`<span class="mv-t num">${tmmss(t.s)}</span>`}<span class="pill ${k[2]}">${k[1]}</span>${t.p?`<b>${esc(plName(t.p))}</b>`:''}<span class="mv-n">${esc(t.n||'')}</span><button type="button" class="linkbtn noprint" data-act="tagdel" data-k="${esc(t.at)}" aria-label="Borrar marca">Borrar</button></div>`}).join('')||'<p class="g-sub">Ninguna marca con ese filtro.</p>'}</div>`}
function saveTag(f){const m=S.matches.find(x=>x.id===f.dataset.id);if(!m)return;const s=parseT($('#tag_t').value);if(s==null){toast('Escribí el minuto del video, por ejemplo 12:30.');$('#tag_t').focus();return}
 const tags=[...(Array.isArray(m.tags)?m.tags:[]),{s,k:$('#tag_k').value,p:$('#tag_p').value,n:$('#tag_n').value.trim().slice(0,200),by:me.uid,at:new Date().toISOString()}].sort((a,b)=>a.s-b.s);
 const body={...m,tags,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;setDoc(doc(db,'matches',m.id),body).catch(err=>toast(errMsg(err)));
 $('#mtags').innerHTML=tagsHTML({...m,tags});$('#tag_n').value='';$('#tag_t').value='';toast('Marca guardada')}
function delTag(mid,at){const m=S.matches.find(x=>x.id===mid);if(!m)return;const tags=(m.tags||[]).filter(t=>t.at!==at);const body={...m,tags,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;setDoc(doc(db,'matches',m.id),body).catch(err=>toast(errMsg(err)));$('#mtags').innerHTML=tagsHTML({...m,tags})}
function playerTagsHTML(pid){const L=[];S.matches.forEach(m=>(Array.isArray(m.tags)?m.tags:[]).forEach(t=>{if(t.p===pid)L.push({m,t})}));if(!L.length)return '';L.sort((a,b)=>b.m.date.localeCompare(a.m.date)||a.t.s-b.t.s);
 return `<div class="det-sec"><h4>Jugadas marcadas en video (${L.length})</h4><div class="mini">${L.slice(0,20).map(({m,t})=>{const vid=ytEmbed(m.video);const k=tagK(t.k);return `<div><span>${fdy(m.date)} vs ${esc(m.rival)} · <span class="pill ${k[2]}">${k[1]}</span>${t.n?' · '+esc(t.n):''}</span>${vid?`<a class="num" href="https://youtu.be/${vid}?t=${Math.floor(t.s)}" target="_blank" rel="noopener">▶ ${tmmss(t.s)}</a>`:`<span class="num">${tmmss(t.s)}</span>`}</div>`}).join('')}</div></div>`}

/* ====================================================================
   Pretemporada: cuenta regresiva, cierre de temporada e informes
   ==================================================================== */
function preTarget(){const t=today();if(club.preStart&&club.preStart>t)return {d:club.preStart};const m=sortStart(S.mesos).find(x=>x.phase==='Pretemporada'&&x.start>t);return m?{d:m.start,m}:null}
const vacPlan=()=>S.routines.filter(r=>r.vac).sort((a,b)=>(b.at||'').localeCompare(a.at||''))[0]||null;
function vacWeek(r,d=today()){if(!r||!r.vacStart||d<r.vacStart)return 0;return Math.floor(daysBetween(r.vacStart,d)/7)+1}
function vacPhase(r,d=today()){const w=vacWeek(r,d);if(!w)return '';const ph=rPhases(r);if(!ph.length)return '';return ph[Math.min(ph.length-1,Math.floor((w-1)/2))].name}
function preCountdownHTML(){const T=preTarget();const t=today();const mo=new Date().getMonth();
 if(!T){if(gP()==='T'||mo===10||mo===11||mo===0)return `<div class="panel pre-cd"><div class="body pre-empty"><span><b>¿Cuándo empieza la pretemporada?</b><br><span class="g-sub">Cargá la fecha y acá ves las semanas que faltan, el plan de vacaciones y lo que queda por cerrar de la temporada.</span></span><span class="tools"><button class="btn sm" type="button" data-act="seasclose">Cierre de temporada</button><button class="btn sm primary" type="button" data-act="predate">Cargar fecha</button></span></div></div>`;return ''}
 const days=daysBetween(t,T.d);if(days>160)return '';
 const mon=addDays(t,-((parse(t).getDay()+6)%7));const weeks=[];for(let s=mon;s<T.d;s=addDays(s,7))weeks.push(s);
 const vp=vacPlan();const CS=closeState();const nDone=CS.items.filter(x=>x.done).length;
 const lab=s=>{const end=addDays(s,6);if(vp&&vp.vacStart&&end>=vp.vacStart){const mid=addDays(s,3);const w=vacWeek(vp,mid<vp.vacStart?vp.vacStart:mid);const ph=rPhases(vp);const i=Math.min(Math.max(ph.length-1,0),Math.floor((w-1)/2));return {t:`Vacaciones · sem. ${w}`,c:'v'+(i%3),sub:ph[i]?ph[i].name:''}}return {t:vp?'Cierre':'Sin plan',c:'n',sub:''}};
 const fo=[...S.matches].filter(m=>m.date>=T.d&&!/amistos/i.test(m.competition||'')).sort((a,b)=>a.date.localeCompare(b.date))[0];
 const wk=Math.floor(days/7),dd=days%7;
 return `<div class="panel pre-cd"><h3>Pretemporada <small>empieza el ${esc(dayLong(T.d))}</small></h3><div class="body" style="display:grid;gap:12px">
 <div class="pre-big"><span class="num pre-n">${wk?wk:days}</span><span><b>${wk?plural(wk,'semana','semanas')+(dd?` y ${dd} ${plural(dd,'día','días')}`:''):plural(days,'día','días')}</b><br><span class="g-sub">para arrancar${fo?` · después hay ${Math.round(daysBetween(T.d,fo.date)/7)} semanas hasta el primer partido oficial (vs ${esc(fo.rival)}, ${fd(fo.date)})`:''}</span></span></div>
 <div class="pre-weeks">${weeks.map(s=>{const L=lab(s);return `<div class="pre-w ${L.c} ${s===mon?'cur':''}" title="${esc(L.sub)}"><span class="pre-wd num">${s===mon?'Esta semana':fd(s)}</span><span class="pre-wt">${esc(L.t)}</span></div>`}).join('')}<div class="pre-w go"><span class="pre-wd num">${fd(T.d)}</span><span class="pre-wt">Pretemporada</span></div></div>
 ${vp&&vp.vacStart&&vacPhase(vp)?`<p style="margin:0;font-size:14px">Plan de vacaciones: esta semana toca <b>${esc(vacPhase(vp))}</b>${rPhases(vp).find(p=>p.name===vacPhase(vp))?.criteria?' · '+esc(rPhases(vp).find(p=>p.name===vacPhase(vp)).criteria):''}</p>`:''}
 <div class="tools"><button class="btn sm ${nDone<CS.items.length?'primary':''}" type="button" data-act="seasclose">Cierre de temporada · ${nDone} de ${CS.items.length}</button>${vp?`<button class="btn sm" type="button" data-act="rsheet" data-id="${vp.id}">Plan de vacaciones</button>`:`<button class="btn sm" type="button" data-act="vacnew">Armar el plan de vacaciones</button>`}${T.m?'':`<button class="btn ghost sm" type="button" data-act="tab" data-k="plan">Planificar la pretemporada</button>`}<button class="btn ghost sm" type="button" data-act="predate">Cambiar fecha</button></div></div></div>`}
function openPreDate(){$('#mTitle').textContent='Inicio de la pretemporada';
 $('#mBody').innerHTML=`<form class="form" id="pdFrm" novalidate><div class="fld"><label for="pd_d">Primer día de la pretemporada</label><input id="pd_d" type="date" value="${esc(club.preStart||'')}" min="${today()}"></div><p class="full g-sub" style="margin:0">Con esta fecha el Resumen cuenta las semanas que faltan y el plan de vacaciones marca qué parte le toca a cada jugador.</p><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;showModal()}
const CLOSE=[['tests','Evaluaciones de cierre','Medir al plantel antes de las vacaciones, para comparar a la vuelta.'],['report','Informe de la temporada','Asistencia, carga, minutos, lesiones, disponibilidad y tests del año.'],['talks','Charla con cada jugador','Con su informe individual: qué mejoró y qué tiene que trabajar.'],['map','Mapa del plantel','Quién sigue, quién está en duda, quién se va y qué puestos hay que reforzar.'],['vac','Plan de vacaciones','Una rutina por semanas que cada jugador ve en su link.'],['apto','Aptos médicos','Que nadie empiece la pretemporada con el apto vencido.'],['pre','Planificar la pretemporada','Fecha de inicio, mesociclo y primeras semanas.'],['backup','Copia de seguridad','Descargar todos los datos de la temporada.'],['new','Empezar la temporada nueva','Las estadísticas arrancan de cero; la anterior queda guardada.']];
function closeState(){const C=club.close||{};const done=C.done||{};const t=today();const T=preTarget();const ps=S.players;
 const tested=new Set(S.tests.filter(x=>x.date&&daysBetween(x.date,t)>=0&&daysBetween(x.date,t)<=35&&pl(x.player)).map(x=>x.player));
 const vp=vacPlan();const lim=T?T.d:addDays(t,45);const aptoBad=ps.filter(p=>!p.apto||p.apto<lim);
 const SMx=smGet();const smN=S.players.filter(p=>SMx.st[p.id]).length;
 const auto={map:S.players.length>0&&smN>=Math.ceil(S.players.length*0.8)&&smHoles(smValid(SMx)).every(h=>h.lv!=='hole'),tests:ps.length>0&&tested.size>=Math.ceil(ps.length*0.6),vac:!!(vp&&(vp.assigned||[]).length),apto:ps.length>0&&!aptoBad.length,pre:!!(T&&S.mesos.some(m=>m.phase==='Pretemporada'&&m.start>=addDays(T.d,-10))),new:!!(T&&club.season&&club.season.start&&club.season.start>=addDays(T.d,-45))};
 return {items:CLOSE.map(([k,ti,de])=>({k,ti,de,auto:!!auto[k],done:!!(auto[k]||done[k]),when:done[k]||''})),tested,aptoBad,vp,T}}
function openClose(){closeModal();const CS=closeState();const n=CS.items.filter(x=>x.done).length;const ps=S.players;
 const SMy=smValid(smGet());const smH=smHoles(SMy).filter(h=>h.lv==='hole');const extra={map:`${S.players.filter(p=>SMy.st[p.id]).length} de ${S.players.length} jugadores con decisión tomada${smH.length?' · puestos flojos: '+smH.map(h=>h.lab).join(', '):''}.`,tests:`${CS.tested.size} de ${ps.length} jugadores evaluados en el último mes.`,vac:CS.vp?`“${esc(CS.vp.name)}” · ${(CS.vp.assigned||[]).length} jugadores lo tienen en su link${CS.vp.vacStart?' · empieza el '+fdy(CS.vp.vacStart):''}.`:'Todavía no está armado.',apto:CS.aptoBad.length?`${CS.aptoBad.length} sin apto o con apto que vence antes de ${CS.T?'la pretemporada':'mediados de '+parse(addDays(today(),45)).toLocaleDateString('es-AR',{month:'long'})}: ${CS.aptoBad.slice(0,12).map(p=>esc(p.name)).join(', ')}${CS.aptoBad.length>12?'…':''}.`:'Todos al día.',pre:CS.T?`Empieza el ${esc(dayLong(CS.T.d))}.${CS.items.find(x=>x.k==='pre').auto?' Ya hay mesociclo de pretemporada.':' Falta el mesociclo de pretemporada en Planificación.'}`:'Falta cargar la fecha de inicio.',new:club.season&&club.season.start?`La temporada actual cuenta desde el ${fdy(club.season.start)}.`:''};
 const act={tests:`<button class="btn sm" type="button" data-act="tsbatopen" data-k="Cierre de temporada">Cargar evaluaciones</button>`,report:`<button class="btn sm" type="button" data-act="sreport">Ver informe</button>`,talks:`<button class="btn sm" type="button" data-act="ptalks">Informes por jugador</button>`,map:`<button class="btn sm" type="button" data-act="smopen">Abrir el mapa</button>`,vac:CS.vp?`<button class="btn sm" type="button" data-act="rsheet" data-id="${CS.vp.id}">Ver plan</button><button class="btn ghost sm" type="button" data-act="vacmsg">Mensaje al plantel</button>`:`<button class="btn sm primary" type="button" data-act="vacnew">Armar plan</button>`,apto:`<button class="btn sm" type="button" data-act="tab" data-k="players">Ir a Plantel</button>`,pre:CS.T?`<button class="btn sm" type="button" data-act="tab" data-k="plan">Ir a Planificación</button>`:`<button class="btn sm primary" type="button" data-act="predate">Cargar fecha</button>`,backup:`<button class="btn sm" type="button" data-act="closebk">Descargar copia</button>`,new:`<button class="btn sm" type="button" data-act="tab" data-k="config">Ir a Configuración</button>`};
 openDoc(sheetHead('Cierre de temporada')+`<h1 class="sh-title">Cierre de temporada</h1><p style="margin:0 0 12px">${n} de ${CS.items.length} listos${CS.T?` · faltan ${daysBetween(today(),CS.T.d)} días para la pretemporada`:''}. Lo que la app puede comprobar se marca solo; lo demás lo tildás vos.</p>
 <div class="cl-list">${CS.items.map((x,i)=>`<div class="cl-it ${x.done?'done':''}"><label class="cl-ck"><input type="checkbox" data-close="${x.k}" ${x.done?'checked':''} ${x.auto?'disabled':''} aria-label="${esc(x.ti)}"><span class="num">${i+1}</span></label><div class="cl-b"><b>${x.ti}</b>${x.auto?' <span class="pill ok">Listo</span>':x.when?` <span class="g-sub">tildado el ${fd(x.when)}</span>`:''}<div class="g-sub">${x.de}</div>${extra[x.k]?`<div class="cl-x">${extra[x.k]}</div>`:''}</div><div class="cl-a tools">${act[x.k]||''}</div></div>`).join('')}</div>`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn" type="button" data-act="sreport">Informe de la temporada</button></div></div>`)}
function toggleClose(k,on){const C=club.close||{};const done={...(C.done||{})};if(on)done[k]=today();else delete done[k];saveClub({close:{...C,done}});setTimeout(openClose,30)}
/* plan de vacaciones */
const VAC_PH=[['Semanas 1 y 2','Descanso activo: 2 o 3 veces por semana, otra actividad que te guste. Nada de fútbol.'],['Semanas 3 y 4','Base: 3 veces por semana, trote suave y fuerza en casa.'],['Semanas 5 y 6','Llegar con ritmo: 3 o 4 veces por semana, intermitentes, fuerza y saltos.']];
const VAC_EX=[[0,'Actividad aeróbica a elección','2–3 por semana','30–45 min','Bici, natación, caminata rápida, paddle o tenis. Intensidad en la que puedas charlar (RPE 3–4).'],[0,'Movilidad general','Todos los días','10 min','Caderas, tobillos y columna. Puede ser al levantarte.'],
 [1,'Trote continuo','3 por semana','25–30 min','Ritmo cómodo (RPE 4–5). Mejor en pasto o tierra.'],[1,'Sentadilla con el peso del cuerpo','3','15',''],[1,'Estocadas hacia atrás','3','10 c/pierna',''],[1,'Puente de glúteos a una pierna','3','12 c/pierna',''],[1,'Plancha frontal','3','30–40 s',''],[1,'Copenhague corto','2','8 c/lado','Aductores: rodilla apoyada en un banco o una silla.'],[1,'Elevación de talones a una pierna','3','15 c/pierna',''],
 [2,'Intermitente 15 s / 15 s','2 series','6 min','15 s rápido y 15 s trotando. 3 min de pausa entre series. RPE 7–8.'],[2,'Trote con cambios de ritmo','1 por semana','30 min','10 min suave + 8 × (1 min rápido / 1 min suave) + 4 min suave.'],[2,'Sentadilla búlgara','3','8 c/pierna','Con una mochila con peso si te queda fácil.'],[2,'Nórdico con ayuda','3','5','Bajá lo más lento que puedas. Alguien te sostiene los tobillos.'],[2,'Saltos a un escalón o cajón','3','5','Caé suave y estable.'],[2,'Plancha lateral','3','30 s c/lado',''],[2,'Aceleraciones de 20 m','1','6','Al final de un trote. Volvé caminando.']];
function openVacPlan(){closeModal();const T=preTarget();const t=today();const inj=S.players.filter(p=>['Lesionado','Readaptación'].includes(availability(p.id)[0]));
 $('#mTitle').textContent='Plan de vacaciones';
 $('#mBody').innerHTML=`<form class="form" id="vacFrm" novalidate><p class="full" style="margin:0">Se crea una rutina de 6 semanas en tres partes (${VAC_PH.map(x=>x[0].toLowerCase()).join(', ')}) y le llega a cada jugador en su link, con la parte que le toca marcada según la fecha. Después la podés editar como cualquier rutina.</p>
 <div class="fld"><label for="vac_s">Empiezan las vacaciones</label><input id="vac_s" type="date" value="${t}"></div><div class="fld"><label for="vac_p">Empieza la pretemporada</label><input id="vac_p" type="date" value="${esc(T?T.d:'')}"></div>
 <div class="fld full"><span class="lb">Para quién</span><div class="seg2"><label><input type="radio" name="vac_who" value="avail" checked><span>Todos menos los lesionados${inj.length?' ('+inj.length+')':''}</span></label><label><input type="radio" name="vac_who" value="all"><span>Todo el plantel</span></label></div><span class="hint">Los lesionados siguen con su rutina de readaptación.</span></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Crear el plan</button></div></form>`;showModal()}
function saveVacPlan(){const st=$('#vac_s').value||today();const pre=$('#vac_p').value;if(pre&&pre<=st){toast('La pretemporada tiene que empezar después de las vacaciones.');return}
 const who=(document.querySelector('input[name="vac_who"]:checked')||{}).value;const ids=S.players.filter(p=>who==='all'||!['Lesionado','Readaptación'].includes(availability(p.id)[0])).map(p=>p.id);const y=parse(st).getFullYear();
 const r={name:`Plan de vacaciones ${y}/${String(y+1).slice(2)}`,category:'Plan de vacaciones',duration:45,freq:3,target:'Todo el plantel',vac:true,vacStart:st,
  indications:'Tres partes de dos semanas: la que te toca aparece marcada. Después de cada entrenamiento cargá tu esfuerzo desde tu link (elegí «Otro, por mi cuenta», el RPE y los minutos). Si algo te duele, avisá. Descansá y comé ordenado: llegar bien es la mitad de la pretemporada.',
  phases:VAC_PH.map(([name,criteria])=>({name,criteria})),exercises:VAC_EX.map(([i,name,sets,reps,notes])=>({block:VAC_PH[i][0],name,sets,reps,load:'',rest:'',notes,video:'',img:''})),assigned:ids,by:me.uid,at:new Date().toISOString()};
 setDoc(doc(collection(db,'routines')),r).catch(err=>toast(errMsg(err)));if(pre)saveClub({preStart:pre});
 closeModal();toast(`Plan creado para ${ids.length} jugadores. En unos segundos aparece en su link.`);setTimeout(()=>{if(!$('#doc').hidden&&$('#docPage .cl-list'))openClose();openVacMsg()},400)}
function openVacMsg(){const vp=vacPlan();const T=preTarget();$('#mTitle').textContent='Mensaje al plantel';
 $('#mBody').innerHTML=`<div class="form">${waBox(`¡Gracias por la temporada! En su link personal ya tienen el plan de vacaciones: 6 semanas en tres partes, la que toca aparece marcada. Las primeras dos semanas son de descanso activo.${T?` Arrancamos la pretemporada el ${dayLong(T.d)}.`:''} Después de cada entrenamiento carguen el esfuerzo (RPE y minutos) en el mismo link. Cualquier molestia, avisen.`)}</div>`;showModal()}
/* informe de la temporada */
function seasonRange(){const st=seasonStart();const e=club.season&&club.season.end;return {st,en:e&&e<today()?e:today()}}
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function seasonData(){const {st,en}=seasonRange();const inR=d=>!!d&&d>=st&&d<=en;
 const ses=S.sessions.filter(s=>inR(s.date)&&s.date<=today());const done=ses.filter(s=>!s.cancel);const cx=ses.filter(s=>s.cancel);
 const attV=done.map(sessGroupPct).filter(x=>x!=null);const played=S.matches.filter(m=>inR(m.date)&&hasRes(m)).sort((a,b)=>a.date.localeCompare(b.date));
 const w=played.filter(m=>mRes(m)[0]==='G').length,dr=played.filter(m=>mRes(m)[0]==='E').length;const inj=S.injuries.filter(i=>inR(i.date)&&pl(i.player));const AV=availData(st,en);
 const wells=S.checkins.filter(c=>c.kind==='well'&&inR(c.date)&&pl(c.player));
 const months=[];for(let m=st.slice(0,7);m<=en.slice(0,7);){months.push(m);const [y,mm]=m.split('-').map(Number);m=mm===12?`${y+1}-01`:`${y}-${String(mm+1).padStart(2,'0')}`}
 const byM=months.map(mo=>{const S_=done.filter(s=>s.date.slice(0,7)===mo);const a=S_.map(sessGroupPct).filter(x=>x!=null);const W_=wells.filter(c=>c.date.slice(0,7)===mo);const P_=played.filter(m=>m.date.slice(0,7)===mo);return {mo,n:S_.length,att:a.length?Math.round(avg(a)*100):null,load:S_.reduce((x,s)=>x+(load(s)||0),0),well:W_.length?avg(W_.map(wellTotal)):null,inj:inj.filter(i=>i.date.slice(0,7)===mo).length,res:P_.map(m=>mRes(m)[0]).join('')}});
 const players=sortedPlayers().map(p=>{const a=attStats(p.id,done);const ms=pStats(p.id,played);const pi=inj.filter(i=>i.player===p.id);const av=(AV.rows.find(r=>r.p.id===p.id)||{}).c||{};const pw=wells.filter(c=>c.player===p.id);return {p,att:a.pct,ms,inj:pi.length,injD:pi.reduce((x,i)=>x+(injDays(i)||0),0),av:av.pct,well:pw.length?avg(pw.map(wellTotal)):null}});
 const tnames=[...new Set(S.tests.filter(t=>inR(t.date)).map(t=>t.test))];
 const tests=tnames.map(n=>{const by={};S.tests.filter(t=>t.test===n&&inR(t.date)&&isNum(t.value)&&pl(t.player)).sort((a,b)=>a.date.localeCompare(b.date)).forEach(t=>{(by[t.player]=by[t.player]||[]).push(+t.value)});const both=Object.values(by).filter(v=>v.length>1);if(both.length<3)return null;const low=tLow(n,(S.tests.find(t=>t.test===n)||{}).unit);const a=avg(both.map(v=>v[0])),b=avg(both.map(v=>v[v.length-1]));const better=both.filter(v=>low?v[v.length-1]<v[0]:v[v.length-1]>v[0]).length;return {n,a,b,low,better,k:both.length,unit:(S.tests.find(t=>t.test===n)||{}).unit||''}}).filter(Boolean);
 return {st,en,done,cx,att:attV.length?Math.round(avg(attV)*100):null,minutes:done.reduce((a,s)=>a+(sessDuration(s)||0),0),load:done.reduce((a,s)=>a+(load(s)||0),0),played,w,dr,l:played.length-w-dr,gf:played.reduce((a,m)=>a+ +m.gf,0),ga:played.reduce((a,m)=>a+ +m.ga,0),inj,injD:inj.reduce((a,i)=>a+(injDays(i)||0),0),AV,byM,players,tests,zones:injStatsData().zone.slice(0,5)}}
function openSeasonReport(){closeModal();const D=seasonData();const C=club.close||{};const name=(club.season&&club.season.name)||'Temporada '+D.st.slice(0,4)+(D.en.slice(0,4)!==D.st.slice(0,4)?'/'+D.en.slice(2,4):'');
 const kp=[['Sesiones',`${D.done.length}${D.cx.length?` (+${D.cx.length} suspendidas)`:''}`],['Horas de entrenamiento',D.minutes?String(Math.round(D.minutes/60)):'–'],['Asistencia promedio',D.att!=null?D.att+' %':'–'],['Partidos',D.played.length?`${D.played.length}: ${D.w} G · ${D.dr} E · ${D.l} P`:'–'],['Goles',D.played.length?`${D.gf} a favor · ${D.ga} en contra`:'–'],['Puntos',D.played.length?`${D.w*3+D.dr} de ${D.played.length*3} (${Math.round((D.w*3+D.dr)/(D.played.length*3)*100)} %)`:'–'],['Lesiones',`${D.inj.length} · ${D.injD} días de baja`],['Disponibilidad',D.AV.avg!=null?D.AV.avg+' %':'–']];
 const mxL=Math.max(...D.byM.map(x=>x.load),1);
 openDoc(sheetHead('Informe de temporada')+`<h1 class="sh-title">${esc(name)}</h1><p style="margin:0 0 10px" class="g-sub">Del ${fdy(D.st)} al ${fdy(D.en)} · ${S.players.length} jugadores en el plantel</p>
 <div class="sh-meta">${kp.map(k=>`<div><div class="k">${k[0]}</div><div class="v">${esc(k[1])}</div></div>`).join('')}</div>
 <div class="sh-sec"><h3>Mes por mes</h3><div class="tablewrap sh-table"><table><thead><tr><th>Mes</th><th class="r">Sesiones</th><th class="r">Asistencia</th><th>Carga del grupo</th><th class="r">Bienestar</th><th class="r">Lesiones</th><th>Partidos</th></tr></thead><tbody>${D.byM.map(x=>`<tr><td>${MONTHS[+x.mo.slice(5)-1]} ${x.mo.slice(2,4)}</td><td class="r num">${x.n||''}</td><td class="r num">${x.att!=null?x.att+' %':''}</td><td><span class="sr-bar"><i style="width:${Math.round(x.load/mxL*100)}%"></i></span> <span class="num g-sub">${x.load?x.load.toLocaleString('es-AR'):''}</span></td><td class="r num">${x.well!=null?nf1(x.well):''}</td><td class="r num">${x.inj||''}</td><td class="racha">${x.res.split('').map(r=>`<span class="rs ${{G:'ok',E:'amber',P:'warn'}[r]}">${r}</span>`).join('')}</td></tr>`).join('')}</tbody></table></div><p class="g-note">Carga del grupo: RPE × minutos de las sesiones con RPE cargado. Bienestar: promedio sobre 20.</p></div>
 <div class="sh-sec"><h3>Jugadores</h3><div class="tablewrap sh-table"><table><thead><tr><th>Jugador</th><th class="r">Asistencia</th><th class="r">PJ</th><th class="r">Min</th><th class="r">Goles</th><th class="r">Disponible</th><th class="r">Lesiones</th><th class="r">Bienestar</th></tr></thead><tbody>${D.players.map(r=>`<tr><td><button class="linkbtn" type="button" data-act="pseason" data-id="${r.p.id}">${esc(r.p.name)}</button></td><td class="r num">${r.att!=null?r.att+' %':''}</td><td class="r num">${r.ms.pj||''}</td><td class="r num">${r.ms.min||''}</td><td class="r num">${r.ms.g||''}</td><td class="r num">${r.av!=null?r.av+' %':''}</td><td class="r num">${r.inj?r.inj+' · '+r.injD+' d':''}</td><td class="r num">${r.well!=null?nf1(r.well):''}</td></tr>`).join('')}</tbody></table></div></div>
 ${D.tests.length?`<div class="sh-sec"><h3>Tests: primera contra última evaluación</h3><div class="tablewrap sh-table"><table><thead><tr><th>Prueba</th><th class="r">Promedio al inicio</th><th class="r">Promedio al final</th><th class="r">Mejoraron</th></tr></thead><tbody>${D.tests.map(x=>`<tr><td>${esc(x.n)}</td><td class="r num">${nf(x.a)} ${esc(x.unit)}</td><td class="r num">${nf(x.b)} ${esc(x.unit)} ${deltaHTML(x.b,x.a,x.low)}</td><td class="r num">${x.better} de ${x.k}</td></tr>`).join('')}</tbody></table></div></div>`:''}
 ${D.inj.length?`<div class="sh-sec"><h3>Lesiones por zona</h3><div class="mini">${D.zones.map(z=>`<div><span>${esc(z[0])}</span><span class="num">${z[1].n} · ${z[1].d} días</span></div>`).join('')}</div></div>`:''}
 <div class="sh-sec"><h3>Conclusiones del cuerpo técnico <button class="btn ghost sm noprint" type="button" data-act="cnotes">${C.notes?'Editar':'+ Escribir'}</button></h3>${C.notes?`<div style="white-space:pre-wrap">${esc(C.notes)}</div>`:'<p class="g-sub" style="margin:0">Qué salió bien, qué cambiar y qué objetivos tiene la próxima temporada.</p>'}</div>`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn" type="button" data-act="ptalks">Informes por jugador</button><button class="btn" type="button" data-act="sxls">Excel</button><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`)}
function seasonXls(){const D=seasonData();const q=v=>{const x=String(v??'');return /[;"\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x};
 const rows=[['Jugador','Puesto','Asistencia %','PJ','Titular','Minutos','Goles','Asistencias','Amarillas','Rojas','Disponibilidad %','Lesiones','Días de baja','Bienestar promedio'],...D.players.map(r=>[r.p.name,r.p.position||'',r.att??'',r.ms.pj,r.ms.tit,r.ms.min,r.ms.g,r.ms.a,r.ms.y,r.ms.rd,r.av??'',r.inj,r.injD,r.well!=null?nf1(r.well):''])];
 const csv='﻿'+rows.map(r=>r.map(q).join(';')).join('\r\n');try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`temporada-${D.st}-a-${D.en}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}catch(_){toast('No se pudo descargar el archivo.')}}
function openClosingNotes(){const C=club.close||{};$('#mTitle').textContent='Conclusiones de la temporada';$('#mBody').innerHTML=`<form class="form" id="cnFrm" novalidate><div class="fld full"><label for="cn_txt">Qué salió bien, qué cambiar, objetivos para la próxima</label><textarea id="cn_txt" rows="10">${esc(C.notes||'')}</textarea></div><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;showModal()}
function openTalks(){const vp=vacPlan();$('#mTitle').textContent='Informes por jugador';
 $('#mBody').innerHTML=`<p style="margin:0">Cada informe se puede descargar en PDF para la charla y mandar un resumen por WhatsApp.</p><div class="list">${sortedPlayers().map(p=>`<div class="row r-std"><div class="main"><div class="t">${esc(p.name)}</div><div class="m"><span>${esc(p.position||'')}</span>${vp&&(vp.assigned||[]).includes(p.id)?'<span>Tiene plan de vacaciones</span>':''}</div></div><div class="acts"><button class="btn sm" type="button" data-act="pseason" data-id="${p.id}">Ver informe</button></div></div>`).join('')}</div>`;showModal()}
function playerSeasonData(pid){const D=seasonData();const r=D.players.find(x=>x.p.id===pid);const {st,en}=D;const inR=d=>!!d&&d>=st&&d<=en;
 const tests=[...new Set(S.tests.filter(t=>t.player===pid&&inR(t.date)).map(t=>t.test))].map(n=>{const ser=S.tests.filter(t=>t.player===pid&&t.test===n&&inR(t.date)&&isNum(t.value)).sort((a,b)=>a.date.localeCompare(b.date));return ser.length?{n,a:+ser[0].value,b:+ser[ser.length-1].value,k:ser.length,unit:ser[0].unit||'',low:tLow(n,ser[0].unit),last:ser[ser.length-1]}:null}).filter(Boolean);
 const L=loadItems(pid).filter(c=>inR(c.date));const wk=Math.max(1,Math.round(daysBetween(st,en)/7));
 return {D,r,tests,loadWk:L.length?Math.round(L.reduce((a,c)=>a+c.rpe*c.minutes,0)/wk):null,inj:D.inj.filter(i=>i.player===pid)}}
function openPlayerSeason(pid){const p=pl(pid);if(!p)return;closeModal();const X=playerSeasonData(pid);const r=X.r||{ms:{}};const vp=vacPlan();
 const kp=[['Asistencia',r.att!=null?r.att+' %':'–'],['Partidos',r.ms.pj?`${r.ms.pj} (${r.ms.tit} de titular)`:'–'],['Minutos',r.ms.min?String(r.ms.min):'–'],['Goles y asistencias',r.ms.pj?`${r.ms.g} · ${r.ms.a}`:'–'],['Tarjetas',r.ms.y||r.ms.rd?`${r.ms.y} amarillas${r.ms.rd?' · '+r.ms.rd+' rojas':''}`:''],['Disponibilidad',r.av!=null?r.av+' %':'–'],['Lesiones',X.inj.length?`${X.inj.length} · ${r.injD} días`:'Ninguna'],['Bienestar promedio',r.well!=null?nf1(r.well)+' de 20':'–']].filter(x=>x[1]);
 const txt=`Hola ${String(p.name||'').trim().split(/\s+/)[0]}! Tu resumen de la temporada: asistencia ${r.att!=null?r.att+' %':'sin datos'}${r.ms.pj?`, ${r.ms.pj} partidos (${r.ms.min} minutos)${r.ms.g?`, ${r.ms.g} gol${r.ms.g>1?'es':''}`:''}`:''}${r.av!=null?`, disponible el ${r.av} % de los partidos`:''}.${vp&&(vp.assigned||[]).includes(pid)?' En tu link tenés el plan de vacaciones'+(p.linkId?': '+playerUrl(p.linkId):'.'):''} ¡Gracias por el año!`;
 openDoc(sheetHead('Informe de temporada del jugador')+`<h1 class="sh-title">${esc(p.name)}</h1><p class="g-sub" style="margin:0 0 10px">${esc([p.position,isNum(p.number)?'Dorsal '+p.number:''].filter(Boolean).join(' · '))} · del ${fdy(X.D.st)} al ${fdy(X.D.en)}</p>
 <div class="sh-meta">${kp.map(k=>`<div><div class="k">${k[0]}</div><div class="v">${esc(k[1])}</div></div>`).join('')}</div>
 ${X.tests.length?`<div class="sh-sec"><h3>Tests de la temporada</h3><div class="tablewrap sh-table"><table><thead><tr><th>Prueba</th><th class="r">Primera</th><th class="r">Última</th><th class="r">Cambio</th><th>Nivel</th></tr></thead><tbody>${X.tests.map(t=>`<tr><td>${esc(t.n)}</td><td class="r num">${nf(t.a)} ${esc(t.unit)}</td><td class="r num">${nf(t.b)} ${esc(t.unit)}</td><td class="r">${t.k>1?deltaHTML(t.b,t.a,t.low):''}</td><td>${bandPill(t.n,t.b)}</td></tr>`).join('')}</tbody></table></div></div>`:''}
 ${profileData(pid).length?`<div class="sh-sec"><h3>Respecto del plantel</h3>${profileHTML(pid)}</div>`:''}
 ${X.inj.length?`<div class="sh-sec"><h3>Lesiones</h3><ul class="sh-rut">${X.inj.map(i=>`<li>${fdy(i.date)} · ${esc([i.zone,i.side,i.kind].filter(Boolean).join(' '))} · ${injDays(i)} días</li>`).join('')}</ul></div>`:''}
 ${X.loadWk?`<p style="font-size:14px;margin:0 0 10px">Carga semanal promedio: <b class="num">${X.loadWk.toLocaleString('es-AR')}</b> (RPE × minutos que cargó).</p>`:''}
 <div class="sh-sec"><h3>Para la charla</h3><div class="sr-lines"><div>Lo mejor de la temporada:</div><div>Para mejorar:</div><div>Objetivo para la pretemporada:</div></div></div>
 ${vp&&(vp.assigned||[]).includes(pid)?`<p style="font-size:14px">Plan de vacaciones: <b>${esc(vp.name)}</b>. Lo tiene en su link personal.</p>`:''}`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><a class="btn" href="https://wa.me/${waPhone(p.phone)}?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">WhatsApp</a><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`)}

/* ====================================================================
   Espacios del club
   ==================================================================== */
const clubSpaces=()=>(Array.isArray(club.spaces)?club.spaces:[]).filter(x=>x&&x.name);
function spaceNames(){const L=clubSpaces().map(x=>x.name);try{let dl=document.getElementById('dl_spaces');if(!dl){dl=document.createElement('datalist');dl.id='dl_spaces';document.body.appendChild(dl)}const html=L.map(o=>`<option value="${esc(o)}">`).join('');if(dl.innerHTML!==html)dl.innerHTML=html}catch(_){}return L}
function clubSpace(v){const t=noAcc(String(v||'')).trim();if(!t)return null;const L=clubSpaces();return L.find(x=>noAcc(x.name)===t)||L.find(x=>t.includes(noAcc(x.name)))||null}
function openSpaces(){const L=clubSpaces();const row=(x={})=>`<div class="sp-row" data-sp><input data-k="name" placeholder="Nombre (ej: Cancha 1)" value="${esc(x.name||'')}"><input data-k="where" placeholder="Dónde" value="${esc(x.where||'')}"><input data-k="use" placeholder="Para qué se usa" value="${esc(x.use||'')}"><input data-k="size" placeholder="Medidas (100x70)" value="${esc(x.size||'')}"><button type="button" class="btn ghost sm danger" data-act="sprow" aria-label="Quitar">✕</button></div>`;
 $('#mTitle').textContent='Espacios del club';
 $('#mBody').innerHTML=`<form class="form" id="spFrm" novalidate><p class="full g-sub" style="margin:0">Las medidas van en metros, largo por ancho (por ejemplo 100x70). Con eso, cuando en una tarea elegís el espacio, la app calcula los m² por jugador.</p><div class="full sp-list" id="spList">${(L.length?L:[{}]).map(row).join('')}</div><div class="full"><button type="button" class="btn sm" data-act="spadd">+ Agregar espacio</button></div><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;
 $('#spList').dataset.tpl=row();showModal()}
function saveSpaces(){const L=[...document.querySelectorAll('[data-sp]')].map(r=>{const o={};r.querySelectorAll('[data-k]').forEach(i=>o[i.dataset.k]=i.value.trim().slice(0,80));return o}).filter(x=>x.name);saveClub({spaces:L},'Espacios guardados');closeModal();render()}

/* ====================================================================
   Mapa del plantel: quién juega en cada puesto la temporada que viene
   ==================================================================== */
const SMST=[['sigue','Sigue','Cuenta para el año que viene','#16A34A'],['duda','En duda','Hay que hablar con él','#EA580C'],['inc','Incorporación','Llega o lo querés sumar','#CA8A04'],['va','Se va','O sube de categoría','#94A3B8']];
const smSt=k=>SMST.find(x=>x[0]===k)||['','Sin definir','Todavía no decidiste','#CBD5E1'];
const SM_ROLE={ARQ:'Arquero',LI:'Lateral izquierdo',LD:'Lateral derecho',DFC:'Defensor central',CAR:'Carrilero',MC:'Volante central',MI:'Volante por izquierda',MD:'Volante por derecha',MP:'Enganche',EI:'Extremo izquierdo',ED:'Extremo derecho',DC:'Delantero centro'};
function smGet(){const all=club.squadMaps||{};const m=all[sq()]||{};return {f:FORMS[m.f]?m.f:'4-4-2',slots:Array.isArray(m.slots)?m.slots.map(x=>Array.isArray(x&&x.p)?x.p.slice():[]):[],st:{...(m.st||{})},inc:Array.isArray(m.inc)?m.inc.map(x=>({...x})):[],at:m.at||''}}
function smSave(M,msg){const all={...(club.squadMaps||{})};all[sq()]={f:M.f,slots:M.slots.map(x=>({p:x.filter(Boolean)})),st:M.st,inc:M.inc,at:new Date().toISOString()};saveClub({squadMaps:all},msg);club.squadMaps=all}
const smIsInc=id=>String(id).startsWith('n_');
function smName(M,id){if(smIsInc(id)){const x=M.inc.find(i=>i.id===id);return x?x.name:''}const p=pl(id);return p?p.name:''}
function smStOf(M,id){return smIsInc(id)?'inc':(M.st[id]||'')}
function smValid(M){const F=FORMS[M.f];while(M.slots.length<F.length)M.slots.push([]);M.slots=M.slots.slice(0,F.length).map(s=>s.filter(id=>smIsInc(id)?M.inc.some(i=>i.id===id):!!pl(id)&&!pl(id).baja));const seen=new Set();M.slots=M.slots.map(s=>s.filter(id=>!seen.has(id)&&seen.add(id)));return M}
// datos de la temporada para cada jugador
function smData(){const st=seasonStart(),t=today();const ses=S.sessions.filter(s=>!s.cancel&&s.date>=st&&s.date<=t);const ms=S.matches.filter(m=>m.date>=st&&m.date<=t);const out={};
 S.players.forEach(p=>{const a=attStats(p.id,ses);const ps=pStats(p.id,ms);const conv=ms.filter(m=>Array.isArray(m.squad)&&m.squad.includes(p.id)).length;out[p.id]={att:a.pct,n:a.n,min:ps.min,pj:ps.pj,conv,nm:ms.length}});return out}
function smHoles(M){const F=FORMS[M.f];return F.map((s,i)=>{const ids=M.slots[i]||[];const alive=ids.filter(id=>smStOf(M,id)!=='va');const sure=ids.filter(id=>['sigue','inc'].includes(smStOf(M,id)));return {i,lab:s[2],n:alive.length,sure:sure.length,lv:alive.length<2?'hole':sure.length<2?'risk':''}})}
function smAuto(M){const F=FORMS[M.f];const placed=new Set(M.slots.flat());const cands=[...S.players.filter(p=>!placed.has(p.id)&&p.position).map(p=>({id:p.id,pos:p.position})),...M.inc.filter(i=>!placed.has(i.id)&&i.pos).map(i=>({id:i.id,pos:i.pos}))];let n=0;
 cands.forEach(c=>{const opts=F.map((s,i)=>i).filter(i=>(ROLE_POS[F[i][2]]||[]).includes(c.pos));if(!opts.length)return;const i=opts.sort((a,b)=>M.slots[a].length-M.slots[b].length)[0];M.slots[i].push(c.id);n++});return n}
function smRemap(M,nf){const old=FORMS[M.f],F=FORMS[nf];const keep=M.slots.map(x=>x.slice());const ns=F.map(()=>[]);const used=new Set();
 F.forEach((s,i)=>{const j=old.findIndex((o,k)=>o[2]===s[2]&&!used.has(k));if(j>=0){ns[i]=keep[j];used.add(j)}});
 keep.forEach((ids,k)=>{if(used.has(k)||!ids.length)return;const W_=ROLE_POS[old[k][2]]||[];const by=f=>F.map((s,i)=>i).filter(i=>f(ROLE_POS[F[i][2]]||[]));let c=by(R=>R.includes(W_[0]));if(!c.length)c=by(R=>R.some(r=>W_.includes(r)));if(!c.length)c=[0];const i=c.sort((a,b)=>ns[a].length-ns[b].length)[0];ns[i].push(...ids)});
 M.f=nf;M.slots=ns}
function smSVG(M,D,exp){const F=FORMS[M.f];const H_=smHoles(M);const top=exp?14:0,bot=exp?9:0;const W=70,H=107+top+bot;
 const boxes=F.map((s,i)=>{const ids=(M.slots[i]||[]).slice(0,4);const h=3.6+Math.max(1,ids.length)*2.8;const w=15.6;const x=Math.max(0,Math.min(68-w,s[0]-w/2)),y=Math.max(0.5,Math.min(105-h,s[1]-h/2));const hv=H_[i].lv;
  const rows=ids.length?ids.map((id,k)=>{const c=smSt(smStOf(M,id))[3];const d=D[id];const warn=k===0&&!smIsInc(id)&&d&&d.att!=null&&d.n>=8&&d.att<50;return `<circle cx="${x+1.5}" cy="${y+4.4+k*2.8}" r="0.75" fill="${c}"/><text x="${x+2.8}" y="${y+5.1+k*2.8}" font-size="1.95" fill="${smStOf(M,id)==='va'?'#94A3B8':'#fff'}" ${smStOf(M,id)==='va'?'opacity=".75"':''} font-weight="${k===0?700:400}">${esc(shortName(smName(M,id)))}${warn?' !':''}</text>`}).join(''):`<text x="${x+w/2}" y="${y+5.2}" font-size="1.9" fill="#FCA5A5" text-anchor="middle">Vacío</text>`;
  return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" fill="rgba(10,20,14,.82)" stroke="${hv==='hole'?'#EF4444':hv==='risk'?'#F59E0B':'rgba(255,255,255,.35)'}" stroke-width="${hv?0.55:0.25}"/><text x="${x+1}" y="${y+2.3}" font-size="1.7" font-weight="700" fill="${hv==='hole'?'#FCA5A5':'#9CC7A8'}">${esc(s[2])}${hv==='hole'?(H_[i].n?' · 1 SOLO':' · NADIE'):''}</text>${rows}</g>`}).join('');
 const head=exp?`<rect x="-1" y="-1" width="${W}" height="${top+1}" fill="#163C84"/><text x="1.5" y="5.6" font-size="3.6" font-weight="700" fill="#fff">Mapa del plantel</text><text x="1.5" y="10.6" font-size="2.3" fill="rgba(255,255,255,.85)">${esc([club.short||club.name||'',smSeasonLabel(),M.f].filter(Boolean).join(' · '))}</text>`:'';
 const leg=exp?`<g transform="translate(0,${top+107})">${SMST.map((s,i)=>`<circle cx="${2+i*17}" cy="4" r="0.9" fill="${s[3]}"/><text x="${3.4+i*17}" y="4.8" font-size="2.2" fill="#1f2937">${s[1]}</text>`).join('')}</g>`:'';
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${W} ${H}" ${exp?`width="${W*14}" height="${H*14}"`:'class="sm-svg"'} font-family="Arial,Helvetica,sans-serif">${exp?`<rect x="-1" y="-1" width="${W}" height="${H}" fill="#fff"/>`:''}${head}<g transform="translate(0,${top})"><rect x="-1" y="-1" width="${W}" height="107" fill="#2F7D42"/><g transform="translate(68,0) rotate(90)">${pitchLines('full',105,68)}</g>${boxes}</g>${leg}</svg>`}
const smSeasonLabel=()=>{const T=preTarget();const y=T?T.d.slice(0,4):String(new Date().getFullYear()+1);return 'Temporada '+y};
function smDataTxt(d){if(!d)return '';const a=[];if(d.att!=null)a.push(`asist. ${d.att} %`);if(d.min)a.push(`${d.min} min`);else if(d.nm)a.push(`conv. ${d.conv}/${d.nm}`);return a.join(' · ')}
function openSquadMap(keepScroll){closeModal();const M=smValid(smGet());const D=smData();const F=FORMS[M.f];const H_=smHoles(M);const placed=new Set(M.slots.flat());
 const ids=[...S.players.map(p=>p.id),...M.inc.map(i=>i.id)];const cnt=k=>ids.filter(id=>smStOf(M,id)===k).length;
 const holes=H_.filter(h=>h.lv==='hole'),risk=H_.filter(h=>h.lv==='risk');
 const lowTit=F.map((s,i)=>{const id=(M.slots[i]||[])[0];const d=id&&D[id];return d&&d.n>=8&&d.att!=null&&d.att<50?`<b>${esc(smName(M,id))}</b> figura primero en ${s[2]} y entrenó el ${d.att} %`:''}).filter(Boolean);
 const unplaced=ids.filter(id=>!placed.has(id)).sort((a,b)=>smName(M,a).localeCompare(smName(M,b)));
 const stSel=id=>smIsInc(id)?`<span class="pill" style="background:#FEF3C7;color:#92400E">Incorporación</span>`:`<select class="sm-st" data-smst="${id}" aria-label="Estado de ${esc(smName(M,id))}"><option value="">Sin definir</option>${SMST.filter(s=>s[0]!=='inc').map(s=>`<option value="${s[0]}" ${M.st[id]===s[0]?'selected':''}>${s[1]}</option>`).join('')}</select>`;
 const person=(id,i,k,len)=>{const d=D[id];const c=smSt(smStOf(M,id))[3];const inc=smIsInc(id)?M.inc.find(x=>x.id===id):null;return `<div class="sm-p"><i class="sm-dot" style="background:${c}"></i><span class="sm-n"><b>${esc(smName(M,id))}</b>${k===0?' <span class="g-sub">titular</span>':''}<span class="g-sub sm-d">${inc?esc([inc.pos,inc.note].filter(Boolean).join(' · ')):esc(smDataTxt(d))}${k===0&&d&&d.n>=8&&d.att!=null&&d.att<50?' · <b style="color:var(--warn)">vino a menos de la mitad</b>':''}</span></span>${stSel(id)}<span class="sm-b"><button type="button" class="btn ghost sm" data-act="smup" data-s="${i}" data-p="${id}" ${k===0?'disabled':''} aria-label="Subir">↑</button><button type="button" class="btn ghost sm" data-act="smdown" data-s="${i}" data-p="${id}" ${k===len-1?'disabled':''} aria-label="Bajar">↓</button><button type="button" class="btn ghost sm" data-act="smrm" data-s="${i}" data-p="${id}" aria-label="Sacar del puesto">✕</button></span></div>`};
 const addSel=i=>`<select class="sm-add" data-smadd="${i}" aria-label="Agregar en ${F[i][2]}"><option value="">+ Agregar…</option>${unplaced.length?`<optgroup label="Sin ubicar">${unplaced.map(id=>`<option value="${id}">${esc(smName(M,id))}${!smIsInc(id)&&pl(id).position?' · '+esc(pl(id).position):''}</option>`).join('')}</optgroup>`:''}<optgroup label="Ya ubicados (lo cambia de puesto)">${ids.filter(id=>placed.has(id)&&!(M.slots[i]||[]).includes(id)).sort((a,b)=>smName(M,a).localeCompare(smName(M,b))).map(id=>`<option value="${id}">${esc(smName(M,id))}</option>`).join('')}</optgroup></select>`;
 const sc=keepScroll?$('#doc').scrollTop:0;
 openDoc(sheetHead('Mapa del plantel')+`<h1 class="sh-title">Mapa del plantel · ${esc(smSeasonLabel())}</h1><p class="g-sub" style="margin:0 0 10px">Quién juega en cada puesto el año que viene, qué decisión hay con cada uno y qué puestos hay que reforzar.${M.at?' Última modificación: '+fdy(M.at.slice(0,10))+'.':''}</p>
 <div class="sm-ctl noprint"><div class="fld"><label for="smF">Sistema</label><select id="smF">${Object.keys(FORMS).map(k=>`<option ${k===M.f?'selected':''}>${k}</option>`).join('')}</select></div><button class="btn sm" type="button" data-act="smauto">Ubicar según la posición de cada uno</button><button class="btn sm" type="button" data-act="sminc">+ Incorporación</button></div>
 <div class="sh-meta">${SMST.map(s=>`<div><div class="k"><i class="sm-dot" style="background:${s[3]}"></i> ${s[1]}</div><div class="v">${cnt(s[0])}</div></div>`).join('')}<div><div class="k">Sin definir</div><div class="v">${ids.filter(id=>!smStOf(M,id)).length}</div></div><div><div class="k">Puestos flojos</div><div class="v" style="color:${holes.length?'var(--warn)':'inherit'}">${holes.length}</div></div><div><div class="k">Puestos con dudas</div><div class="v">${risk.length}</div></div></div>
 ${holes.length?`<div class="banner">Puestos con menos de dos nombres: ${holes.map(h=>`<b>${h.lab}</b>${h.n?'':' (nadie)'}`).join(', ')}. Es lo primero a resolver para el año que viene.</div>`:''}
 ${risk.length?`<p style="margin:6px 0;font-size:14px">Con dudas: ${risk.map(h=>`<b>${h.lab}</b>`).join(', ')} tienen dos nombres o más, pero no dos confirmados.</p>`:''}
 ${lowTit.length?`<p style="margin:6px 0;font-size:14px;color:var(--warn)">${lowTit.join(' · ')}.</p>`:''}
 <div class="sm-wrap"><div class="sm-pitch">${smSVG(M,D)}</div><div class="sm-legend">${SMST.map(s=>`<span><i class="sm-dot" style="background:${s[3]}"></i><b>${s[1]}</b> <span class="g-sub">${s[2]}</span></span>`).join('')}<span><i class="sm-dot" style="background:#CBD5E1"></i><b>Sin definir</b></span><span class="g-sub">Borde rojo: menos de dos nombres. Amarillo: con dudas. "!" titular que entrenó menos de la mitad.</span></div></div>
 <div class="sh-sec"><h3>Por puesto</h3><div class="sm-slots">${F.map((s,i)=>{const L=M.slots[i]||[];const hv=H_[i].lv;return `<div class="sm-slot ${hv}"><div class="sm-sh"><b>${s[2]}</b> <span class="g-sub">${SM_ROLE[s[2]]||''}</span>${hv==='hole'?' <span class="pill warn">'+(L.length?'1 solo nombre':'Vacío')+'</span>':hv==='risk'?' <span class="pill amber">Con dudas</span>':''}</div>${L.map((id,k)=>person(id,i,k,L.length)).join('')}<div class="noprint" style="margin-top:4px">${addSel(i)}</div></div>`}).join('')}</div></div>
 ${unplaced.length?`<div class="sh-sec"><h3>Sin ubicar · ${unplaced.length}</h3><p class="g-sub noprint" style="margin:0 0 6px">${S.players.some(p=>!p.position)?'Los que no tienen posición cargada no se ubican solos: elegí el puesto acá o cargales la posición en su ficha.':'Elegí el puesto de cada uno.'}</p><div class="sm-un">${unplaced.map(id=>`<div class="sm-p"><i class="sm-dot" style="background:${smSt(smStOf(M,id))[3]}"></i><span class="sm-n"><b>${esc(smName(M,id))}</b><span class="g-sub sm-d">${smIsInc(id)?esc((M.inc.find(x=>x.id===id)||{}).pos||''):esc(smDataTxt(D[id]))}</span></span>${stSel(id)}<select class="sm-add noprint" data-smput="${id}" aria-label="Puesto"><option value="">Ubicar en…</option>${F.map((s,i)=>`<option value="${i}">${s[2]} · ${SM_ROLE[s[2]]||''}</option>`).join('')}</select>${smIsInc(id)?`<button type="button" class="btn ghost sm noprint" data-act="smincdel" data-p="${id}">Borrar</button>`:''}</div>`).join('')}</div></div>`:''}`,
 `<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn" type="button" data-act="smimg">Imagen para el cuerpo técnico</button><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`);
 if(sc)$('#doc').scrollTop=sc}
function smDo(fn,msg){const M=smValid(smGet());if(fn(M)===false)return;smValid(M);smSave(M,msg);openSquadMap(true)}
function smImage(){const M=smValid(smGet());const D=smData();const W=70,H=107+14+9;shareImage(smSVG(M,D,true),W*14,H*14,'mapa-del-plantel.jpg','Mapa del plantel')}
function openSmInc(){$('#mTitle').textContent='Incorporación';$('#mBody').innerHTML=`<form class="form" id="smIncFrm" novalidate><div class="fld"><label for="smi_n">Nombre</label><input id="smi_n" maxlength="60" required placeholder="Jugador que llega o que querés sumar"></div><div class="fld"><label for="smi_p">Posición</label><select id="smi_p"><option value="">—</option>${POS.map(p=>`<option>${p}</option>`).join('')}</select></div><div class="fld full"><label for="smi_x">Nota</label><input id="smi_x" maxlength="120" placeholder="Opcional: de dónde viene, quién lo recomendó…"></div><p class="full g-sub" style="margin:0">Queda solo en el mapa. Si se confirma, lo cargás después en Plantel.</p><div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Agregar</button></div></form>`;showModal();setTimeout(()=>$('#smi_n').focus(),50)}
function saveSmInc(){const name=$('#smi_n').value.trim();if(!name){toast('Escribí el nombre.');return}const pos=$('#smi_p').value;const note=$('#smi_x').value.trim();closeModal();
 smDo(M=>{const id='n_'+randId(10);M.inc.push({id,name:name.slice(0,60),pos,note:note.slice(0,120)});const F=FORMS[M.f];const opts=F.map((s,i)=>i).filter(i=>(ROLE_POS[F[i][2]]||[]).includes(pos));if(opts.length){const i=opts.sort((a,b)=>M.slots[a].length-M.slots[b].length)[0];M.slots[i].push(id)}},'Incorporación agregada')}


/* ====================================================================
   Diciembre 15: test en vivo, goles, grilla de partidos, conceptos,
   protocolos ante dolor, sanciones, semana en grilla y calendario
   ==================================================================== */
const mmss2=s=>{s=Math.max(0,Math.round(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};

/* ---------- 1. Test en vivo: 30-15 IFT y 1000 m ---------- */
let LV=null,LVctx=null,LVwake=null;
// Sonido fuerte: osciladores cuadrados con compresor (sube el volumen percibido sin saturar)
function lvAudio(){if(!LVctx){LVctx=new (window.AudioContext||window.webkitAudioContext)();try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch(_){}
 const c=LVctx.createDynamicsCompressor();c.threshold.value=-24;c.knee.value=4;c.ratio.value=10;c.attack.value=.002;c.release.value=.12;const m=LVctx.createGain();m.gain.value=1;c.connect(m);m.connect(LVctx.destination);LVctx._out=c}
 try{LVctx.state==='suspended'&&LVctx.resume()}catch(_){}return LVctx}
function lvTone(f,d,at=0,v=.95){try{const c=lvAudio();const t=c.currentTime+at;[1,1.006].forEach(x=>{const o=c.createOscillator(),g=c.createGain();o.type='square';o.frequency.setValueAtTime(f*x,t);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(v,t+.006);g.gain.setValueAtTime(v,t+Math.max(.01,d-.03));g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(c._out);o.start(t);o.stop(t+d+.02)})}catch(_){}}
const SND={
 part:()=>lvTone(2300,.16),                                       // pitido parcial: cada 20 m
 go:()=>lvTone(1600,.75),                                         // largada de la etapa
 end:()=>{lvTone(1900,.13);lvTone(1400,.13,.17);lvTone(800,.7,.34)}, // fin de los 30 s: pi-pi-piiii descendente
 cd:()=>lvTone(1100,.11),                                         // cuenta 3-2-1
 hit:()=>lvTone(520,.07,0,.4)};
const kmhTxt=v=>`${Math.floor(v)}${v%1?' coma cinco':''} kilómetros por hora`;
function lvSay(txt,force){if(!(force||(LV&&LV.voice))||!window.speechSynthesis)return;try{const u=new SpeechSynthesisUtterance(txt);u.lang='es-AR';const vs=speechSynthesis.getVoices();const v=vs.find(x=>/^es[-_]AR/i.test(x.lang))||vs.find(x=>/^es[-_](419|US|MX)/i.test(x.lang))||vs.find(x=>/^es/i.test(x.lang));if(v)u.voice=v;u.rate=1.05;u.volume=1;speechSynthesis.cancel();speechSynthesis.speak(u)}catch(_){}}
function lvTest(){SND.part();setTimeout(SND.part,450);setTimeout(SND.end,1000);setTimeout(()=>lvSay('Etapa uno. '+kmhTxt(+($('#lv_s')||{}).value||8),$('#lv_v')?$('#lv_v').checked:true),2300);setTimeout(SND.go,5200)}
function openLiveSetup(){closeModal();const ps=sortedPlayers();const inj=new Set(ps.filter(p=>['Lesionado','Readaptación'].includes(availability(p.id)[0])).map(p=>p.id));
 $('#mTitle').textContent='Tomar un test en vivo';
 $('#mBody').innerHTML=`<form class="form" id="lvFrm" novalidate><div class="fld full"><span class="lb">Test</span><div class="seg2"><label><input type="radio" name="lv_t" value="ift" checked><span>30-15 IFT</span></label><label><input type="radio" name="lv_t" value="1000"><span>Test de 1000 m</span></label></div><span class="hint">30-15: la app hace los pitidos (40 m ida y vuelta, 30 s corriendo y 15 s de pausa, arranca a 8 km/h y sube 0,5 por etapa). Protocolo de Buchheit: el jugador queda afuera cuando no llega a la zona de 3 m tres veces seguidas y su resultado es la velocidad de la última etapa completa. 1000 m: cronómetro para todos y tocás a cada uno cuando llega.</span></div>
 <div class="fld"><label for="lv_d">Fecha</label><input id="lv_d" type="date" value="${today()}"></div><div class="fld"><label for="lv_s">Velocidad inicial (30-15)</label><select id="lv_s">${[8,8.5,9,9.5,10,10.5,11,12].map(v=>`<option value="${v}" ${v===8?'selected':''}>${nf(v)} km/h</option>`).join('')}</select></div>
 <div class="fld full"><span class="lb">Jugadores <button type="button" class="linkbtn" data-act="lvall">todos</button> · <button type="button" class="linkbtn" data-act="lvnone">ninguno</button></span><div class="lv-pick">${ps.map(p=>`<label class="chk"><input type="checkbox" name="lv_p" value="${p.id}" ${inj.has(p.id)?'':'checked'}> ${esc(p.name)}${inj.has(p.id)?' <span class="g-sub">(lesionado)</span>':''}</label>`).join('')}</div></div>
 <div class="fld full"><label class="chk"><input type="checkbox" id="lv_v" checked> Voz que anuncia la etapa y la velocidad</label><span class="hint">Volumen del celu al máximo y, en iPhone, sin modo silencio. Para un grupo grande conviene un parlante bluetooth. Probalo antes de empezar.</span><div><button type="button" class="btn sm" data-act="lvtest">Probar sonido</button></div></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Empezar</button></div></form>`;showModal();try{window.speechSynthesis&&speechSynthesis.getVoices()}catch(_){}}
function lvStart(){const kind=(document.querySelector('input[name=lv_t]:checked')||{}).value||'ift';const ids=[...document.querySelectorAll('input[name=lv_p]:checked')].map(i=>i.value);if(!ids.length){toast('Elegí al menos un jugador.');return}
 LV={kind,date:$('#lv_d').value||today(),v0:+$('#lv_s').value||8,voice:$('#lv_v')?$('#lv_v').checked:true,ids,res:{},on:false,started:false,t0:0,acc:0,timer:0,lastBeep:0,key:'',cdk:'',said:'',order:[]};closeModal();lvAudio();
 try{navigator.wakeLock&&navigator.wakeLock.request('screen').then(w=>LVwake=w).catch(()=>{})}catch(_){}
 let ov=$('#live');if(!ov){ov=document.createElement('div');ov.id='live';ov.setAttribute('role','dialog');ov.setAttribute('aria-label','Test en vivo');document.body.appendChild(ov)}ov.hidden=false;lvRender()}
// 30-15: etapa, fase y tiempo dentro de la fase para un tiempo t (s). t negativo = cuenta previa.
function iftAt(t){if(t<0)return {prep:true,st:1,run:false,r:0,left:-t};const per=45;const st=Math.floor(t/per)+1;const r=t-(st-1)*per;return {st,run:r<30,r,left:r<30?30-r:45-r}}
const iftV=st=>LV.v0+(st-1)*0.5;
function lvElapsed(){return LV.on?(performance.now()-LV.t0)/1000+LV.acc:LV.acc}
function lvTick(){if(!LV||!LV.on)return;const t=lvElapsed();
 const cd=(left,tag)=>{if(left<=3.02&&left>0.05){const k=tag+':'+Math.ceil(left);if(k!==LV.cdk){LV.cdk=k;SND.cd()}}};
 if(LV.kind==='ift'){const a=iftAt(t);
  if(a.prep)cd(a.left,'prep');
  else{const key=a.st+(a.run?'r':'p');
   if(key!==LV.key){const first=!LV.key;LV.key=key;if(a.run){SND.go();LV.lastBeep=0}else if(!first)SND.end()}
   if(a.run){const every=20/(iftV(a.st)/3.6);const k=Math.floor(a.r/every);if(k>LV.lastBeep&&k*every<29.5){LV.lastBeep=k;SND.part()}}
   else{if(a.left<=11&&LV.said!==a.st){LV.said=a.st;lvSay(`Etapa ${a.st+1}. ${kmhTxt(iftV(a.st+1))}`)}cd(a.left,'p'+a.st)}}
 }else if(t<0)cd(-t,'prep');else if(LV.key!=='go'){LV.key='go';SND.go()}
 lvPaint();LV.timer=requestAnimationFrame(lvTick)}
function lvPaint(){const box=$('#lvClock');if(!box)return;const t=lvElapsed();
 if(t<0){box.innerHTML=`<div class="lv-ph rest">PREPARADOS</div><div class="lv-big num">${Math.ceil(-t)}</div><div class="lv-sub">${LV.kind==='ift'?`Etapa <b class="num">1</b> · <b class="num">${nf(iftV(1))}</b> km/h`:'Test de 1000 m'}</div>`;return}
 if(LV.kind==='ift'){const a=iftAt(t);box.innerHTML=`<div class="lv-ph ${a.run?'run':'rest'}">${LV.started?(a.run?'CORRER':'PAUSA'):'LISTO'}</div><div class="lv-big num">${Math.ceil(a.left)}</div><div class="lv-sub">${a.run||!LV.started?`Etapa <b class="num">${a.st}</b> · <b class="num">${nf(iftV(a.st))}</b> km/h`:`Próxima: etapa <b class="num">${a.st+1}</b> · <b class="num">${nf(iftV(a.st+1))}</b> km/h`} · ${mmss2(t)}</div>`}
 else box.innerHTML=`<div class="lv-ph run">${LV.on?'CORRIENDO':LV.started?'PAUSADO':'LISTO'}</div><div class="lv-big num">${mmss2(t)}</div><div class="lv-sub">${Object.keys(LV.res).length} de ${LV.ids.length} llegaron</div>`}
function lvRender(){const ov=$('#live');if(!ov||!LV)return;const left=LV.ids.filter(id=>!(id in LV.res));const done=LV.ids.filter(id=>id in LV.res);
 ov.innerHTML=`<div class="lv-top"><b>${LV.kind==='ift'?'30-15 IFT':'Test de 1000 m'}</b><span class="tools"><button class="btn sm" type="button" data-act="lvplay">${LV.on?'Pausa':LV.started?'Seguir':'Empezar'}</button><button class="btn sm" type="button" data-act="lvend">${left.length?'Terminar':'Ver resultados'}</button><button class="btn ghost sm" type="button" data-act="lvexit">Salir</button></span></div>
 <div class="lv-clock" id="lvClock"></div>
 <p class="lv-hint">${LV.kind==='ift'?'Tocá al jugador cuando no llega a la zona de 3 m por tercera vez seguida. Si lo tocás en la pausa, se le cuenta la etapa que terminó.':'Tocá a cada jugador cuando cruza la llegada.'}</p>
 <div class="lv-grid">${left.map(id=>`<button type="button" class="lv-p" data-act="lvhit" data-id="${id}">${esc(plName(id))}</button>`).join('')}</div>
 ${done.length?`<div class="lv-done"><b>Resultados</b>${done.map(id=>`<span class="pill acc">${esc(plName(id))}: ${LV.kind==='ift'?nf(LV.res[id])+' km/h':mmss2(LV.res[id])}</span>`).join(' ')}<button type="button" class="linkbtn" data-act="lvundo">deshacer el último</button></div>`:''}`;lvPaint()}
function lvHit(id){if(!LV)return;const t=lvElapsed();if(!LV.started){toast('Primero tocá Empezar.');return}if(t<0){toast('Todavía no largó.');return}
 if(LV.kind==='ift'){const a=iftAt(t);const v=a.run?iftV(a.st)-0.5:iftV(a.st);LV.res[id]=Math.max(LV.v0-0.5,v)}else LV.res[id]=Math.round(t);
 LV.order=(LV.order||[]).concat(id);SND.hit();lvRender()}
function lvToggle(){if(!LV)return;lvAudio();
 if(LV.on){LV.acc=lvElapsed();LV.on=false;cancelAnimationFrame(LV.timer);try{window.speechSynthesis&&speechSynthesis.cancel()}catch(_){}}
 else{if(!LV.started){LV.started=true;LV.acc=LV.kind==='ift'?-8:-4;lvSay(LV.kind==='ift'?`Etapa uno. ${kmhTxt(iftV(1))}. Preparados.`:'Test de mil metros. Preparados.')}
  LV.t0=performance.now();LV.on=true;LV.timer=requestAnimationFrame(lvTick)}
 lvRender()}
function lvEnd(){if(!LV)return;if(LV.on)lvToggle();const L=LV.ids.filter(id=>id in LV.res);const name=LV.kind==='ift'?'30-15 IFT':'Test de 1000 m';
 $('#live').innerHTML=`<div class="lv-top"><b>Resultados · ${name}</b><span class="tools"><button class="btn ghost sm" type="button" data-act="lvback">Volver al test</button><button class="btn ghost sm" type="button" data-act="lvexit">Salir sin guardar</button></span></div>
 <div class="lv-res"><p class="g-sub">Revisá y corregí antes de guardar. ${LV.kind==='ift'?'Valor en km/h (la velocidad de la última etapa completa).':'Tiempo en minutos:segundos; al lado, la velocidad media.'}</p>
 <table><tbody>${L.map(id=>`<tr><td>${esc(plName(id))}</td><td><input class="lv-in" data-lvres="${id}" value="${LV.kind==='ift'?nf(LV.res[id]):mmss2(LV.res[id])}" inputmode="decimal" aria-label="Resultado de ${esc(plName(id))}"></td><td class="g-sub">${LV.kind==='1000'?nf(Math.round(3600/LV.res[id]*10)/10)+' km/h':''}</td></tr>`).join('')}</tbody></table>
 ${LV.ids.length>L.length?`<p class="g-sub">Sin resultado (no se guardan): ${LV.ids.filter(id=>!(id in LV.res)).map(id=>esc(plName(id))).join(', ')}.</p>`:''}
 <button class="btn primary" type="button" data-act="lvsave" ${L.length?'':'disabled'}>Guardar ${L.length} resultado${L.length===1?'':'s'} en Tests</button></div>`}
function lvSave(){if(!LV)return;const now=new Date().toISOString();let n=0,bad=0;const name=LV.kind==='ift'?'30-15 IFT':'Test de 1000 m';
 document.querySelectorAll('[data-lvres]').forEach(i=>{const raw=i.value.trim();let v=LV.kind==='ift'?parseFloat(raw.replace(',','.')):parseT(raw);if(v==null||isNaN(v)||v<=0){bad++;return}
  setDoc(doc(collection(db,'tests')),{date:LV.date,player:i.dataset.lvres,test:name,value:v,unit:LV.kind==='ift'?'km/h':'s',notes:'Tomado en vivo con la app',by:me.uid,at:now}).catch(err=>toast(errMsg(err)));n++});
 if(bad){toast('Hay resultados que no se entienden. Revisalos.');return}lvExit();toast(`${n} resultado${n===1?'':'s'} guardado${n===1?'':'s'} en Tests`)}
function lvExit(){if(LV){cancelAnimationFrame(LV.timer)}try{window.speechSynthesis&&speechSynthesis.cancel()}catch(_){}LV=null;try{LVwake&&LVwake.release()}catch(_){}LVwake=null;const ov=$('#live');if(ov){ov.hidden=true;ov.innerHTML=''}}

/* ---------- 2. Goles del partido: minuto, origen y tramo ---------- */
const GORIG=['Ataque construido','Ataque directo','Contraataque','Córner','Tiro libre','Penal','Tiro de media distancia','Error del rival','Otro'];
const GTRAMOS=[[0,15,"0–15'"],[16,30,"16–30'"],[31,45,"31–45'"],[46,60,"46–60'"],[61,75,"61–75'"],[76,200,"76–90'"]];
const tramoOf=m=>GTRAMOS.findIndex(t=>m>=t[0]&&m<=t[1]);
function matchGoalsHTML(m){const G=(Array.isArray(m.goals)?m.goals:[]).slice().sort((a,b)=>(+a.min||0)-(+b.min||0));const pool=((Array.isArray(m.squad)&&m.squad.filter(pl).length)?m.squad.filter(pl):sortedPlayers().map(p=>p.id));
 const gf=G.filter(g=>g.side==='f').length,gc=G.filter(g=>g.side==='c').length;const mism=hasRes(m)&&(gf!==+m.gf||gc!==+m.ga)&&G.length;
 return `<div class="sh-sec"><h3>Goles <small>${G.length?`${gf} a favor · ${gc} en contra`:'con minuto y origen'}</small></h3>${mism?`<p class="g-sub" style="color:var(--warn);margin:0 0 6px">El detalle no coincide con el resultado (${m.gf}-${m.ga}).</p>`:''}
 ${G.length?`<div class="mv-list">${G.map(g=>`<div class="mv-it"><span class="mv-t num">${esc(g.min)}'</span><span class="pill ${g.side==='f'?'ok':'warn'}">${g.side==='f'?'A favor':'En contra'}</span><span>${esc(g.orig||'')}</span>${g.p?`<b>${esc(plName(g.p))}</b>`:''}${g.a?`<span class="g-sub">asist. ${esc(plName(g.a))}</span>`:''}<button type="button" class="linkbtn noprint" data-act="goaldel" data-id="${m.id}" data-k="${esc(g.at)}">Borrar</button></div>`).join('')}</div>`:''}
 <form class="mv-add noprint" id="goalFrm" data-id="${m.id}" novalidate style="margin-top:8px"><div class="fld"><label for="gl_s">Gol</label><select id="gl_s"><option value="f">A favor</option><option value="c">En contra</option></select></div><div class="fld"><label for="gl_m">Minuto</label><input id="gl_m" inputmode="numeric" style="max-width:80px" placeholder="23"></div><div class="fld"><label for="gl_o">Cómo vino</label><select id="gl_o">${GORIG.map(o=>`<option>${o}</option>`).join('')}</select></div><div class="fld"><label for="gl_p">Autor</label><select id="gl_p"><option value="">—</option>${pool.map(id=>`<option value="${id}">${esc(plName(id))}</option>`).join('')}</select></div><div class="fld"><label for="gl_a">Asistencia</label><select id="gl_a"><option value="">—</option>${pool.map(id=>`<option value="${id}">${esc(plName(id))}</option>`).join('')}</select></div><div class="fld" style="align-self:end"><button class="btn primary" type="submit">Agregar gol</button></div></form></div>`}
function saveGoal(f){const m=S.matches.find(x=>x.id===f.dataset.id);if(!m)return;const min=parseInt($('#gl_m').value,10);if(!(min>=0&&min<=130)){toast('Poné el minuto del gol.');$('#gl_m').focus();return}const side=$('#gl_s').value;
 const g={side,min,orig:$('#gl_o').value,p:side==='f'?$('#gl_p').value:'',a:side==='f'?$('#gl_a').value:'',at:new Date().toISOString()};const goals=[...(Array.isArray(m.goals)?m.goals:[]),g];
 const body={...m,goals,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;setDoc(doc(db,'matches',m.id),body).catch(err=>toast(errMsg(err)));toast('Gol agregado');setTimeout(()=>openMatch(m.id),80)}
function delGoal(mid,at){const m=S.matches.find(x=>x.id===mid);if(!m)return;const goals=(m.goals||[]).filter(g=>g.at!==at);const body={...m,goals,editBy:me.uid,editAt:new Date().toISOString()};delete body.id;setDoc(doc(db,'matches',m.id),body).catch(err=>toast(errMsg(err)));setTimeout(()=>openMatch(mid),80)}
function goalsSummaryHTML(L){const P=L.filter(hasRes);if(!P.length)return '';const gf=P.reduce((a,m)=>a+ +m.gf,0),ga=P.reduce((a,m)=>a+ +m.ga,0);const mins=P.reduce((a,m)=>a+(+m.dur||90),0);
 let dry=0;for(const m of [...P].sort((a,b)=>b.date.localeCompare(a.date))){if(+m.gf>0)break;dry++}let clean=0;for(const m of [...P].sort((a,b)=>b.date.localeCompare(a.date))){if(+m.ga>0)break;clean++}
 const G=P.flatMap(m=>Array.isArray(m.goals)?m.goals:[]);const by=(side,k)=>{const o={};G.filter(g=>g.side===side).forEach(g=>{const key=k(g);if(key!=null&&key>=0)o[key]=(o[key]||0)+1});return o};
 const bars=(o,labels)=>{const tot=Object.values(o).reduce((a,b)=>a+b,0)||1;const mx=Math.max(1,...Object.values(o));return labels.filter(([k])=>o[k]).map(([k,l])=>`<div class="gs-r"><span>${esc(l)}</span><span class="gs-b"><i style="width:${Math.round(o[k]/mx*100)}%"></i></span><b class="num">${o[k]}</b><span class="g-sub num">${Math.round(o[k]/tot*100)} %</span></div>`).join('')||'<p class="g-sub" style="margin:0">Cargá los goles en la ficha de cada partido.</p>'};
 const tr=GTRAMOS.map((t,i)=>[i,t[2]]),orig=GORIG.map(o=>[o,o]);
 return `<div class="panel"><h3>Goles <small>${P.length} partidos con resultado</small></h3><div class="body"><div class="stats" style="margin-bottom:12px"><div class="stat"><div class="k">A favor</div><div class="v">${gf}</div><div class="s">${(gf/P.length).toFixed(1).replace('.',',')} por partido · uno cada ${gf?Math.round(mins/gf):'–'}'</div></div><div class="stat"><div class="k">En contra</div><div class="v">${ga}</div><div class="s">${(ga/P.length).toFixed(1).replace('.',',')} por partido · uno cada ${ga?Math.round(mins/ga):'–'}'</div></div><div class="stat"><div class="k">Diferencia</div><div class="v ${gf-ga<0?'warn':''}">${gf-ga>0?'+':''}${gf-ga}</div><div class="s">${P.filter(m=>mRes(m)[0]==='G').length} G · ${P.filter(m=>mRes(m)[0]==='E').length} E · ${P.filter(m=>mRes(m)[0]==='P').length} P</div></div><div class="stat"><div class="k">Racha</div><div class="v">${dry?dry:clean}</div><div class="s">${dry?`partido${dry>1?'s':''} sin hacer goles`:clean?`partido${clean>1?'s':''} sin recibir`:'el último hubo goles de los dos'}</div></div></div>
 ${G.length?`<div class="cols"><div><h4 class="gs-h">A favor · cómo vinieron</h4>${bars(by('f',g=>g.orig),orig)}<h4 class="gs-h">A favor · en qué tramo</h4>${bars(by('f',g=>tramoOf(+g.min)),tr)}</div><div><h4 class="gs-h">En contra · cómo vinieron</h4>${bars(by('c',g=>g.orig),orig)}<h4 class="gs-h">En contra · en qué tramo</h4>${bars(by('c',g=>tramoOf(+g.min)),tr)}</div></div>`:'<p class="g-sub" style="margin:0">Para ver cómo vienen los goles y en qué momento del partido, cargalos con minuto y origen en la ficha de cada partido.</p>'}</div></div>`}

/* ---------- 3. Grilla de jugadores por partido ---------- */
let MGF={c:'all',v:'all'};
const GRID_CODE={T:['T','Titular, jugó todo','ok'],C:['C','Titular, salió','acc'],S:['S','Entró','amber'],B:['B','Convocado, no jugó',''],NC:['NC','No convocado',''],L:['L','Lesionado','warn'],SU:['SU','Suspendido','warn']};
function gridHTML(L0){const L=L0.filter(m=>m.date<=today()&&(MGF.c==='all'||(MGF.c==='of'?!/amistos/i.test(m.competition||''):MGF.c==='am'?/amistos/i.test(m.competition||''):new RegExp(MGF.c,'i').test(m.competition||'')))&&(MGF.v==='all'||m.venue===MGF.v)).sort((a,b)=>a.date.localeCompare(b.date));
 const comps=[...new Set(L0.map(m=>(m.competition||'').split('·')[0].trim()).filter(c=>c&&!/amistos/i.test(c)))];
 const ctl=`<div class="pl-ctl lib-ctl"><select class="flt" id="mgC" aria-label="Competencia"><option value="all">Oficiales y amistosos</option><option value="of" ${MGF.c==='of'?'selected':''}>Solo oficiales</option><option value="am" ${MGF.c==='am'?'selected':''}>Solo amistosos</option>${comps.map(c=>`<option value="${esc(c)}" ${MGF.c===c?'selected':''}>${esc(c)}</option>`).join('')}</select><select class="flt" id="mgV" aria-label="Condición"><option value="all">Local y visitante</option><option ${MGF.v==='Local'?'selected':''}>Local</option><option ${MGF.v==='Visitante'?'selected':''}>Visitante</option></select></div>`;
 if(!L.length)return ctl+`<p class="g-note">No hay partidos jugados con ese filtro.</p>`;
 const SU=suspSet(L.filter(hasRes));
 const code=(m,pid)=>{const x=sheetOf(m,pid);const dur=+m.dur||90;if(x&&+x.min>0)return x.st==='T'?(+x.min>=dur?'T':'C'):'S';if(x&&x.st==='T')return 'C';if(injuredOn(pid,m.date))return 'L';if((SU[m.id]&&SU[m.id].has(pid))||sanctionedIn(pid,m))return 'SU';if(x||(Array.isArray(m.squad)&&m.squad.includes(pid)))return 'B';return 'NC'};
 const rows=sortedPlayers().map(p=>{const cs=L.map(m=>code(m,p.id));const st=pStats(p.id,L);return {p,cs,st,conv:cs.filter(c=>['T','C','S','B'].includes(c)).length}}).sort((a,b)=>b.st.min-a.st.min||b.conv-a.conv||(a.p.name||'').localeCompare(b.p.name||''));
 return ctl+`<div class="tablewrap mg-wrap"><table class="mg"><thead><tr><th class="mg-p">Jugador</th><th class="r">Min</th><th class="r">Tit.</th><th class="r">PJ</th><th class="r">Conv.</th><th class="r">G</th>${L.map(m=>`<th class="mg-m" title="${esc(fdy(m.date)+' · '+(m.venue||'')+' · '+(m.competition||''))}"><span>${esc(String(m.rival||'').slice(0,12))}</span><small class="num">${fd(m.date)}${hasRes(m)?' · '+m.gf+'-'+m.ga:''}</small></th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr><td class="mg-p"><button class="linkbtn" type="button" data-act="player" data-id="${r.p.id}">${esc(r.p.name)}</button></td><td class="r num">${r.st.min||''}</td><td class="r num">${r.st.tit||''}</td><td class="r num">${r.st.pj||''}</td><td class="r num">${r.conv||''}</td><td class="r num">${r.st.g||''}</td>${r.cs.map(c=>`<td class="mg-c"><span class="mg-k ${GRID_CODE[c][2]}" title="${GRID_CODE[c][1]}">${c==='NC'?'·':GRID_CODE[c][0]}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div>
 <div class="att-legend">${Object.values(GRID_CODE).map(c=>`<span><span class="mg-k ${c[2]}">${c[0]==='NC'?'·':c[0]}</span> ${c[1]}</span>`).join('')}</div><p class="g-note">Los minutos y titulares salen de la planilla de cada partido; sin planilla, la grilla muestra solo si estuvo convocado.</p>`}

/* ---------- 6. Sanciones del tribunal ---------- */
const SANC_T=['Roja directa','Doble amarilla','Acumulación de amarillas','Tribunal (otra)'];
const offMatchesAfter=d=>S.matches.filter(m=>m.date>d&&!/amistos/i.test(m.competition||'')).sort((a,b)=>a.date.localeCompare(b.date));
function sancInfo(s){const n=Math.max(1,+s.fechas||1);const L=offMatchesAfter(s.date);const cover=L.slice(0,n);const played=cover.filter(m=>m.date<=today()).length;const back=L[n];
 return {n,cover,played,st:played>=n?'Cumplida':played>0?'En cumplimiento':'Pendiente',cl:played>=n?'ok':played>0?'amber':'warn',back,ends:cover.length===n?cover[n-1].date:''}}
function sanctionedIn(pid,m){return S.sanctions.some(s=>s.player===pid&&sancInfo(s).cover.some(x=>x.id===m.id))}
function sanctionsHTML(){const L=[...S.sanctions].sort((a,b)=>b.date.localeCompare(a.date));const act=L.filter(s=>sancInfo(s).st!=='Cumplida');
 const head=`<div class="bar" style="margin-bottom:4px"><p style="margin:0" class="g-sub">Rojas y fechas que da el tribunal. Las suspensiones por amarillas las calcula la app sola con las planillas.</p><button class="btn primary sm" type="button" data-act="sancnew">+ Sanción</button></div>`;
 if(!L.length)return head+`<div class="empty"><strong>Sin sanciones cargadas</strong><p>Cargá la roja, cuántas fechas le dieron y la app te dice en qué partidos no puede jugar y cuándo vuelve.</p></div>`;
 return head+(act.length?`<div class="banner">${act.length} sanción${act.length>1?'es':''} sin cumplir: ${act.map(s=>`<b>${esc(plName(s.player))}</b>`).join(', ')}.</div>`:'')+`<div class="list">${L.map(s=>{const I=sancInfo(s);return `<div class="row r-std"><div class="main"><div class="t">${esc(plName(s.player))} <span class="pill ${I.cl}">${I.st}</span></div><div class="m"><span>${esc(s.type||'')}</span><span>${fdy(s.date)}${s.match?' · vs '+esc((S.matches.find(m=>m.id===s.match)||{}).rival||''):''}</span><span><b>${I.n}</b> fecha${I.n>1?'s':''}${s.art?' · art. '+esc(s.art):''}</span><span>${I.played} de ${I.n} cumplidas</span>${I.ends?`<span>Cumple el ${fd(I.ends)}</span>`:''}${I.back?`<span>Vuelve vs ${esc(I.back.rival)} (${fd(I.back.date)})</span>`:''}</div>${s.notes?`<div class="m">${esc(s.notes)}</div>`:''}</div><div class="acts"><button class="btn ghost sm" type="button" data-act="sancedit" data-id="${s.id}">Editar</button><button class="btn ghost sm danger" type="button" data-act="sancdel" data-id="${s.id}">Borrar</button></div></div>`}).join('')}</div>`}
function openSanc(id,pre){const s=id?S.sanctions.find(x=>x.id===id):{player:pre||'',date:today(),type:'Roja directa',fechas:1};if(!s)return;const ms=[...S.matches].filter(m=>m.date<=today()).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,40);
 $('#mTitle').textContent=id?'Editar sanción':'Nueva sanción';
 $('#mBody').innerHTML=`<form class="form" id="sancFrm" data-id="${id||''}" novalidate><div class="fld"><label for="sn_p">Jugador</label><select id="sn_p" required>${sortedPlayers().map(p=>`<option value="${p.id}" ${p.id===s.player?'selected':''}>${esc(p.name)}</option>`).join('')}</select></div><div class="fld"><label for="sn_t">Tipo</label><select id="sn_t">${SANC_T.map(t=>`<option ${t===s.type?'selected':''}>${t}</option>`).join('')}</select></div>
 <div class="fld"><label for="sn_m">Partido en que pasó</label><select id="sn_m"><option value="">—</option>${ms.map(m=>`<option value="${m.id}" ${m.id===s.match?'selected':''}>${fd(m.date)} vs ${esc(m.rival)}</option>`).join('')}</select></div><div class="fld"><label for="sn_d">Fecha</label><input id="sn_d" type="date" value="${esc(s.date||today())}"><span class="hint">Cuenta desde el primer partido oficial después de esta fecha.</span></div>
 <div class="fld"><label for="sn_n">Fechas de suspensión</label><input id="sn_n" type="number" min="1" max="40" value="${esc(s.fechas||1)}"></div><div class="fld"><label for="sn_a">Artículo</label><input id="sn_a" maxlength="30" value="${esc(s.art||'')}" placeholder="Opcional"></div><div class="fld full"><label for="sn_x">Notas</label><input id="sn_x" maxlength="200" value="${esc(s.notes||'')}"></div>
 <div class="formacts"><button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;showModal()}
function saveSanc(f){const id=f.dataset.id;const mid=$('#sn_m').value;const m=S.matches.find(x=>x.id===mid);const date=m?m.date:($('#sn_d').value||today());
 const body={player:$('#sn_p').value,type:$('#sn_t').value,match:mid,date,fechas:Math.max(1,parseInt($('#sn_n').value,10)||1),art:$('#sn_a').value.trim(),notes:$('#sn_x').value.trim(),squad:sq(),editBy:me.uid,editAt:new Date().toISOString()};
 const ref=id?doc(db,'sanctions',id):doc(collection(db,'sanctions'));if(!id){body.by=me.uid;body.at=body.editAt}
 setDoc(ref,id?(()=>{const {id:_,...o}=S.sanctions.find(x=>x.id===id)||{};return {...o,...body}})():body).catch(err=>toast(errMsg(err)));closeModal();toast('Sanción guardada')}

/* ---------- 4. Conceptos de entrenamiento ---------- */
const CONC_COL={'Ataque':'#2563EB','Defensa':'#7C3AED','Transición ofensiva':'#0EA5E9','Transición defensiva':'#A855F7','Posesión':'#14B8A6','Pelota parada':'#F59E0B','Juego (reducidos y partido)':'#16A34A','Técnica':'#84CC16','Resistencia':'#EF4444','Fuerza y potencia':'#B45309','Velocidad':'#EC4899','Prevención':'#64748B','Activación y movilidad':'#94A3B8','Recuperación':'#CBD5E1'};
function conceptGuess(t){const s=noAcc([t.name,t.part,String(t.desc||'').slice(0,160)].join(' '));
 if(/vuelta a la calma|elongaci|regenerat|recuperaci/.test(s))return 'Recuperación';
 if(/pelota parada|corner|\babp\b|tiro libre/.test(s))return 'Pelota parada';
 if(/transici\w* defens|repliegue/.test(s))return 'Transición defensiva';
 if(/transici|contraataque/.test(s))return 'Transición ofensiva';
 if(/itte|iite|intermitente|resistencia|aerobic|30-15|pasadas|metabolic|\bhiit\b/.test(s))return 'Resistencia';
 if(/nordic|copenh|prevenc|\bcore\b|preventivo/.test(s)&&!/fuerza y potencia|potencia/.test(s))return 'Prevención';
 if(/fuerza|potencia|pliometr|salto|gimnasio|sentadilla|\btrx\b/.test(s))return 'Fuerza y potencia';
 if(/velocidad|sprint|aceleraci|cambio de direcc|\bcod\b|agilidad/.test(s))return 'Velocidad';
 if(/movilidad|activaci|entrada en calor/.test(s))return 'Activación y movilidad';
 if(/rondo|posesi|conservaci|juego de posici/.test(s))return 'Posesión';
 if(/futbol|partido|reducido|condicionado|\d+\s*v\s*\d+/.test(s))return 'Juego (reducidos y partido)';
 if(/defens|presi[oó]n|recuperar/.test(s))return 'Defensa';
 if(/ataque|finaliz|definici|remate|centro/.test(s))return 'Ataque';
 if(/tecnic|pase|control|conducci/.test(s))return 'Técnica';
 return null}
const conceptOf=t=>t.concept&&CONCEPTS.includes(t.concept)?{c:t.concept,est:false}:(g=>g?{c:g,est:true}:null)(conceptGuess(t));
let CONP='3m';
function conceptsHTML(){const t=today();const from=CONP==='mes'?t.slice(0,8)+'01':CONP==='3m'?addDays(t,-91):CONP==='temp'?seasonStart():'0000';
 const ses=S.sessions.filter(s=>!s.cancel&&s.date>=from&&s.date<=t);const rows=[];ses.forEach(s=>bigTasks(s).forEach(k=>{const m=isNum(k.time)?+k.time:0;if(!m)return;const c=conceptOf(k);rows.push({s,c:c?c.c:'Sin concepto',est:c?c.est:false,m,gym:s.type==='Gimnasio'||/gimnasio/i.test(String(k.space||s.space||''))})}));
 const ctl=`<div class="pl-ctl"><div class="seg2">${[['mes','Este mes'],['3m','Últimos 3 meses'],['temp','Temporada'],['todo','Todo']].map(([k,l])=>`<label><input type="radio" name="conp" value="${k}" ${CONP===k?'checked':''}><span>${l}</span></label>`).join('')}</div></div>`;
 if(!rows.length)return ctl+`<div class="empty"><strong>Sin tareas con minutos en el período</strong><p>Cada tarea suma sus minutos al concepto que trabaja. Se pone al editar la tarea; si no lo ponés, se estima por el nombre.</p></div>`;
 const tot=rows.reduce((a,r)=>a+r.m,0);const by={};rows.forEach(r=>by[r.c]=(by[r.c]||0)+r.m);const L=Object.entries(by).sort((a,b)=>b[1]-a[1]);const mx=L[0][1];const est=rows.filter(r=>r.est).reduce((a,r)=>a+r.m,0);
 const weeks={};rows.forEach(r=>{const w=addDays(r.s.date,-((parse(r.s.date).getDay()+6)%7));(weeks[w]=weeks[w]||{t:0,g:0,c:{}});weeks[w].t+=r.m;if(r.gym)weeks[w].g+=r.m;weeks[w].c[r.c]=(weeks[w].c[r.c]||0)+r.m});
 const W=Object.keys(weeks).sort().slice(-12);const top=L.slice(0,6).map(x=>x[0]);
 const gymT=rows.filter(r=>r.gym).reduce((a,r)=>a+r.m,0);
 return ctl+`<div class="stats"><div class="stat"><div class="k">Minutos de tareas</div><div class="v">${Math.round(tot/60)} h</div><div class="s">${tot} min en ${ses.length} sesiones</div></div><div class="stat"><div class="k">Concepto principal</div><div class="v" style="font-size:24px">${esc(L[0][0])}</div><div class="s">${Math.round(L[0][1]/tot*100)} % del tiempo</div></div><div class="stat"><div class="k">Cancha · gimnasio</div><div class="v">${Math.round((tot-gymT)/tot*100)} · ${Math.round(gymT/tot*100)}</div><div class="s">porcentaje del tiempo</div></div><div class="stat"><div class="k">Estimado</div><div class="v">${Math.round(est/tot*100)} %</div><div class="s">de los minutos sin concepto puesto a mano</div></div></div>
 <div class="panel"><h3>Minutos por concepto</h3><div class="body">${L.map(([c,m])=>`<div class="gs-r"><span><i class="sm-dot" style="background:${CONC_COL[c]||'#CBD5E1'}"></i>${esc(c)}</span><span class="gs-b"><i style="width:${Math.round(m/mx*100)}%;background:${CONC_COL[c]||'#CBD5E1'}"></i></span><b class="num">${m}'</b><span class="g-sub num">${Math.round(m/tot*100)} %</span></div>`).join('')}</div></div>
 <div class="panel"><h3>Semana a semana <small>los 6 conceptos con más minutos</small></h3><div class="tablewrap" style="border:0;border-radius:0 0 12px 12px"><table><thead><tr><th>Semana</th>${top.map(c=>`<th class="r"><i class="sm-dot" style="background:${CONC_COL[c]||'#CBD5E1'}"></i>${esc(c)}</th>`).join('')}<th class="r">Total</th><th class="r">Gimnasio</th></tr></thead><tbody>${W.map(w=>`<tr><td class="num">${fd(w)}</td>${top.map(c=>`<td class="r num">${weeks[w].c[c]||''}</td>`).join('')}<td class="r num"><b>${weeks[w].t}</b></td><td class="r num">${weeks[w].g||''}</td></tr>`).join('')}</tbody></table></div></div>
 <p class="g-note">El concepto se elige al editar cada tarea. Las que no lo tienen se estiman por el nombre y la descripción (por ejemplo, "ITTE" cuenta como Resistencia).</p>`}

/* ---------- 7. Semana en grilla (como la planilla de microciclos) ---------- */
let WKS='';
const WK_ROWS=[['time','Horario'],['space','Espacio'],['act','Activación'],['main','Desarrollo'],['gym','Gimnasio / fuerza'],['end','Cierre'],['dur','Duración'],['spec','Esp.']];
function weekCell(s,k){if(!s)return '';if(s.cancel)return k==='main'?`<span class="pill warn">Suspendida</span>`:'';const T=bigTasks(s);const tl=L=>L.map(t=>`<div>${esc(t.name||'')}${isNum(t.time)?` <span class="g-sub num">${+t.time}'</span>`:''}</div>`).join('');
 const isGymT=t=>{const c=conceptOf(t);return c&&['Fuerza y potencia','Prevención'].includes(c.c)};
 if(k==='time')return esc(s.time||'');if(k==='space')return esc(s.space||'');if(k==='dur')return sessDuration(s)?sessDuration(s)+"'":'';if(k==='spec'){const x=sessSpec(s);return x?nf1(x.v):''}
 if(k==='act')return tl(T.filter(t=>t.part==='Entrada en calor'));if(k==='end')return tl(T.filter(t=>t.part==='Vuelta a la calma'));
 if(k==='gym')return tl(T.filter(t=>t.part!=='Entrada en calor'&&t.part!=='Vuelta a la calma'&&isGymT(t)));
 return tl(T.filter(t=>t.part!=='Entrada en calor'&&t.part!=='Vuelta a la calma'&&!isGymT(t)))||esc(s.focus||'')}
function weekGridHTML(forDoc){const t=today();const base=WKS||addDays(t,-((parse(t).getDay()+6)%7));const days=Array.from({length:7},(_,i)=>addDays(base,i));
 const mc=S.micros.find(m=>m.start<=base&&m.end>=base);
 const head=forDoc?'':`<div class="wk-nav"><button class="btn sm" type="button" data-act="wkprev" aria-label="Semana anterior">←</button><b>${fd(days[0])} al ${fd(days[6])}${mc?` · ${esc(mc.focus||mc.type||'')}`:''}</b><button class="btn sm" type="button" data-act="wknext" aria-label="Semana siguiente">→</button><button class="btn ghost sm" type="button" data-act="wktoday">Esta semana</button><span style="flex:1"></span><button class="btn sm" type="button" data-act="wkdoc">PDF / imprimir</button></div>`;
 const cols=days.map(d=>{const ss=S.sessions.filter(s=>s.date===d).sort((a,b)=>(a.time||'').localeCompare(b.time||''));const m=S.matches.find(x=>x.date===d);return {d,s:ss[0],more:ss.length-1,m}});
 return head+`<div class="tablewrap wkg-wrap"><table class="wkg"><thead><tr><th></th>${cols.map(c=>`<th class="${c.d===t?'wkg-today':''}"><div>${DOW[parse(c.d).getDay()]} ${fd(c.d)}</div><small>${esc(mdCode(c.d)||'')}</small></th>`).join('')}</tr></thead><tbody>
 <tr class="wkg-match"><th>Partido</th>${cols.map(c=>`<td>${c.m?`<b>vs ${esc(c.m.rival)}</b><div class="g-sub">${esc([c.m.venue,c.m.time?c.m.time+' h':''].filter(Boolean).join(' · '))}</div>`:''}</td>`).join('')}</tr>
 ${WK_ROWS.map(([k,l])=>`<tr><th>${l}</th>${cols.map(c=>`<td ${c.s&&!forDoc?`class="click" data-act="sheet" data-id="${c.s.id}"`:''}>${c.s?weekCell(c.s,k):(k==='main'&&!c.m?'<span class="g-sub">Libre</span>':'')}${k==='main'&&c.more>0?`<div class="g-sub">+${c.more} sesión</div>`:''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
function openWeekDoc(){const t=today();const base=WKS||addDays(t,-((parse(t).getDay()+6)%7));openDoc(sheetHead('Planificación semanal')+`<h1 class="sh-title">Semana del ${fd(base)} al ${fd(addDays(base,6))}</h1>${weekGridHTML(true)}`,`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`)}

/* ---------- 8. Calendario del mes ---------- */
let CALM='';const MESES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const EV_K=[['reunion','Reunión'],['viaje','Viaje'],['evaluacion','Evaluaciones'],['medico','Médico'],['club','Evento del club'],['otro','Otro']];
function calItems(d){const L=[];S.matches.filter(m=>m.date===d).forEach(m=>L.push({k:'m',t:m.time||'',x:`vs ${m.rival}`,id:m.id,cl:'mt'}));S.sessions.filter(s=>s.date===d).forEach(s=>L.push({k:'s',t:s.time||'',x:s.cancel?'Suspendida':(s.type||'Sesión'),id:s.id,cl:s.cancel?'cx':'se'}));
 S.events.filter(e=>e.date===d).forEach(e=>L.push({k:'e',t:e.time||'',x:e.title,id:e.id,cl:'ev'}));const tt=[...new Set(S.tests.filter(x=>x.date===d).map(x=>x.test))];if(tt.length)L.push({k:'t',t:'',x:'Tests: '+tt.slice(0,3).join(', '),cl:'te'});
 return L.sort((a,b)=>(a.t||'99').localeCompare(b.t||'99'))}
function calendarHTML(forDoc){const t=today();const ym=CALM||t.slice(0,7);const [y,m]=ym.split('-').map(Number);const first=`${ym}-01`;const start=addDays(first,-((parse(first).getDay()+6)%7));const days=Array.from({length:42},(_,i)=>addDays(start,i));const last=days.filter(d=>d.slice(0,7)===ym).pop();const n=days[35].slice(0,7)===ym?42:35;
 const head=forDoc?'':`<div class="wk-nav"><button class="btn sm" type="button" data-act="calprev" aria-label="Mes anterior">←</button><b>${MESES[m-1]} ${y}</b><button class="btn sm" type="button" data-act="calnext" aria-label="Mes siguiente">→</button><button class="btn ghost sm" type="button" data-act="caltoday">Hoy</button><span style="flex:1"></span><button class="btn sm" type="button" data-act="caldoc">PDF / imprimir</button><button class="btn primary sm" type="button" data-act="evnew">+ Evento</button></div>`;
 return head+`<div class="cal"><div class="cal-h">${['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(x=>`<span>${x}</span>`).join('')}</div><div class="cal-g">${days.slice(0,n).map(d=>{const L=calItems(d);return `<div class="cal-d ${d.slice(0,7)!==ym?'out':''} ${d===t?'today':''}"><span class="cal-n num">${+d.slice(8)}</span>${L.slice(0,4).map(i=>`<div class="cal-i ${i.cl}" ${!forDoc&&i.id?`data-act="${i.k==='m'?'mview':i.k==='s'?'sheet':'evedit'}" data-id="${i.id}"`:''}>${i.t?`<b class="num">${esc(i.t)}</b> `:''}${esc(i.x)}</div>`).join('')}${L.length>4?`<div class="g-sub">+${L.length-4} más</div>`:''}</div>`}).join('')}</div></div>
 <div class="att-legend"><span><i class="cal-k mt"></i>Partido</span><span><i class="cal-k se"></i>Entrenamiento</span><span><i class="cal-k cx"></i>Suspendido</span><span><i class="cal-k ev"></i>Evento</span><span><i class="cal-k te"></i>Tests</span></div>`}
function vCalendar(){return `<div class="bar"><div><h2>Calendario</h2><p>Partidos, entrenamientos, tests y eventos del mes. Tocá un elemento para abrirlo.</p></div></div>`+calendarHTML()}
function openCalDoc(){const ym=CALM||today().slice(0,7);const [y,m]=ym.split('-').map(Number);openDoc(sheetHead('Calendario')+`<h1 class="sh-title">${MESES[m-1]} ${y}</h1>${calendarHTML(true)}`,`<div class="wrap"><button class="btn ghost" type="button" data-act="docclose">← Volver</button><div class="tools"><button class="btn primary" type="button" data-act="print">Descargar PDF</button></div></div>`)}
function openEvent(id,date){const e=id?S.events.find(x=>x.id===id):{date:date||today(),kind:'reunion'};if(!e)return;$('#mTitle').textContent=id?'Editar evento':'Nuevo evento';
 $('#mBody').innerHTML=`<form class="form" id="evFrm" data-id="${id||''}" novalidate><div class="fld full"><label for="ev_t">Qué</label><input id="ev_t" maxlength="80" required value="${esc(e.title||'')}" placeholder="Ej: reunión con la comisión"></div><div class="fld"><label for="ev_d">Fecha</label><input id="ev_d" type="date" value="${esc(e.date||today())}"></div><div class="fld"><label for="ev_h">Hora</label><input id="ev_h" type="time" value="${esc(e.time||'')}"></div><div class="fld"><label for="ev_k">Tipo</label><select id="ev_k">${EV_K.map(k=>`<option value="${k[0]}" ${k[0]===e.kind?'selected':''}>${k[1]}</option>`).join('')}</select></div><div class="fld full"><label for="ev_n">Notas</label><input id="ev_n" maxlength="200" value="${esc(e.notes||'')}"></div>
 <div class="formacts">${id?`<button type="button" class="btn ghost danger" data-act="evdel" data-id="${id}">Borrar</button>`:''}<button type="button" class="btn" data-act="close">Cancelar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;showModal();if(!id)setTimeout(()=>$('#ev_t').focus(),50)}
function saveEvent(f){const id=f.dataset.id;const title=$('#ev_t').value.trim();if(!title){toast('Escribí qué es.');return}const now=new Date().toISOString();const body={title,date:$('#ev_d').value||today(),time:$('#ev_h').value,kind:$('#ev_k').value,notes:$('#ev_n').value.trim(),squad:sq(),editBy:me.uid,editAt:now};
 if(id){const o=S.events.find(x=>x.id===id)||{};const {id:_,...rest}=o;setDoc(doc(db,'events',id),{...rest,...body}).catch(err=>toast(errMsg(err)))}else setDoc(doc(collection(db,'events')),{...body,by:me.uid,at:now}).catch(err=>toast(errMsg(err)));closeModal();toast('Evento guardado')}

/* ---------- 5. Protocolo ante dolor (antes de que sea lesión) ---------- */
const PR_ORIG=['Golpe','Contractura o sobrecarga','Dolor sin causa clara'];const PR_ST=[['act','Activo','warn'],['seg','En seguimiento','amber'],['ok','Resuelto','ok'],['les','Pasó a lesión','']];
function prSuggest(orig,zone){const z=zone?` en ${zone.toLowerCase()}`:'';
 if(orig==='Golpe')return {carga:`Entrena con el grupo si el dolor${z} es de 3 o menos sobre 10 al correr y cambiar de dirección. Evitar contacto directo en la zona 48 a 72 horas.`,ej:'Movilidad suave sin dolor, activación de la zona y trabajo del resto del cuerpo normal.',rec:'Frío las primeras 48 horas después del entrenamiento. Controlar si aparece hinchazón o moretón grande.',seg:'Control antes del próximo entrenamiento: dolor al apoyar, correr y saltar. Si pasa de 4 sobre 10 o empeora, que lo vea el médico o el kinesiólogo.'};
 if(orig==='Contractura o sobrecarga')return {carga:`Bajar el volumen de carrera y los sprints${z} 2 o 3 días. Sin cambios de ritmo máximos hasta que el control dé sin dolor.`,ej:'Movilidad, isometría suave de la zona sin dolor y bici o trote suave. Fuerza del resto normal.',rec:'Calor y masaje suave, buena hidratación y descanso. Revisar la carga de la semana anterior en Bienestar.',seg:'Control cada día: estirar y contraer la zona sin dolor y aceleración progresiva. Si no mejora en 72 horas, derivar al kinesiólogo.'};
 return {carga:`Bajar la carga${z} hasta tener un diagnóstico.`,ej:'Solo lo que no da dolor.',rec:'Descanso relativo.',seg:'Si sigue más de 48 horas, que lo vea el médico o el kinesiólogo.'}}
function protocolsHTML(){const L=[...S.protocols].sort((a,b)=>(a.status==='ok')-(b.status==='ok')||b.date.localeCompare(a.date));
 const pain=sortedPlayers().filter(p=>{const w=wellOf(p.id,today())||wellOf(p.id,addDays(today(),-1));return w&&w.painZone&&!S.protocols.some(x=>x.player===p.id&&x.status!=='ok'&&x.status!=='les')&&!activeInj().some(i=>i.player===p.id)});
 const head=`<div class="bar" style="margin-bottom:4px"><p style="margin:0" class="g-sub">Para un golpe o una contractura que todavía no es lesión: qué carga hace, qué ejercicios, cómo se recupera y cuándo se controla.</p><button class="btn primary sm" type="button" data-act="prnew">+ Protocolo</button></div>`;
 return head+(pain.length?`<div class="banner">Marcaron dolor en Bienestar y no tienen protocolo: ${pain.map(p=>`<button class="linkbtn" type="button" data-act="prnew" data-id="${p.id}"><b>${esc(p.name)}</b> (${esc((wellOf(p.id,today())||wellOf(p.id,addDays(today(),-1))).painZone)})</button>`).join(', ')}.</div>`:'')
 +(L.length?`<div class="list">${L.map(x=>{const st=PR_ST.find(s=>s[0]===x.status)||PR_ST[0];const lc=(x.checks||[]).slice(-1)[0];return `<div class="row r-std click" data-act="propen" data-id="${x.id}"><div class="main"><div class="t">${esc(plName(x.player))} <span class="pill ${st[2]}">${st[1]}</span></div><div class="m"><span>${esc([x.zone,x.orig].filter(Boolean).join(' · '))}</span><span>Desde ${fdy(x.date)}</span>${isNum(x.pain)?`<span>Dolor ${x.pain}/10</span>`:''}${lc?`<span>Último control ${fd(lc.date)}: ${lc.ok?'sin dolor':'con dolor '+(lc.pain??'')}</span>`:'<span>Sin controles</span>'}</div></div></div>`}).join('')}</div>`:`<div class="empty"><strong>Sin protocolos</strong><p>Cuando un jugador marca dolor en su link, aparece acá arriba para armarle el protocolo.</p></div>`)}
function openProtocol(id,pid){const x=id?S.protocols.find(p=>p.id===id):(()=>{const w=pid&&(wellOf(pid,today())||wellOf(pid,addDays(today(),-1)));const z=w&&w.painZone||'';const s=prSuggest('Contractura o sobrecarga',z);return {player:pid||'',date:today(),zone:z,orig:'Contractura o sobrecarga',pain:'',status:'act',...s,checks:[]}})();if(!x)return;closeDoc();
 $('#mTitle').textContent=id?'Protocolo · '+plName(x.player):'Nuevo protocolo';
 $('#mBody').innerHTML=`<form class="form" id="prFrm" data-id="${id||''}" novalidate><div class="fld"><label for="pr_p">Jugador</label><select id="pr_p">${sortedPlayers().map(p=>`<option value="${p.id}" ${p.id===x.player?'selected':''}>${esc(p.name)}</option>`).join('')}</select></div><div class="fld"><label for="pr_d">Desde</label><input id="pr_d" type="date" value="${esc(x.date)}"></div>
 <div class="fld"><label for="pr_z">Zona</label><input id="pr_z" maxlength="60" value="${esc(x.zone||'')}" placeholder="Ej: isquio derecho"></div><div class="fld"><label for="pr_o">Origen</label><select id="pr_o">${PR_ORIG.map(o=>`<option ${o===x.orig?'selected':''}>${o}</option>`).join('')}</select></div>
 <div class="fld"><label for="pr_n">Dolor (0 a 10)</label><input id="pr_n" type="number" min="0" max="10" value="${esc(x.pain??'')}"></div><div class="fld"><label for="pr_s">Estado</label><select id="pr_s">${PR_ST.map(s=>`<option value="${s[0]}" ${s[0]===x.status?'selected':''}>${s[1]}</option>`).join('')}</select></div>
 <div class="fld full"><span class="lb">Plan <button type="button" class="linkbtn" data-act="prsug">usar la sugerencia según origen y zona</button></span></div>
 <div class="fld full"><label for="pr_c">Carga</label><textarea id="pr_c" rows="2">${esc(x.carga||'')}</textarea></div><div class="fld full"><label for="pr_e">Ejercicios</label><textarea id="pr_e" rows="2">${esc(x.ej||'')}</textarea></div><div class="fld full"><label for="pr_r">Recuperación</label><textarea id="pr_r" rows="2">${esc(x.rec||'')}</textarea></div><div class="fld full"><label for="pr_g">Seguimiento</label><textarea id="pr_g" rows="2">${esc(x.seg||'')}</textarea></div>
 ${id?`<div class="fld full"><span class="lb">Controles</span>${(x.checks||[]).map(c=>`<div class="g-sub">${fdy(c.date)} · ${c.ok?'sin dolor':'con dolor'}${isNum(c.pain)?' ('+c.pain+'/10)':''}${c.note?' · '+esc(c.note):''}</div>`).join('')||'<div class="g-sub">Todavía no hay.</div>'}<div class="pr-chk"><input id="pr_cd" type="date" value="${today()}" aria-label="Fecha del control"><input id="pr_cp" type="number" min="0" max="10" placeholder="Dolor" aria-label="Dolor del control" style="max-width:80px"><input id="pr_cn" maxlength="120" placeholder="Qué hizo y cómo respondió" aria-label="Nota del control"><button type="button" class="btn sm" data-act="prcheck" data-id="${id}">+ Control</button></div></div>`:''}
 <p class="full g-sub" style="margin:0">Es una guía de trabajo del cuerpo técnico, no un diagnóstico: si el dolor sigue o empeora, que lo vea el médico o el kinesiólogo.</p>
 <div class="formacts">${id?`<button type="button" class="btn ghost danger" data-act="prdel" data-id="${id}">Borrar</button><button type="button" class="btn" data-act="primg" data-id="${id}">Mandar por WhatsApp</button>`:''}<button type="button" class="btn" data-act="close">Cerrar</button><button type="submit" class="btn primary">Guardar</button></div></form>`;showModal()}
function prBody(){return {player:$('#pr_p').value,date:$('#pr_d').value||today(),zone:$('#pr_z').value.trim(),orig:$('#pr_o').value,pain:$('#pr_n').value===''?'':Math.max(0,Math.min(10,+$('#pr_n').value)),status:$('#pr_s').value,carga:$('#pr_c').value.trim(),ej:$('#pr_e').value.trim(),rec:$('#pr_r').value.trim(),seg:$('#pr_g').value.trim()}}
function saveProtocol(f){const id=f.dataset.id;const now=new Date().toISOString();const b=prBody();if(!b.player){toast('Elegí el jugador.');return}
 if(id){const o=S.protocols.find(x=>x.id===id)||{};const {id:_,...rest}=o;setDoc(doc(db,'protocols',id),{...rest,...b,editBy:me.uid,editAt:now}).catch(err=>toast(errMsg(err)))}else setDoc(doc(collection(db,'protocols')),{...b,checks:[],by:me.uid,at:now}).catch(err=>toast(errMsg(err)));closeModal();toast('Protocolo guardado')}
function prAddCheck(id){const o=S.protocols.find(x=>x.id===id);if(!o)return;const pain=$('#pr_cp').value;const c={date:$('#pr_cd').value||today(),pain:pain===''?'':+pain,ok:pain!==''&&+pain===0,note:$('#pr_cn').value.trim()};const {id:_,...rest}=o;const b={...rest,...prBody(),checks:[...(o.checks||[]),c],editBy:me.uid,editAt:new Date().toISOString()};if(c.ok&&b.status==='act')b.status='seg';
 setDoc(doc(db,'protocols',id),b).catch(err=>toast(errMsg(err)));toast('Control agregado');setTimeout(()=>openProtocol(id),120)}
function prText(x){return `Protocolo · ${plName(x.player)}\n${[x.zone,x.orig].filter(Boolean).join(' · ')}${isNum(x.pain)?' · dolor '+x.pain+'/10':''}\n\nCarga: ${x.carga}\nEjercicios: ${x.ej}\nRecuperación: ${x.rec}\nSeguimiento: ${x.seg}`}

/* ---------- eventos ---------- */
document.addEventListener('click',e=>{
 document.querySelectorAll('details.more[open]').forEach(d=>{if(!d.contains(e.target))d.open=false});
 const b=e.target.closest('[data-act]');
 if(!b){if(e.target.id==='modal')closeModal();return}
 const a=b.dataset.act;
 if(a==='menu'){const o=$('#nav').classList.toggle('open');b.setAttribute('aria-expanded',o);$('#menuLbl').textContent=o?'Cerrar':'Menú'}
 else if(a==='tab'){$('#nav').classList.remove('open');$('#menuLbl').textContent='Menú';tab=b.dataset.k;try{localStorage.setItem('ct_tab',tab)}catch(_){};render();window.scrollTo({top:0})}
 else if(a==='add'){e.stopPropagation();e.preventDefault();openForm(b.dataset.col,null,{pre:b.dataset.pre,date:b.dataset.date})}
 /* pizarra */
 else if(a==='bdopen')openBoard(b);
 else if(a==='bdtool'){if(!BD)return;BD.tool=b.dataset.k;if(b.dataset.k!=='sel')BD.sel=null;bdRender()}
 else if(a==='bdundo'){if(!BD||!BD.hist.length)return;BD.b.items=JSON.parse(BD.hist.pop());BD.sel=null;bdRender()}
 else if(a==='bddel'){if(!BD||BD.sel==null)return;bdPush();BD.b.items.splice(BD.sel,1);BD.sel=null;bdRender()}
 else if(a==='bdclear'){if(!BD)return;if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Vaciar todo?';return}bdPush();BD.b.items=[];BD.sel=null;bdRender()}
 else if(a==='bdcancel'){if(BD&&BD.dirty&&!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Salir sin guardar?';return}closeBoard()}
 else if(a==='bdsave')bdSave();
 /* formación y video */
 else if(a==='lineup'){e.stopPropagation();openLineup(b.dataset.id)}
 else if(a==='luauto')luAuto();
 else if(a==='luimg')lineupImage(b.dataset.id);
 else if(a==='tagnow'){if(YTP&&YTP.getCurrentTime){const t=YTP.getCurrentTime();$('#tag_t').value=tmmss(Math.max(0,t-2));try{YTP.pauseVideo()}catch(_){};$('#tag_k').focus()}}
 else if(a==='tagseek')ytSeek(+b.dataset.s);
 else if(a==='tagdel'){const mid=MV_ID;if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Borrar?';return}if(mid)delTag(mid,b.dataset.k)}
 /* tests */
 else if(a==='gocalc'){tab='guide';try{localStorage.setItem('ct_tab',tab)}catch(_){};setGTab('calc');window.scrollTo({top:0})}
 else if(a==='tsbatopen'){closeDoc();const B=TBAT.find(x=>x[0]===b.dataset.k);TS={date:today(),tests:B?[...B[1]]:['CMJ'],vals:{},open:true};renderTestSheet();showModal()}
 /* pretemporada y cierre */
 else if(a==='seasclose')openClose();
 else if(a==='smopen'){e.stopPropagation();openSquadMap()}
 else if(a==='lvopen')openLiveSetup();
 else if(a==='lvtest')lvTest();
 else if(a==='lvall'||a==='lvnone')document.querySelectorAll('input[name=lv_p]').forEach(i=>i.checked=a==='lvall');
 else if(a==='lvplay')lvToggle();
 else if(a==='lvhit')lvHit(b.dataset.id);
 else if(a==='lvundo'){if(LV&&LV.order&&LV.order.length){delete LV.res[LV.order.pop()];lvRender()}}
 else if(a==='lvend')lvEnd();
 else if(a==='lvback')lvRender();
 else if(a==='lvsave')lvSave();
 else if(a==='lvexit'){if(LV&&Object.keys(LV.res).length&&b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='¿Salir sin guardar? Tocá de nuevo';b.classList.add('armed');return}lvExit()}
 else if(a==='goaldel'){const sc=$('#doc').scrollTop;delGoal(b.dataset.id,b.dataset.k);setTimeout(()=>{$('#doc').scrollTop=sc},140)}
 else if(a==='sancnew')openSanc();
 else if(a==='sancedit')openSanc(b.dataset.id);
 else if(a==='sancdel'){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='¿Borrar?';b.classList.add('armed');return}deleteDoc(doc(db,'sanctions',b.dataset.id)).catch(err=>toast(errMsg(err)));toast('Sanción borrada')}
 else if(a==='wkprev'||a==='wknext'){const t=today();const base=WKS||addDays(t,-((parse(t).getDay()+6)%7));WKS=addDays(base,a==='wkprev'?-7:7);render()}
 else if(a==='wktoday'){WKS='';render()}
 else if(a==='wkdoc')openWeekDoc();
 else if(a==='calprev'||a==='calnext'){const ym=CALM||today().slice(0,7);let [y,m]=ym.split('-').map(Number);m+=a==='calprev'?-1:1;if(m<1){m=12;y--}if(m>12){m=1;y++}CALM=y+'-'+String(m).padStart(2,'0');render()}
 else if(a==='caltoday'){CALM='';render()}
 else if(a==='caldoc')openCalDoc();
 else if(a==='evnew')openEvent();
 else if(a==='evedit')openEvent(b.dataset.id);
 else if(a==='evdel'){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='¿Borrar?';b.classList.add('armed');return}deleteDoc(doc(db,'events',b.dataset.id)).catch(err=>toast(errMsg(err)));closeModal();toast('Evento borrado')}
 else if(a==='prnew'){e.stopPropagation();openProtocol(null,b.dataset.id||'')}
 else if(a==='propen')openProtocol(b.dataset.id);
 else if(a==='prsug'){const x=prSuggest($('#pr_o').value,$('#pr_z').value.trim());$('#pr_c').value=x.carga;$('#pr_e').value=x.ej;$('#pr_r').value=x.rec;$('#pr_g').value=x.seg}
 else if(a==='prcheck')prAddCheck(b.dataset.id);
 else if(a==='prdel'){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='¿Borrar?';b.classList.add('armed');return}deleteDoc(doc(db,'protocols',b.dataset.id)).catch(err=>toast(errMsg(err)));closeModal();toast('Protocolo borrado')}
 else if(a==='primg'){const x=S.protocols.find(z=>z.id===b.dataset.id);if(x){const t=prText({...x,...prBody()});const pp=pl(x.player);const ph=pp&&String(pp.phone||'').replace(/\D/g,'');window.open('https://wa.me/'+(ph||'')+'?text='+encodeURIComponent(t),'_blank','noopener')}}
 else if(a==='smauto')smDo(M=>{const n=smAuto(M);if(!n){toast(S.players.some(p=>p.position)?'No quedan jugadores con posición para ubicar.':'Ningún jugador tiene la posición cargada todavía.');return false}toast(`${n} ubicado${n>1?'s':''} según su posición`)});
 else if(a==='sminc')openSmInc();
 else if(a==='smimg')smImage();
 else if(a==='smup'||a==='smdown'){const i=+b.dataset.s,id=b.dataset.p;smDo(M=>{const L=M.slots[i];const k=L.indexOf(id),j=a==='smup'?k-1:k+1;if(k<0||j<0||j>=L.length)return false;[L[k],L[j]]=[L[j],L[k]]})}
 else if(a==='smrm'){const i=+b.dataset.s,id=b.dataset.p;smDo(M=>{M.slots[i]=M.slots[i].filter(x=>x!==id)})}
 else if(a==='smincdel'){const id=b.dataset.p;if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Borrar?';return}smDo(M=>{M.inc=M.inc.filter(x=>x.id!==id);M.slots=M.slots.map(L=>L.filter(x=>x!==id))},'Incorporación borrada')}
 else if(a==='spacesedit')openSpaces();
 else if(a==='spadd'){const l=$('#spList');l.insertAdjacentHTML('beforeend',l.dataset.tpl);const r=l.lastElementChild;r&&r.querySelector('input').focus()}
 else if(a==='sprow'){b.closest('[data-sp]').remove()}
 else if(a==='predate')openPreDate();
 else if(a==='vacnew')openVacPlan();
 else if(a==='vacmsg')openVacMsg();
 else if(a==='sreport')openSeasonReport();
 else if(a==='sxls')seasonXls();
 else if(a==='cnotes')openClosingNotes();
 else if(a==='ptalks')openTalks();
 else if(a==='pseason'){e.stopPropagation();openPlayerSeason(b.dataset.id)}
 else if(a==='closebk'){const {st}=seasonRange();backup(st,today());toggleClose('backup',true)}
 else if(a==='planadd')openPlanAdd();
 else if(a==='meso'){e.preventDefault();e.stopPropagation();openMeso(b.dataset.id)}
 else if(a==='micro')openMicro(b.dataset.id);
 else if(a==='mcopy')copyMicro(b);
 else if(a==='msheet'){closeModal();openMicroSheet(b.dataset.id)}
 else if(a==='mesogo'){const d=document.getElementById('meso-'+b.dataset.id);if(d){d.open=true;d.scrollIntoView({behavior:'smooth',block:'start'})}}
 else if(a==='edit'){e.stopPropagation();let key=b.dataset.col;if(key==='routines'){const r=S.routines.find(x=>x.id===b.dataset.id);if(r&&isGym(r))key='gymroutines'}closeDoc();openForm(key,b.dataset.id)}
 else if(a==='dup')openDup(b.dataset.id);
 else if(a==='duppick'){$('#dup_d').value=b.dataset.d;document.querySelectorAll('#dupFrm .cx-days .chip').forEach(x=>x.classList.toggle('on',x===b))}
 else if(a==='smsg')openMsgs(b.dataset.id);
 else if(a==='sreadapt')readaptSession(b.dataset.id);
 else if(a==='smodel')openSaveModel(b.dataset.id);
 else if(a==='smodels')openModels();
 else if(a==='smuse')useModel(b.dataset.id);
 else if(a==='smdel')delModel(b);
 else if(a==='tpickopen'){const p=$('#tpick');p.hidden=!p.hidden;if(!p.hidden){tpickRender();$('#tpickQ').focus()}}
 else if(a==='tpick')tpickAdd(b.dataset.i);
 else if(a==='del'){e.stopPropagation();del(b)}
 else if(a==='pbaja')openBaja(b.dataset.id);
 else if(a==='sqadd'){const box=$('#sqList');box.insertAdjacentHTML('beforeend',sqRow({id:randId(6),name:''},box.children.length));box.lastElementChild.querySelector('input').focus()}
 else if(a==='sqdel'){const r=b.closest('.sq-row'),id=r.dataset.sq;if(R.players.some(p=>p.squad===id)||R.sessions.some(x=>x.squad===id)){toast('Ese plantel tiene jugadores o sesiones: pasalos a otro plantel antes de quitarlo.');return}r.remove()}
 else if(a==='preact'){savePlayer(b.dataset.id,{baja:'',bajaMotivo:'',bajaNota:''},'Jugador reactivado');closeModal()}
 else if(a==='pexport')exportPlayers();
 else if(a==='pcsv')exportCSV();
 else if(a==='sheet'){if(e.target.closest('.acts')&&b.classList.contains('row'))return;openSessionDoc(b.dataset.id)}
 else if(a==='rsheet'){openRoutineDoc(b.dataset.id)}
 else if(a==='att'){e.stopPropagation();openAtt(b.dataset.id)}
 else if(a==='scx')openCancel(b.dataset.id);
 else if(a==='cxundo'){e.stopPropagation();cxUndo(b.dataset.id)}
 else if(a==='cxmove')cxMove(b);
 else if(a==='smove')openMove(b.dataset.id);
 else if(a==='mvpick'){$('#mv_d').value=b.dataset.d;document.querySelectorAll('#mvFrm .cx-days .chip').forEach(x=>x.classList.toggle('on',x===b))}
 else if(a==='big'){e.stopPropagation();openBig(b.dataset.id)}
 else if(a==='docclose')closeDoc();
 else if(a==='print'){try{window.print()}catch(_){toast('No se pudo abrir la descarga. Usá Compartir → Imprimir del navegador.')}}
 else if(a==='share'){e.stopPropagation();shareRoutine(b.dataset.id)}
 else if(a==='nshare'){navigator.share({title:b.dataset.text,text:b.dataset.text,url:b.dataset.url}).catch(()=>{})}
 else if(a==='copylink'){const i=$('#shareUrl');const done=()=>toast('Link copiado');navigator.clipboard?navigator.clipboard.writeText(i.value).then(done).catch(()=>{i.select();document.execCommand('copy');done()}):(i.select(),document.execCommand('copy'),done())}
 else if(a==='rowadd'){const box=document.querySelector(`[data-rows="${b.dataset.k}"]`);const last=box.querySelector('[data-row]:last-child [data-c="part"]');box.insertAdjacentHTML('beforeend',rowCard(b.dataset.k,last?{part:last.value}:{},0));renumRows(box);const nw=box.lastElementChild.querySelector('[data-c="name"]');nw&&nw.focus()}
 else if(a==='imgdel'){const box=b.closest('.imgfld');box.querySelector('input[type=hidden]').value='';const im=box.querySelector('img');im.hidden=true;im.removeAttribute('src');im.removeAttribute('data-media');b.hidden=true;const card=b.closest('[data-row]');const bh=card&&card.querySelector('[data-c="board"]');if(bh){bh.value='';const bb=card.querySelector('[data-act="bdopen"]');if(bb)bb.textContent='Dibujar en la pizarra'}}
 else if(a==='rowdel'){const card=b.closest('[data-row]');const box=card.parentElement;card.remove();renumRows(box)}
 else if(a==='rowup'){const card=b.closest('[data-row]');if(card.previousElementSibling){card.parentElement.insertBefore(card,card.previousElementSibling);renumRows(card.parentElement)}}
 else if(a==='rowdown'){const card=b.closest('[data-row]');if(card.nextElementSibling){card.parentElement.insertBefore(card.nextElementSibling,card);renumRows(card.parentElement)}}
 else if(a==='attall'){const s=S.sessions.find(x=>x.id===(editing&&editing.id));document.querySelectorAll('[data-row-att]').forEach(r=>{const p=pl(r.dataset.rowAtt);const d=s&&p?attDefault(p,s):'';const h=r.querySelector('[data-att]');if(d){h.value=d;attRowSet(r,attGrp(d)==='A'?'A':d);r.querySelector('[data-att]').value=d;const sel=r.querySelector('[data-reason]');if(sel)sel.value=d}else attRowSet(r,'P')});attCount()}
 else if(a==='attclear'){document.querySelectorAll('[data-row-att]').forEach(r=>{r.querySelector('[data-att]').value='';r.querySelectorAll('.ab').forEach(b=>b.classList.remove('on'));r.querySelector('.ar-x').innerHTML=''});attCount()}
 else if(a==='attv')attRowSet(b.closest('[data-row-att]'),b.dataset.v);
 else if(a==='attwa')openAttWa();
 else if(a==='wday'){const v=+b.dataset.v;const d=wellDate||today();wellDate=v===0?today():addDays(d,v)>today()?today():addDays(d,v);render()}
 else if(a==='wremind')openWellRemind();
 else if(a==='gymguide')openGymGuide();
 else if(a==='tsheet')openTestSheet();
 else if(a==='pimport')openPlayersImport();
 else if(a==='backup')backup(b.dataset.from,b.dataset.to);
 else if(a==='lkreset'){$('#lk_color').value='#163C84'}
 else if(a==='stadd'){$('#stList').insertAdjacentHTML('beforeend',stRow({}))}
 else if(a==='stdel'){b.closest('.st-row').remove()}
 else if(a==='seasnew'){if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Seguro? Tocá de nuevo';setTimeout(()=>{b.classList.remove('armed');b.textContent='Empezar temporada nueva'},4000);return}const cur=club.season||{};const st=seasonStart();const hist=[...(Array.isArray(club.seasons)?club.seasons:[]),{name:cur.name||'Temporada '+st.slice(0,4),start:st,end:addDays(today(),-1)}];saveClub({seasons:hist,season:{name:'',start:today(),end:''}},'Temporada nueva desde hoy. La anterior quedó guardada abajo.');document.activeElement&&document.activeElement.blur();render()}
 else if(a==='waone'){e.preventDefault();const t=($('#wa_staff')||{}).value||'';const w=window.open(waHref(t,b.dataset.ph),'_blank','noopener');if(!w)location.href=waHref(t,b.dataset.ph)}
 else if(a==='mview'){if(e.target.closest('.acts'))return;openMatch(b.dataset.id)}
 else if(a==='mtsheet'){e.stopPropagation();openMatchSheet(b.dataset.id)}
 else if(a==='mconv'){e.stopPropagation();openConv(b.dataset.id)}
 else if(a==='rival')openRivalNote(b.dataset.id);
 else if(a==='msrole'){if(!MS)return;MS.rows[b.dataset.id].st=b.dataset.v;renderMatchSheet()}
 else if(a==='mssubadd'){if(!MS)return;MS.subs.push({min:'',out:'',in:'',why:''});renderMatchSheet()}
 else if(a==='mssubdel'){if(!MS)return;MS.subs.splice(+b.dataset.i,1);renderMatchSheet()}
 else if(a==='mxls')mXls();
 else if(a==='mpdf')mPdf();
 else if(a==='injview'){if(e.target.closest('.acts'))return;openInjury(b.dataset.id)}
 else if(a==='injstep')injStep(b.dataset.id,b.dataset.k);
 else if(a==='injlogdel')injLogDel(b.dataset.id,b.dataset.k);
 else if(a==='injmsg')openInjMsg(b.dataset.id);
 else if(a==='injxls')injXls();
 else if(a==='injpdf')injPdf();
 else if(a==='wellinj'){e.stopPropagation();const pid=b.dataset.id;const w=wellOf(pid,wellDate||today());const pz=w&&w.painZone||'';const ZL=['Isquiotibiales','Cuádriceps','Aductores','Gemelo','Tobillo','Rodilla','Cadera','Espalda','Hombro','Pie','Cabeza'];const z=ZL.find(x=>noAcc(pz).includes(noAcc(x).slice(0,5)))||pz;openForm('injuries',null,{pre:pid,tpl:{zone:z,status:'Activa',side:/izq/i.test(pz)?'Izquierdo':/der/i.test(pz)?'Derecho':'',notes:`Avisó dolor en bienestar varios días seguidos (${pz}).`}})}
 else if(a==='tsbat'){const B=TBAT.find(x=>x[0]===b.dataset.k);if(B){B[1].forEach(n=>{if(!TS.tests.includes(n))TS.tests.push(n)});renderTestSheet()}}
 else if(a==='tsdel'){TS.tests=TS.tests.filter(n=>n!==b.dataset.k);renderTestSheet()}
 else if(a==='tsclose'){if(TS&&Object.values(TS.vals).some(v=>String(v).trim())&&!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Salir sin guardar?';return}TS=null;closeModal()}
 else if(a==='tcard'){e.stopPropagation();openTestCard(b.dataset.id)}
 else if(a==='txls')testsXls();
 else if(a==='gprev'){const r=PREV[+b.dataset.i];if(!r||S.routines.some(q=>q.name===r.name))return;setDoc(doc(collection(db,'routines')),{...r,exercises:r.exercises.map(x=>({...x})),phases:(r.phases||[]).map(x=>({...x})),assigned:[],by:me.uid,at:new Date().toISOString()}).catch(err=>toast(errMsg(err)));toast('Rutina copiada a Rutinas');setTimeout(openGymGuide,80)}
 else if(a==='rdup'){const r=S.routines.find(x=>x.id===b.dataset.id);if(r){closeDoc();openForm(isGym(r)?'gymroutines':'routines',null,{copy:r.id})}}
 else if(a==='rutgym'){rutF='gym';tab='routines';render()}
 else if(a==='gymremind')openGymRemind();
 else if(a==='gymxls')gymXls();
 else if(a==='wxls')wellXls();
 else if(a==='attxls')attXls();
 else if(a==='attpdf')attPdf();
 else if(a==='pconf'){const row=b.closest('.conf-it');if(b.dataset.v==='Voy')sendConf(row,true);else row.querySelector('.conf-why').hidden=false}
 else if(a==='pconfno')sendConf(b.closest('.conf-it'),false);
 else if(a==='gtab')setGTab(b.dataset.k);
 else if(a==='gnote')openGNote(b.dataset.k);
 else if(a==='gadd')openGAdd(b);
 else if(a==='gpdf')guidePDF(b.dataset.k);
 else if(a==='lpat'){libPat=b.dataset.k;render()}
 else if(a==='libnew')openLibEdit(null);
 else if(a==='libedit'){closeDoc();openLibEdit(b.dataset.id)}
 else if(a==='libview'){if(e.target.closest('.acts')&&!b.classList.contains('lib-nbb'))return;openLibView(b.dataset.id)}
 else if(a==='libtor'){e.stopPropagation();openLibToRoutine(b.dataset.id)}
 else if(a==='libpdf')libPdf();
 else if(a==='libclear'){libQ='';libLvl='';libF='';libZone='';render()}
 else if(a==='libadd'){const ex=libAll().find(v=>v.id===$('#lp_ex').value);if(!ex)return;const box=document.querySelector('[data-rows="exercises"]');const first=box.querySelector('[data-row]');if(first&&box.children.length===1&&!first.querySelector('[data-c="name"]').value.trim())first.remove();box.insertAdjacentHTML('beforeend',rowCard('exercises',{name:ex.name,notes:ex.cue,video:ex.video,img:ex.img},0));renumRows(box);hydrateMedia(box);toast('Agregado: '+ex.name)}
 else if(a==='gyear')openGuideYear(b.dataset.k);
 else if(a==='gwarm')addWarmRoutine();
 else if(a==='feedall'){feedAll=!feedAll;render()}
 else if(a==='todaytpl'){const e=todayPlan();openForm('sessions',null,{tpl:sessionFor(e,gPer()),date:today()})}
 else if(a==='rcsess')rcSession();
 else if(a==='gmicro'){e.stopPropagation();openGuideMicro(b.dataset.id)}
 else if(a==='gtpl'){openForm('sessions',null,{tpl:sessionFor({key:b.dataset.k},gPer())})}
 else if(a==='ggym'){const r=GYM[+b.dataset.p].routines[+b.dataset.i];if(S.routines.some(q=>q.name===r.name)){toast('Esa rutina ya está en Gimnasio.');return}setDoc(doc(collection(db,'routines')),{...r,kind:'Gimnasio',target:'Todo el plantel',assigned:[],by:me.uid,at:new Date().toISOString()}).catch(err=>toast(errMsg(err)));toast('Rutina agregada. La encontrás en Gimnasio.');if(!$('#modal').hidden&&$('#mTitle').textContent==='Rutinas de la guía')setTimeout(openGymGuide,80)}
 else if(a==='links')openLinks();
 else if(a==='plink')openLinks(b.dataset.id);
 else if(a==='copyurl'){const done=()=>toast('Link copiado');navigator.clipboard?navigator.clipboard.writeText(b.dataset.url).then(done).catch(()=>toast('No se pudo copiar. Mantené apretado el link para copiarlo.')):toast('No se pudo copiar.')}
 else if(a==='userpe'){$('#att_rpe').value=b.dataset.v}
 else if(a==='bexit')closeBig();
 else if(a==='bprev')bigGo(-1);
 else if(a==='bnext')bigGo(1);
 else if(a==='btimer')bigToggle();
 else if(a==='breset'){if(BIG){clearInterval(BIG.iv);BIG.run=false;BIG.left=null;bigRender()}}
 else if(a==='player'){if(e.target.closest('.acts'))return;openPlayer(b.dataset.id)}
 else if(a==='close')closeModal();
 else if(a==='pwreset'){if(me)sendPasswordResetEmail(auth,me.email).then(()=>toast('Te mandamos un mail para elegir una contraseña nueva.')).catch(ex=>toast(authMsg(ex)))}
 else if(a==='chk'){const g=document.querySelector(`[data-group="${b.dataset.k}"]`);const md=b.dataset.mode;if(md[0]==='+'){g.querySelectorAll('input').forEach(c=>{const p=pl(c.value);if(!p)return;if(md.startsWith('+line')?lineOf(p)===+md.slice(5):['Lesionado','Readaptación'].includes(availability(p.id)[0]))c.checked=true});updCount(b.dataset.k);return}g.querySelectorAll('input').forEach(c=>{c.checked=(md==='gym'&&(pl(c.value)||{}).gym==='Sí')||b.dataset.mode==='all'||(b.dataset.mode==='avail'&&availability(c.value)[0]==='Disponible')||(b.dataset.mode==='inj'&&['Lesionado','Readaptación'].includes(availability(c.value)[0]))});updCount(b.dataset.k)}
 else if(a==='mode')showLogin(b.dataset.mode);
 else if(a==='logout'){signOut(auth)}
 else if(a==='resend'){if(me)sendEmailVerification(me).then(()=>toast('Mail reenviado.')).catch(ex=>toast(authMsg(ex)))}
 else if(a==='verified'){if(!me)return;b.disabled=true;me.reload().then(()=>me.getIdToken(true)).then(()=>{if(auth.currentUser.emailVerified){me=auth.currentUser;stopData();startAccess()}else{b.disabled=false;toast('Todavía no figura confirmado. Abrí el link del mail y volvé a tocar.')}}).catch(ex=>{b.disabled=false;toast(authMsg(ex))})}
 else if(a==='retry'){if(me){stopData();startAccess()}}
 else if(a==='unmail'){
  if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='¿Confirmar?';setTimeout(()=>{b.classList.remove('armed');b.textContent='Quitar acceso'},4000);return}
  const mail=b.dataset.mail;setDoc(doc(db,'config','access'),{...access,emails:access.emails.filter(x=>x!==mail)}).then(()=>toast('Acceso quitado')).catch(err=>toast(errMsg(err)));
 }
});
function updCount(k){const g=document.querySelector(`[data-group="${k}"]`);const c=$('#cnt_'+k);if(g&&c)c.textContent=g.querySelectorAll('input:checked').length}
document.addEventListener('toggle',e=>{if(e.target&&e.target.id==='gHelp')gHelpOpen=e.target.open},true);
document.addEventListener('change',e=>{
 if(e.target.id==='testFilter'){testFilter=e.target.value;render()}
 if(e.target.id==='injFilter'){injFilter=e.target.value;render()}
 if(e.target.id==='attRange'){attRange=e.target.value;render()}
 if(e.target.id==='wellDate'){wellDate=e.target.value;render()}
 if(e.target.matches&&e.target.matches('[data-imgup]'))uploadRowImage(e.target);
 if(e.target.id==='gPeriod')saveGuide(e.target.value==='auto'?{perAuto:true}:{period:e.target.value,perAuto:false});
 if(e.target.id==='gTabSel')setGTab(e.target.value);
 if(e.target.id==='libLvl'){libLvl=e.target.value;render()}
 if(e.target.id==='libF'){libF=e.target.value;render()}
 if(e.target.id==='libZone'){libZone=e.target.value;render()}
 if(e.target.name==='grpmode'){const bx=e.target.closest('.fld').querySelector('.grp-box');if(bx)bx.hidden=e.target.value!=='grp'}
 if(e.target.id==='f_model'&&e.target.value){const d=($('#f_date')||{}).value;useModel(e.target.value,d)}
 if(e.target.id==='util_ph')saveUtilPhone(e.target.value);
 if(e.target.id==='gModel')saveGuide({model:e.target.value});
 if(e.target.id==='lp_pat')$('#lp_ex').innerHTML=libPickOpts(e.target.value);
 if(e.target.id==='lb_pat')$('#lb_groups').innerHTML=libGroups(e.target.value).map(g=>`<option value="${esc(g)}">`).join('');
 if(e.target.id==='gMatch')saveGuide(e.target.value==='auto'?{mdAuto:true}:{matchDay:+e.target.value,mdAuto:false});
 if(e.target.id==='gMatch2')saveGuide({match2:+e.target.value});
 if(e.target.matches&&e.target.matches('#view [data-gday]'))saveGuide({trainDays:[...document.querySelectorAll('#view [data-gday]:checked')].map(c=>+c.value)});
 if(e.target.id==='gy_kind'){const i=$('#gy_pre');if(e.target.value==='short'){i.value=5;i.disabled=true}else i.disabled=false}
 if(e.target.closest('#gyFrm'))gySum();
 if(e.target.id==='gGps')saveGuide({gps:e.target.checked});
 if(e.target.id==='squadSel'){curSquad=e.target.value;try{localStorage.setItem('ct_squad',curSquad)}catch(_){};derive();render();toast('Plantel: '+sqName())}
 if(e.target.id==='plF'){plF=e.target.value;const l=$('#plList');if(l){l.innerHTML=plRows();hydrateMedia(l)}}
 if(['rc_base','rc_pre','rc_sh'].includes(e.target.id))rcInput(e.target);
 if(e.target.closest('#gmFrm')&&e.target.tagName==='SELECT')gmRender();
 if(e.target.id==='gymFilter'){gymFilter=e.target.value;render()}
 if(e.target.matches&&e.target.matches('[data-reason]')){const r=e.target.closest('[data-row-att]');r.querySelector('[data-att]').value=e.target.value;attCount()}
 if(e.target.name==='attview'){attView=e.target.value;render()}
 if(e.target.name==='rutf'){rutF=e.target.value;render()}
 if(e.target.name==='testview'){testView=e.target.value;render()}
 if(e.target.name==='injview'){injView=e.target.value;render()}
 if(e.target.name==='mview'){mView=e.target.value;render()}
 if(e.target.name==='sview'){sView=e.target.value;render()}
 if(e.target.name==='conp'){CONP=e.target.value;render()}
 if(e.target.id==='mgC'){MGF.c=e.target.value;render()}
 if(e.target.id==='mgV'){MGF.v=e.target.value;render()}
 if(e.target.name==='pim_order'){PIM.order=e.target.value;pimPreview()}
 if(e.target.dataset&&e.target.dataset.alert){const off=new Set(club.alertsOff||[]);if(e.target.checked)off.delete(e.target.dataset.alert);else off.add(e.target.dataset.alert);saveClub({alertsOff:[...off]})}
 if(e.target.id==='yLimit'){club={...club,yellowLimit:+e.target.value};setDoc(doc(db,'config','club'),{...club}).catch(()=>{});render()}
 if(MS&&e.target.closest&&e.target.closest('#msFrm')){msInput(e.target);if(e.target.dataset.subk==='out'||e.target.dataset.subk==='in')renderMatchSheet()}
 if(e.target.id==='cmpA'){cmpA=e.target.value;render()}
 if(e.target.id==='perfPid'){perfPid=e.target.value;render()}
 if(e.target.id==='smF'){const nf=e.target.value;smDo(M=>{if(nf===M.f)return false;smRemap(M,nf)})}
 if(e.target.dataset&&e.target.dataset.smst){const id=e.target.dataset.smst,v=e.target.value;smDo(M=>{if(v)M.st[id]=v;else delete M.st[id]})}
 if(e.target.dataset&&e.target.dataset.smadd!==undefined&&e.target.value){const i=+e.target.dataset.smadd,id=e.target.value;smDo(M=>{M.slots=M.slots.map(L=>L.filter(x=>x!==id));M.slots[i].push(id)})}
 if(e.target.dataset&&e.target.dataset.smput&&e.target.value!==''){const id=e.target.dataset.smput,i=+e.target.value;smDo(M=>{M.slots=M.slots.map(L=>L.filter(x=>x!==id));M.slots[i].push(id)})}
 if(e.target.id==='bd_f'&&BD){bdPush();const of=BD.b.f;BD.b.f=e.target.value;const F=BD_FIELDS[BD.b.f],O=BD_FIELDS[of];if(F&&O&&of!==BD.b.f){const kx=F.w/O.w,ky=F.h/O.h;BD.b.items=BD.b.items.map(it=>'x' in it?{...it,x:Math.round(it.x*kx*10)/10,y:Math.round(it.y*ky*10)/10}:{...it,x1:Math.round(it.x1*kx*10)/10,y1:Math.round(it.y1*ky*10)/10,x2:Math.round(it.x2*kx*10)/10,y2:Math.round(it.y2*ky*10)/10})}bdRender()}
 if(e.target.id==='lu_f'&&LU){const old=FORMS[LU.f];LU.f=e.target.value;const F=FORMS[LU.f];const keep=LU.l.slice();LU.l=Array(11).fill('');const used=new Set();F.forEach((s,i)=>{const j=old.findIndex((o,k)=>o[2]===s[2]&&keep[k]&&!used.has(k));if(j>=0){LU.l[i]=keep[j];used.add(j)}});keep.forEach((pid,k)=>{if(pid&&!used.has(k)){const i=LU.l.indexOf('');if(i>=0)LU.l[i]=pid}});luRender()}
 if(e.target.dataset&&e.target.dataset.lu!==undefined&&LU){const i=+e.target.dataset.lu,v=e.target.value;const j=LU.l.indexOf(v);if(v&&j>=0&&j!==i)LU.l[j]=LU.l[i];LU.l[i]=v;luRender()}
 if(e.target.id==='tagFk'||e.target.id==='tagFp'){TAGF[e.target.id==='tagFk'?'k':'p']=e.target.value;const m=S.matches.find(x=>x.id===MV_ID);if(m&&$('#mtags'))$('#mtags').innerHTML=tagsHTML(m)}
 if(e.target.dataset&&e.target.dataset.close){toggleClose(e.target.dataset.close,e.target.checked)}
 if(e.target.id==='cmpB'){cmpB=e.target.value;render()}
 if(e.target.id==='ts_date'&&TS){TS.date=e.target.value}
 if(e.target.id==='ts_add'&&TS&&e.target.value){TS.tests.push(e.target.value);renderTestSheet()}
 if(e.target.id==='rutCat'){rutCat=e.target.value;render()}
 if(e.target.name==='wellview'){wellView=e.target.value;render()}
 if(e.target.id==='wellSpan'){wellSpan=+e.target.value;render()}
 if(e.target.id==='attFrom'){attFrom=e.target.value;render()}
 if(e.target.id==='attTo'){attTo=e.target.value;render()}
 const g=e.target.closest('[data-group]');if(g)updCount(g.dataset.group);
});
document.addEventListener('input',e=>{
 const id=e.target.id||'';
 if(['rc_work','rc_pct','rc_rest','rc_try'].includes(id))rcInput(e.target);
 if(id.startsWith('ssg_')){SSGC[id.slice(4)]=e.target.value;const o=$('#ssgOut');if(o)o.innerHTML=ssgOutHTML()}
 if(id==='wa_txt'){const l=$('#waLink');if(l)l.href='https://wa.me/?text='+encodeURIComponent(e.target.value)}
 if(e.target.dataset&&e.target.dataset.ts!==undefined&&TS){TS.vals[e.target.dataset.ts]=e.target.value}
 if(id==='f_test'){const m=tmeta(e.target.value);const u=$('#f_unit');if(m&&u)u.value=m.unit}
 if(MS&&e.target.closest&&e.target.closest('#msFrm'))msInput(e.target);
 if(id==='pim_txt')pimPreview();
 if(id==='bd_lbl'&&BD&&BD.sel!=null){const it=BD.b.items[BD.sel];if(it){if(!BD.lblEdit){bdPush();BD.lblEdit=BD.sel}it.n=e.target.value;bdDraw()}}
 if(id==='rutQ'){rutQ=e.target.value;const l=$('#rutList');if(l){const tmp=document.createElement('div');tmp.innerHTML=vRoutines();l.replaceWith(tmp.querySelector('#rutList'))}}
 if(id==='libQ'){libQ=e.target.value;const l=$('#libList');if(l){const tmp=document.createElement('div');tmp.innerHTML=vLib();const nl=tmp.querySelector('#libList');l.replaceWith(nl);hydrateMedia(nl)}}
 if(id==='sesQ'){sesQ=e.target.value;const l=$('#sesList');if(l)l.innerHTML=sesLists()}
 if(id==='tpickQ')tpickRender();
 if(id==='wa_util'||id==='util_ph'){const l=$('#waUtil');if(l)l.href=waHref($('#wa_util').value,($('#util_ph').value||'').replace(/\D/g,''))}
 if(id==='wa_staff'){const l=$('#waStaff');if(l)l.href=waHref(e.target.value)}
 if(id==='plQ'){plQ=e.target.value;const l=$('#plList');if(l){l.innerHTML=plRows();hydrateMedia(l)}}
 if(id==='rm_kg'||id==='rm_reps'){RM[id.slice(3)]=e.target.value;const o=$('#rmOut');if(o)o.innerHTML=rmOutHTML()}
});
document.addEventListener('submit',e=>{
 const id=e.target.id;
 if(id==='authFrm')return onAuthForm(e);
 if(id==='frm')return submitForm(e);
 if(id==='attFrm')return saveAtt(e);
 if(id==='pimFrm'){e.preventDefault();return savePlayersImport()}
 if(id==='msFrm'){e.preventDefault();return saveMatchSheet()}
 if(id==='rvFrm'){e.preventDefault();return saveRivalNote(e.target)}
 if(id==='injLogFrm'){e.preventDefault();return injLogAdd(e.target)}
 if(id==='tsFrm'){e.preventDefault();return saveTestSheet()}
 if(id==='ltrFrm'){e.preventDefault();return saveLibToRoutine(e.target)}
 if(id==='gymLogFrm')return sendGymLog(e);
 if(id==='smFrm'){e.preventDefault();return saveModel(e.target)}
 if(id==='luFrm'){e.preventDefault();return saveLineup()}
 if(id==='spFrm'){e.preventDefault();return saveSpaces()}
 if(id==='smIncFrm'){e.preventDefault();return saveSmInc()}
 if(id==='lvFrm'){e.preventDefault();return lvStart()}
 if(id==='goalFrm'){e.preventDefault();const sc=$('#doc').scrollTop;saveGoal(e.target);setTimeout(()=>{$('#doc').scrollTop=sc},140);return}
 if(id==='sancFrm'){e.preventDefault();return saveSanc(e.target)}
 if(id==='evFrm'){e.preventDefault();return saveEvent(e.target)}
 if(id==='prFrm'){e.preventDefault();return saveProtocol(e.target)}
 if(id==='tagFrm'){e.preventDefault();return saveTag(e.target)}
 if(id==='pdFrm'){e.preventDefault();const d=$('#pd_d').value;if(d&&d<=today()){toast('Elegí una fecha futura.');return}saveClub({preStart:d||''},d?'Fecha guardada':'Fecha borrada');closeModal();render();return}
 if(id==='vacFrm'){e.preventDefault();return saveVacPlan()}
 if(id==='cnFrm'){e.preventDefault();const C=club.close||{};saveClub({close:{...C,notes:$('#cn_txt').value.trim()}},'Conclusiones guardadas');closeModal();return openSeasonReport()}
 if(id==='dupFrm'){e.preventDefault();const d=$('#dup_d').value;if(!d){toast('Elegí la fecha.');return}const sid=e.target.dataset.id;closeModal();return openForm('sessions',null,{copy:sid,date:d})}
 if(id==='gnFrm'){e.preventDefault();return saveGNote(e.target)}
 if(id==='gaFrm'){e.preventDefault();return saveGAdd(e.target)}
 if(id==='cxFrm'){e.preventDefault();return saveCancel(e.target)}
 if(id==='mvFrm'){e.preventDefault();return saveMove(e.target)}
 if(id==='gyFrm')return createYear(e);
 if(id==='libFrm')return saveLib(e);
 if(id==='gmFrm')return createGuideSessions(e);
 if(id==='wellFrm'){e.preventDefault();return sendCheckin('well')}
 if(id==='rpeFrm'){e.preventDefault();return sendCheckin('rpe')}
 if(id==='bajaFrm'){e.preventDefault();doBaja(e.target);return}
 if(id==='sqFrm'){e.preventDefault();saveSquads();return}
 if(id==='lookFrm'){e.preventDefault();const lg=$('#lookFrm .imgfld input[type=hidden]').value;saveClub({short:$('#lk_short').value.trim(),color:$('#lk_color').value,logo:okMedia(lg)?lg:''},'Guardado');lookKey='';applyClubLook();return}
 if(id==='seasFrm'){e.preventDefault();const st=$('#ss_start').value,en=$('#ss_end').value;if(st&&en&&en<st){toast('La fecha de fin es anterior al inicio.');return}saveClub({season:{name:$('#ss_name').value.trim(),start:st,end:en},preStart:$('#ss_pre').value||''},'Temporada guardada');document.activeElement&&document.activeElement.blur();render();return}
 if(id==='genFrm'){e.preventDefault();const days=[...document.querySelectorAll('[data-genday]:checked')].map(c=>+c.value);const td={};document.querySelectorAll('[data-tcat]').forEach(i=>{const v=+i.value;if(v>0)td[i.dataset.tcat]=v*7});club={...club,guide:{...gset(),trainDays:days.length?days:gset().trainDays,time:$('#gen_time').value||gset().time}};saveClub({yellowLimit:+$('#gen_y').value,utilPhone:String($('#gen_util').value||'').replace(/[^\d]/g,''),testDays:td},'Ajustes guardados');return}
 if(id==='staffFrm'){e.preventDefault();const L=[...document.querySelectorAll('#stList .st-row')].map(r=>({name:r.querySelector('[data-st=name]').value.trim(),role:r.querySelector('[data-st=role]').value.trim(),phone:r.querySelector('[data-st=phone]').value.trim()})).filter(x=>x.name);saveClub({staff:L},'Contactos guardados');return}
 if(id==='clubFrm'){e.preventDefault();const name=$('#clubIn').value.trim();if(!name){toast('Escribí el nombre del equipo.');return}
  document.activeElement&&document.activeElement.blur();
  setDoc(doc(db,'config','club'),{...club,name,editBy:me.uid,editAt:new Date().toISOString()}).catch(err=>toast(errMsg(err)));toast('Nombre del equipo actualizado')}
 if(id==='meFrm'){e.preventDefault();const name=$('#meName').value.trim();if(!name){toast('Escribí tu nombre.');return}
  document.activeElement&&document.activeElement.blur();
  updateProfile(auth.currentUser,{displayName:name}).then(()=>{me=auth.currentUser;return setDoc(doc(db,'members',me.uid),{name,email:me.email.toLowerCase(),seen:new Date().toISOString()})}).then(()=>{toast('Nombre actualizado');render()}).catch(err=>toast(errMsg(err)))}
 if(id==='accFrm'){e.preventDefault();const mail=$('#accMail').value.trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)){toast('Escribí un mail válido.');return}
  if(access.emails.includes(mail)){toast('Ese mail ya tiene acceso.');return}
  setDoc(doc(db,'config','access'),{...access,emails:[...access.emails,mail]}).then(()=>toast('Mail habilitado')).catch(err=>toast(errMsg(err)));$('#accMail').value=''}
});
document.addEventListener('keydown',e=>{
 if(BIG){if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();bigGo(1)}else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();bigGo(-1)}else if(e.key===' '&&!e.target.closest('button')){e.preventDefault();bigToggle()}else if(e.key==='Escape')closeBig();return}
 if(e.key!=='Escape')return;
 if(BD){if(!BD.dirty)closeBoard();return}
 if(!$('#modal').hidden)closeModal();else if(!publicMode)closeDoc();
});
let tx=null;
document.addEventListener('touchstart',e=>{if(BIG&&e.touches.length===1)tx=e.touches[0].clientX},{passive:true});
document.addEventListener('touchend',e=>{if(!BIG||tx==null)return;const dx=e.changedTouches[0].clientX-tx;tx=null;if(e.target.closest('button'))return;if(Math.abs(dx)>70)bigGo(dx<0?1:-1)},{passive:true});
try{const t=localStorage.getItem('ct_tab');if(t)tab=t}catch(_){}
window.addEventListener('hashchange',()=>{if(/^#[rj]-/.test(location.hash)||publicMode)location.reload()});
if(pubMatch)showPublic(pubMatch[1],pubMatch[2]);else if(plMatch)showPlayer(plMatch[1]);
