
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const TYPES={tarjeta:['Tarjetas',[['numero','Número',1],['titular','Titular'],['vence','Vence (MM/AA)'],['pin','PIN',1],['cvc','Código de seguridad',1],['nota','Nota',0,1]]],
 pin:['PIN de chip',[['usuario','Número o usuario'],['pin','PIN',1],['puk','PUK',1],['nota','Nota',0,1]]],
 correo:['Correos',[['usuario','Correo'],['clave','Contraseña',1],['pin','PIN',1],['nota','Nota',0,1]]],
 web:['Páginas web',[['url','Dirección web'],['usuario','Usuario'],['clave','Contraseña',1],['pin','PIN',1],['nota','Nota',0,1]]],
 doc:['Documentos y carnés',[['codigo','Número o código'],['nota','Nota',0,1]]]};
const FIELDS=Object.fromEntries(Object.values(TYPES).flatMap(t=>t[1].map(f=>[f[0],f])));
const defFields=t=>TYPES[t][1].map(([k,l,sec,long])=>({k,l,s:!!sec,long:!!long}));
const fieldsOf=i=>{const c=catOf(i.cat),base=c.fields.filter(f=>!f.off),all=[...c.fields,...data.cats.flatMap(x=>x.fields)];
 const more=Object.keys(i.campos).filter(k=>i.campos[k]&&!base.some(f=>f.k===k)).map(k=>all.find(f=>f.k===k)||(FIELDS[k]?{k,l:FIELDS[k][1],s:!!FIELDS[k][2],long:!!FIELDS[k][3]}:{k,l:'Campo',s:true}));
 return [...base,...more].map(f=>[f.k,f.l,f.s,f.long])};
const opt=(c,o)=>c.opts[o]!==false;
const OPTS=[['fotos','Añadir fotos'],['vence','Fecha de vencimiento'],['fav','Marcar como favorita'],['gen','Generar contraseña segura'],['extra','Botón «Añadir campo» en cada clave']];
function migrate(d){d.folders=d.folders||['Personal','Iglesia'];d.cats=d.cats||Object.entries(TYPES).map(([k,t])=>({id:k,nombre:t[0],tpl:k}));d.items.forEach(i=>{i.cat=i.cat||i.tipo;i.extra=i.extra||[]});d.cats.forEach(c=>{c.fields=c.fields||defFields(c.tpl);c.opts=c.opts||{}});space=d.folders.includes(d.last)?d.last:d.folders.includes(space)?space:d.folders[0];return d}
const catOf=c=>data.cats.find(x=>x.id===c)||data.cats[0];
const CCSI={id:'ccsi',nombre:'CCSI · Centre de Contact Suisses-Immigrés',dir:'Route des Acacias 25, 1227 Les Acacias',tel:'022 304 48 60',web:'https://ccsi.ch/horaires/',horas:'Ventanilla y teléfono\nLun, mié, jue: 9:30–12:30 y 13:30–17:00\nMartes: 13:30–17:00\nViernes: 9:30–12:30\nSolo teléfono (lun, mié, jue, vie): 8:30–9:30\n(ccsi.ch/horaires, consultado 03.12.2026)'};
const fresh=()=>({items:[],avisos:[],lugares:[{...CCSI}],lockMin:1});
let key=null,salt=null,data=null,view={n:'inicio'},space='Personal',q='',form=null,memory=null,persists=true,dl=null;
dl={async save({filename,data}){const type=filename.endsWith('.ics')?'text/calendar':'application/json',file=new File([data],filename,{type});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e.name==='AbortError')throw e}}
 const u=URL.createObjectURL(file),a=document.createElement('a');a.href=u;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000)}};
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});

/* ---- almacenamiento ---- */
function idb(mode,fn){return new Promise((ok,no)=>{const r=indexedDB.open('mi-boveda',1);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onerror=()=>no(r.error);r.onsuccess=()=>{const t=r.result.transaction('s',mode),rq=fn(t.objectStore('s'));t.oncomplete=()=>{r.result.close();ok(rq.result)};t.onerror=t.onabort=()=>{r.result.close();no(t.error)}}})}
async function readBox(){try{return await idb('readonly',s=>s.get('box'))||null}catch(e){persists=false;return memory}}
async function writeBox(b){memory=b;try{await idb('readwrite',s=>s.put(b,'box'));persists=true}catch(e){persists=false}}
async function wipeBox(){memory=null;try{await idb('readwrite',s=>s.delete('box'))}catch(e){}await faceOff()}

/* ---- Face ID (llave de acceso con PRF) ---- */
const canFace=()=>!!(window.PublicKeyCredential&&navigator.credentials);
async function readFace(){try{return await idb('readonly',s=>s.get('face'))||null}catch(e){return null}}
async function faceOff(){try{await idb('readwrite',s=>s.delete('face'))}catch(e){}}
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
async function prfGet(credId,psalt){const c=await navigator.credentials.get({publicKey:{challenge:rand(32),allowCredentials:[{type:'public-key',id:credId}],userVerification:'required',extensions:{prf:{eval:{first:psalt}}}}});const out=c.getClientExtensionResults().prf?.results?.first;if(!out)throw new Error('sin-prf');return out}
async function wrapKey(prf){const base=await crypto.subtle.importKey('raw',prf,'HKDF',false,['deriveKey']);return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:new TextEncoder().encode('mi-boveda-faceid')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function rawKey(pw,s){const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},base,256))}
async function faceFinish(raw,credId,psalt,prf,boxSalt){const iv=rand(12),w=await crypto.subtle.encrypt({name:'AES-GCM',iv},await wrapKey(prf),raw);raw.fill(0);await idb('readwrite',s=>s.put({salt:boxSalt,id:b64(credId),psalt:b64(psalt),iv:b64(iv),w:b64(w)},'face'))}
async function faceUnlock(){const f=await readFace(),box=await readBox();if(!f||!box||f.salt!==box.salt)throw 0;const prf=await prfGet(un(f.id),un(f.psalt));const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:un(f.iv)},await wrapKey(prf),un(f.w));const k=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);new Uint8Array(raw).fill(0);const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:un(box.iv)},k,un(box.data));key=k;salt=un(box.salt);data=migrate(JSON.parse(new TextDecoder().decode(p)));afterOpen()}
function faceSetup(){over(`<form class="card" id="fs"><b>Activar Face ID</b><label>Escribe tu clave maestra<input id="fpw" type="password" autocomplete="off" required></label><div class="m">La clave maestra sigue siendo necesaria como respaldo. Quien pueda desbloquear tu iPhone con Face ID o su código podrá abrir la bóveda.</div><div class="row"><button type="button" class="sec" data-a="no">Cancelar</button><button class="btn" id="fgo">Continuar</button></div></form>`);
 $('#fs').onsubmit=async e=>{e.preventDefault();const pw=$('#fpw').value,btn=$('#fgo');btn.disabled=true;btn.textContent='Un momento…';let raw,box;
  try{await chain;box=await readBox();await open_(box,pw);raw=await rawKey(pw,un(box.salt))}catch(x){toast('Clave incorrecta');btn.disabled=false;btn.textContent='Continuar';return}
  over(`<div class="card"><b>Último paso</b><div class="m">Pulsa el botón y confirma con Face ID. Si lo pide dos veces, es normal.</div><div class="row"><button class="sec" data-a="no">Cancelar</button><button class="btn" id="fmk">Usar Face ID</button></div></div>`);
  let made=null;
  $('#fmk').onclick=async()=>{const b=$('#fmk');b.disabled=true;
   try{if(!made){const psalt=rand(32);const c=await navigator.credentials.create({publicKey:{challenge:rand(32),rp:{name:'Mi Bóveda'},user:{id:rand(16),name:'Mi Bóveda',displayName:'Mi Bóveda'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'},extensions:{prf:{eval:{first:psalt}}}}});
      const res=c.getClientExtensionResults().prf;made={id:new Uint8Array(c.rawId),psalt,prf:res?.results?.first};if(!made.prf&&res&&res.enabled===false)throw new Error('sin-prf')}
    const prf=made.prf||await prfGet(made.id,made.psalt);if(!data)return;await faceFinish(raw,made.id,made.psalt,prf,box.salt);shut();render();toast('Face ID activado')}
   catch(x){b.disabled=false;if(x.message==='sin-prf'){shut();toast('Este iPhone no permite usar Face ID aquí. Sigue con tu clave.')}else if(made){b.textContent='Confirmar otra vez'}else toast('No se activó Face ID')}}}}

/* ---- cifrado ---- */
const b64=u=>{let s='';const a=new Uint8Array(u);for(let i=0;i<a.length;i+=32768)s+=String.fromCharCode(...a.subarray(i,i+32768));return btoa(s)};
const un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pw,s){const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function seal(k,s,obj){const iv=crypto.getRandomValues(new Uint8Array(12));const c=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(JSON.stringify(obj)));return {app:'mi-boveda',v:1,salt:b64(s),iv:b64(iv),data:b64(c)}}
async function open_(box,pw){const s=un(box.salt),k=await derive(pw,s);const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:un(box.iv)},k,un(box.data));return {k,s,obj:JSON.parse(new TextDecoder().decode(p))}}
let chain=Promise.resolve();
function save(){const k=key,s=salt,snap=JSON.parse(JSON.stringify(data));chain=chain.then(async()=>{await writeBox(await seal(k,s,snap));if(!persists)toast('Aviso: no se están guardando los datos')}).catch(()=>toast('No se pudo guardar'));return chain}

/* ---- utilidades ---- */
let tt;function toast(t){const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(tt);tt=setTimeout(()=>e.style.display='none',3200)}
function over(html){const o=$('#over');o.innerHTML=html;o.style.display='flex'}
function shut(){const o=$('#over');o.style.display='none';o.innerHTML=''}
let yes=null;function ask(text,fn){yes=fn;over(`<div class="card"><div>${esc(text)}</div><div class="row"><button class="sec" data-a="no">Cancelar</button><button class="sec bad" data-a="si">Sí</button></div></div>`)}
function saveDraft(){if(data&&form&&view.n==='form'&&$('#fcat')){grab();data.draft=form;save()}}
function afterOpen(){if(data.draft){form=data.draft;view={n:'form'};render();toast('Recuperé lo que no habías guardado')}else{view={n:'inicio'};render()}}
function lock(){saveDraft();key=salt=data=form=null;q='';view={n:'inicio'};shut();start()}
const days=d=>Math.round((new Date(d+'T00:00:00')-new Date(new Date().toDateString()))/864e5);
const nice=d=>d?d.split('-').reverse().join('.'):'';
const when=n=>n<0?'ya pasó':n===0?'hoy':n===1?'mañana':'en '+n+' días';
function alerts(){return [...data.avisos.map(a=>({t:a.titulo,d:a.fecha,h:a.hora,aid:a.id})),...data.items.filter(i=>i.expira).map(i=>({t:'Vence: '+i.titulo,d:i.expira,iid:i.id}))].sort((a,b)=>a.d.localeCompare(b.d))}

/* ---- entrada ---- */
async function start(){
 $('#nav').hidden=true;app.innerHTML='';await chain;const box=await readBox(),f=box&&canFace()?await readFace():null,face=f&&f.salt===box.salt;if(data)return;
 app.innerHTML=`<div class="c" style="padding-top:30px"><div style="font-size:56px" aria-hidden="true">🔐</div><h1>Mi Bóveda</h1><div class="m">Tus claves, cifradas en este teléfono.</div></div>
 ${face?'<button class="btn" id="fid">Entrar con Face ID</button>':''}
 <form id="entry" style="display:flex;flex-direction:column;gap:12px">
 <label>${box?'Clave maestra':'Crea tu clave maestra (mínimo 10 caracteres)'}<input id="pw" type="password" autocomplete="off" required></label>
 ${box?'':'<label>Repítela<input id="pw2" type="password" autocomplete="off" required></label>'}
 <button class="btn" id="go">${box?'Abrir':'Crear mi bóveda'}</button></form>
 <div class="warn">Si olvidas la clave maestra, nadie puede recuperar tus datos.</div>
 ${box?'':restoreBtn('Restaurar desde una copia')}`;
 lastKey='';enter('entrada');
 if(face)$('#fid').onclick=async()=>{try{await faceUnlock()}catch(x){toast('No se pudo con Face ID. Usa tu clave.')}};
 $('#entry').onsubmit=async e=>{e.preventDefault();const pw=$('#pw').value,btn=$('#go');
  if(!box){if(pw.length<10)return toast('Mínimo 10 caracteres');if(pw!==$('#pw2').value)return toast('Las dos claves no son iguales')}
  if(!window.crypto||!crypto.subtle)return toast('Este navegador no permite cifrar');
  btn.disabled=true;btn.textContent='Un momento…';
  try{if(box){const r=await open_(box,pw);key=r.k;salt=r.s;data=migrate(r.obj)}else{salt=crypto.getRandomValues(new Uint8Array(16));key=await derive(pw,salt);data=migrate(fresh());await save()}afterOpen()}
  catch(err){toast('Clave incorrecta');btn.disabled=false;btn.textContent='Abrir'}};
}

/* ---- pantallas ---- */
const swipe=(front,acts)=>`<div class="sw"><div class="acts">${acts}</div>${front}</div>`;
const sbtn=(label,attrs,del)=>`<button class="${del?'del':''}" ${attrs}>${label}</button>`;
const restoreBtn=t=>`<label class="sec" style="display:flex;align-items:center;justify-content:center;color:#EEF3F7">${t}<input type="file" id="restore" accept=".json,application/json" hidden></label>`;
function needPw(text,then){over(`<form class="card" id="np"><div>${text}</div><label>Escribe tu clave maestra<input id="npw" type="password" autocomplete="off" required></label><div class="row"><button type="button" class="sec" data-a="no">Cancelar</button><button class="btn" id="ngo">Continuar</button></div></form>`);
 $('#np').onsubmit=async e=>{e.preventDefault();const b=$('#ngo');b.disabled=true;b.textContent='Un momento…';try{await chain;await open_(await readBox(),$('#npw').value)}catch(x){toast('Clave incorrecta');b.disabled=false;b.textContent='Continuar';return}if(data)then()}}
const itemBtn=(i,where)=>swipe(`<button class="item front" data-a="ver" data-id="${i.id}"><span><b>${esc(i.titulo)}</b><small class="m">${where===true?esc(i.espacio)+' · ':''}${esc(catOf(i.cat).nombre)}${i.campos.usuario?' · '+esc(i.campos.usuario):''}</small></span>›</button>`,sbtn('Editar',`data-a="swedit" data-id="${i.id}"`)+sbtn('Borrar',`data-a="swdel" data-id="${i.id}"`,1));
const spaceBar=()=>`<div class="chips">${data.folders.map((f,n)=>`<button class="${space===f?'btn':'sec'}" data-a="space" data-n="${n}">${esc(f)}</button>`).join('')}<button class="sec plus" data-a="addfolder" aria-label="Añadir carpeta">+</button></div>`;
function results(){const t=q.trim().toLowerCase(),mine=data.items.filter(i=>i.espacio===space);
 if(t){const r=data.items.filter(i=>(i.titulo+' '+(i.campos.usuario||'')+' '+catOf(i.cat).nombre).toLowerCase().includes(t));return r.map(i=>itemBtn(i,true)).join('')||'<div class="m c">Nada encontrado</div>'}
 const near=alerts().filter(a=>days(a.d)>=0&&days(a.d)<=30),fav=mine.filter(i=>i.fav);
 return `${near.map(a=>`<div class="card soon"><b>⏰ ${esc(a.t)}</b><span class="m">${nice(a.d)} ${esc(a.h||'')} · ${when(days(a.d))}</span></div>`).join('')}
 <div class="grid">${data.cats.map(c=>`<button class="tile" data-a="cat" data-v="${c.id}">${esc(c.nombre)}<small>${mine.filter(i=>i.cat===c.id).length}</small></button>`).join('')}<button class="tile" data-a="addcat" style="border:1px dashed #33465A;background:none">+ Categoría</button></div>
 <button class="sec" data-a="tab" data-v="org">Editar carpetas y categorías</button>
 ${fav.length?'<h2>Favoritas</h2>'+fav.map(i=>itemBtn(i)).join(''):''}`}
function render(){
 if(!data)return start();
 const v=view;let h='';
 if(v.n==='inicio')h=`<div class="row"><h1>Mi Bóveda</h1><button class="sec" style="flex:none" data-a="lock">Bloquear</button></div>${spaceBar()}<input id="q" type="search" placeholder="Buscar en todas las carpetas" aria-label="Buscar en todas las carpetas" value="${esc(q)}"><div id="res" style="display:flex;flex-direction:column;gap:12px">${results()}</div><button class="btn" data-a="new">+ Nueva</button>`;
 if(v.n==='cat'){const c=catOf(v.t),l=data.items.filter(i=>i.espacio===space&&i.cat===c.id);h=`<button class="sec" style="align-self:flex-start" data-a="tab" data-v="inicio">‹ Inicio</button><h1>${esc(c.nombre)}</h1><div class="m">${esc(space)}</div>${l.map(i=>itemBtn(i)).join('')||'<div class="m c">Todavía no hay nada</div>'}<button class="btn" data-a="new" data-v="${c.id}">+ Añadir</button>`}
 if(v.n==='ver'){const i=data.items.find(x=>x.id===v.id);if(!i){view={n:'inicio'};return render()}
  h=`<button class="sec" style="align-self:flex-start" data-a="cat" data-v="${i.cat}">‹ ${esc(catOf(i.cat).nombre)}</button><h1>${esc(i.titulo)}</h1>
  ${i.fotos.map((p,n)=>`<button data-a="zoom" data-n="${n}" style="border:0;background:none;padding:0" aria-label="Ver foto en grande"><img class="ph" src="${p}" alt="Foto ${n+1}"></button>`).join('')}
  ${fieldsOf(i).filter(f=>i.campos[f[0]]).map(([k,l,sec])=>`<div class="card"><span class="m">${l}</span><span class="val" id="v-${k}">${sec?'••••••':esc(i.campos[k])}</span><div class="row">${sec?`<button class="sec" data-a="show" data-k="${k}">Ver u ocultar</button>`:''}<button class="sec" data-a="copy" data-k="${k}">Copiar</button>${k==='codigo'?'<button class="sec" data-a="big">En grande</button>':''}</div></div>`).join('')}
  ${i.extra.map((x,n)=>`<div class="card"><span class="m">${esc(x.l)}</span><span class="val" id="x-${n}">${x.s?'••••••':esc(x.v)}</span><div class="row">${x.s?`<button class="sec" data-a="showx" data-n="${n}">Ver u ocultar</button>`:''}<button class="sec" data-a="copyx" data-n="${n}">Copiar</button></div></div>`).join('')}
  ${i.expira?`<div class="card"><span class="m">Fecha de vencimiento</span><span class="val">${nice(i.expira)} · ${when(days(i.expira))}</span></div>`:''}
  <div class="row"><button class="sec" data-a="edit">Editar</button><button class="sec bad" data-a="del">Borrar</button></div>`}
 if(v.n==='form'){const f=form;h=`<h1>${f.nuevo?'Nueva':'Editar'}</h1><form id="f" style="display:flex;flex-direction:column;gap:12px">
  <label>Categoría<select id="fcat">${data.cats.map(c=>`<option value="${c.id}" ${f.cat===c.id?'selected':''}>${esc(c.nombre)}</option>`).join('')}</select></label>
  <label>Carpeta<select id="fesp">${data.folders.map(x=>`<option value="${esc(x)}" ${f.espacio===x?'selected':''}>${esc(x)}</option>`).join('')}</select></label>
  <label>Nombre<input id="ftit" value="${esc(f.titulo)}" required autocomplete="off"></label>
  ${fieldsOf(f).map(([k,l,sec,long])=>`<label>${l}${long?`<textarea data-f="${k}">${esc(f.campos[k])}</textarea>`:`<input data-f="${k}" value="${esc(f.campos[k])}" autocomplete="off" autocapitalize="off" ${sec?'type="password"':''}>`}</label>${k==='clave'&&opt(catOf(f.cat),'gen')?'<button type="button" class="sec" data-a="gen">Generar contraseña segura</button>':''}`).join('')}
  ${f.extra.map((x,n)=>`<div class="card"><label>Nombre del campo<input data-xl="${n}" value="${esc(x.l)}" placeholder="Ej.: PIN, PUK, pregunta secreta" autocomplete="off"></label><label>Valor<input data-xv="${n}" value="${esc(x.v)}" type="${x.s?'password':'text'}" autocomplete="off" autocapitalize="off"></label><label style="flex-direction:row;align-items:center;gap:10px"><input type="checkbox" data-xs="${n}" style="width:22px;min-height:22px" ${x.s?'checked':''}> Ocultar (secreto)</label><button type="button" class="sec bad" data-a="delx" data-n="${n}">Quitar campo</button></div>`).join('')}
  ${opt(catOf(f.cat),'extra')?'<button type="button" class="sec" data-a="addx">+ Añadir campo (PIN u otro)</button>':''}
  ${opt(catOf(f.cat),'vence')||f.expira?`<label>Fecha de vencimiento (opcional, crea un aviso)<input type="date" id="fexp" value="${esc(f.expira)}"></label>`:''}
  ${f.fotos.map((p,n)=>`<img class="ph" src="${p}" alt="Foto ${n+1}"><button type="button" class="sec bad" data-a="unphoto" data-n="${n}">Quitar foto ${n+1}</button>`).join('')}
  ${f.fotos.length<4&&opt(catOf(f.cat),'fotos')?'<label class="sec" style="display:flex;align-items:center;justify-content:center;color:#EEF3F7">📷 Añadir foto<input type="file" id="fphoto" accept="image/*" hidden></label>':''}
  ${opt(catOf(f.cat),'fav')||f.fav?`<label style="flex-direction:row;align-items:center;gap:10px"><input type="checkbox" id="ffav" style="width:22px;min-height:22px" ${f.fav?'checked':''}> Favorita</label>`:''}
  <div class="row"><button type="button" class="sec" data-a="cancel">Cancelar</button><button class="btn">Guardar</button></div></form>`}
 if(v.n==='org'){const rows=(list,kind)=>list.map((x,n)=>swipe(`<div class="card front"><b>${esc(kind==='f'?x:x.nombre)}</b>${kind==='c'?`<button class="btn" data-a="fields" data-id="${x.id}">Campos y opciones</button>`:''}<div class="row"><button class="sec" data-a="ren" data-k="${kind}" data-n="${n}">Cambiar nombre</button><button class="sec bad" data-a="rm" data-k="${kind}" data-n="${n}">Borrar</button></div></div>`,sbtn('Borrar',`data-a="rm" data-k="${kind}" data-n="${n}"`,1))).join('');
  h=`<button class="sec" style="align-self:flex-start" data-a="tab" data-v="inicio">‹ Inicio</button><h1>Organizar</h1><h2>Carpetas</h2>${rows(data.folders,'f')}<button class="btn" data-a="addfolder">+ Añadir carpeta</button><h2>Categorías</h2>${rows(data.cats,'c')}<button class="btn" data-a="addcat">+ Añadir categoría</button>`}
 if(v.n==='campos'){const c=catOf(v.c),on=c.fields.filter(f=>!f.off),off=c.fields.filter(f=>f.off),chk='style="width:22px;min-height:22px"',lab='style="flex-direction:row;align-items:center;gap:10px;font-size:15px;color:#EEF3F7;min-height:40px"';
  h=`<button class="sec" style="align-self:flex-start" data-a="tab" data-v="org">‹ Organizar</button><h1>${esc(c.nombre)}</h1><div class="m">Elige qué aparece al crear o editar en esta categoría. Lo que ya guardaste no se borra.</div><h2>Campos</h2>
  ${on.map((f,n)=>`<div class="card"><b>${esc(f.l)}</b><label ${lab}><input type="checkbox" data-fs="${f.k}" ${chk} ${f.s?'checked':''}> Oculto (secreto)</label><div class="row">${n?`<button class="sec" style="flex:0 0 52px" data-a="fup" data-k="${f.k}" aria-label="Subir">↑</button>`:''}<button class="sec" data-a="fren" data-k="${f.k}">Renombrar</button><button class="sec bad" data-a="foff" data-k="${f.k}">Quitar</button></div></div>`).join('')||'<div class="m">Sin campos. Solo quedará el nombre.</div>'}
  <button class="btn" data-a="fadd">+ Añadir campo</button>
  ${off.length?`<h2>Quitados</h2>${off.map(f=>`<div class="card"><div class="row"><b>${esc(f.l)}</b><button class="sec" style="flex:none" data-a="fon" data-k="${f.k}">Volver a poner</button></div></div>`).join('')}`:''}
  <h2>Otras opciones</h2><div class="card">${OPTS.map(([o,l])=>`<label ${lab}><input type="checkbox" data-op="${o}" ${chk} ${opt(c,o)?'checked':''}> ${l}</label>`).join('')}</div>`}
 if(v.n==='avisos'){const l=alerts();h=`<h1>Avisos</h1>${l.map(a=>((c)=>a.aid?swipe(c,sbtn('Borrar',`data-a="delav" data-id="${a.aid}"`,1)):c)(`<div class="card ${a.aid?'front ':''}${days(a.d)>=0&&days(a.d)<=30?'soon':''}"><b>${esc(a.t)}</b><span class="m">${nice(a.d)} ${esc(a.h||'')} · ${when(days(a.d))}</span><div class="row">${dl?`<button class="sec" data-a="ics" data-d="${a.d}" data-h="${esc(a.h||'')}" data-t="${esc(a.t)}">Al calendario</button>`:''}${a.aid?`<button class="sec bad" data-a="delav" data-id="${a.aid}">Borrar</button>`:`<button class="sec" data-a="ver" data-id="${a.iid}">Abrir</button>`}</div></div>`)).join('')||'<div class="m c">No hay avisos</div>'}
  <h2>Nuevo aviso</h2><form id="av" style="display:flex;flex-direction:column;gap:12px"><label>Título<input id="at" required></label><div class="row"><label>Fecha<input type="date" id="ad" required></label><label>Hora<input type="time" id="ah"></label></div><button class="btn">Añadir aviso</button></form><div class="m">Los avisos se ven al abrir la app. Para que suene el teléfono, pásalos al calendario con un título discreto.</div>`}
 if(v.n==='lugares')h=`<h1>Lugares importantes</h1>${data.lugares.map(p=>swipe(`<div class="card front"><b>${esc(p.nombre)}</b><span class="m">${esc(p.dir)}</span>${p.tel?`<a href="tel:${esc(p.tel.replace(/[^\d+]/g,''))}">${esc(p.tel)}</a>`:''}<span style="white-space:pre-wrap;font-size:14px">${esc(p.horas)}</span>${/^https:\/\//.test(p.web||'')?`<a href="${esc(p.web)}" target="_blank" rel="noopener noreferrer">Ver la web</a>`:''}<button class="sec bad" data-a="delpl" data-id="${p.id}">Borrar</button></div>`,sbtn('Borrar',`data-a="delpl" data-id="${p.id}"`,1))).join('')}
  <h2>Añadir lugar</h2><form id="pl" style="display:flex;flex-direction:column;gap:12px"><label>Nombre<input id="pn" required></label><label>Dirección<input id="pd"></label><label>Teléfono<input id="pt" type="tel"></label><label>Horarios<textarea id="ph"></textarea></label><label>Web (https://…)<input id="pw_"></label><button class="btn">Guardar lugar</button></form>`;
 if(v.n==='ajustes')h=`<h1>Ajustes</h1><label>Bloquear al salir de la app<select id="lk">${[[0,'Enseguida'],[1,'Después de 1 minuto'],[5,'Después de 5 minutos']].map(([n,t])=>`<option value="${n}" ${data.lockMin===n?'selected':''}>${t}</option>`).join('')}</select></label>
  <h2>Face ID</h2>${canFace()?'<div id="facebox" style="display:flex;flex-direction:column"></div>':'<div class="m">No disponible en este navegador.</div>'}
  <h2>Organizar</h2><button class="sec" data-a="tab" data-v="org">Carpetas, categorías y campos</button>
  <h2>Copia de seguridad</h2><div class="m">El archivo sale cifrado y solo se abre con tu clave maestra.</div>${dl?'<button class="btn" data-a="backup">Guardar copia cifrada</button>':'<div class="warn">La descarga no está disponible en esta vista.</div>'}
  <button class="sec" data-a="askrestore">Restaurar desde una copia</button>
  <button class="sec" data-a="lock">Bloquear ahora</button><button class="sec bad" data-a="wipe">Borrar toda la bóveda</button>
  <div class="warn">Los datos solo están en este teléfono. Si borras la app o el teléfono se pierde, solo los recuperas con una copia.</div>`;
 app.innerHTML=h;opened=sw=null;
 enter([v.n,v.t,v.id,v.c,space].join('|'));
 const nav=$('#nav');nav.hidden=v.n==='form';nav.innerHTML=[['inicio','Claves'],['avisos','Avisos'],['lugares','Lugares'],['ajustes','Ajustes']].map(([k,t])=>`<button data-a="tab" data-v="${k}" class="${v.n===k||(k==='inicio'&&['cat','ver','org','campos'].includes(v.n))?'on':''}">${t}</button>`).join('');
 if(v.n==='inicio')$('#q').oninput=e=>{q=e.target.value;$('#res').innerHTML=results()};
 if(v.n==='form'){$('#f').onsubmit=e=>{e.preventDefault();grab();if(!form.titulo.trim())return toast('Falta el nombre');const {nuevo,...i}=form;i.extra=i.extra.filter(x=>x.v).map(x=>({...x,l:x.l.trim()||'Campo'}));const n=data.items.findIndex(x=>x.id===i.id);n<0?data.items.push(i):data.items[n]=i;space=i.espacio;data.last=space;delete data.draft;form=null;save();go({n:'ver',id:i.id});toast('Guardado y cifrado')};
  $('#fcat').onchange=()=>{grab();render()};document.querySelectorAll('[data-xs]').forEach(c=>c.onchange=()=>{grab();render()});
  const ph=$('#fphoto');if(ph)ph.onchange=async()=>{const file=ph.files[0];if(!file)return;grab();const mine=form;try{const p=await shrink(file);if(form===mine){form.fotos.push(p);render()}}catch(e){toast('No se pudo leer la foto')}}}
 if(v.n==='avisos')$('#av').onsubmit=e=>{e.preventDefault();data.avisos.push({id:id(),titulo:$('#at').value,fecha:$('#ad').value,hora:$('#ah').value});save();render()};
 if(v.n==='lugares')$('#pl').onsubmit=e=>{e.preventDefault();data.lugares.push({id:id(),nombre:$('#pn').value,dir:$('#pd').value,tel:$('#pt').value,horas:$('#ph').value,web:$('#pw_').value.trim()});save();render()};
 if(v.n==='ajustes'&&canFace())readFace().then(f=>{const el=$('#facebox');if(el)el.innerHTML=f&&b64(salt)===f.salt?'<button class="sec" data-a="faceoff">Desactivar Face ID</button>':'<button class="btn" data-a="faceon">Activar Face ID</button>'});
 if(v.n==='campos'){const c=catOf(v.c);app.querySelectorAll('[data-fs]').forEach(e=>e.onchange=()=>{c.fields.find(f=>f.k===e.dataset.fs).s=e.checked;save()});app.querySelectorAll('[data-op]').forEach(e=>e.onchange=()=>{c.opts[e.dataset.op]=e.checked;save()})}
 if(v.n==='ajustes')$('#lk').onchange=e=>{data.lockMin=+e.target.value;save()};
}
function dialog(html,ok){over(`<form class="card" id="dg">${html}<div class="row"><button type="button" class="sec" data-a="no">Cancelar</button><button class="btn">Aceptar</button></div></form>`);$('#dg').onsubmit=e=>{e.preventDefault();if(ok()!==false){shut();save();render()}}}
const nameInput=(l,v='')=>`<label>${l}<input id="dn" value="${esc(v)}" maxlength="30" required autocomplete="off"></label>`;
function freeName(list,old){const n=$('#dn').value.trim();if(!n){toast('Falta el nombre');return null}if(list.some(x=>x!==old&&x.toLowerCase()===n.toLowerCase())){toast('Ese nombre ya existe');return null}return n}
function addFolder(){dialog(nameInput('Nombre de la carpeta (ej.: Trabajo)'),()=>{const n=freeName(data.folders);if(!n)return false;data.folders.push(n);space=n})}
function addCat(){dialog(nameInput('Nombre de la categoría')+`<label>Campos que tendrá<select id="dt"><option value="web">Clave de página web</option><option value="correo">Correo</option><option value="tarjeta">Tarjeta</option><option value="pin">PIN</option><option value="doc">Documento</option><option value="vacia">Vacía: elijo yo los campos</option></select></label>`,()=>{const n=freeName(data.cats.map(c=>c.nombre));if(!n)return false;const t=$('#dt').value,tpl=t==='vacia'?'web':t,c={id:id(),nombre:n,tpl,fields:t==='vacia'?[]:defFields(tpl),opts:{}};data.cats.push(c);view={n:'campos',c:c.id}})}
function fieldName(c,old){const n=freeName(c.fields.map(f=>f.l),old);return n}
function addField(c){dialog(nameInput('Nombre del campo (ej.: PIN, Wifi, Pregunta)')+'<label style="flex-direction:row;align-items:center;gap:10px"><input type="checkbox" id="ds" style="width:22px;min-height:22px"> Oculto (secreto)</label>',()=>{const n=fieldName(c);if(!n)return false;c.fields.push({k:'u_'+id(),l:n,s:$('#ds').checked,long:false})})}
function rename(kind,n){const names=kind==='f'?data.folders:data.cats.map(c=>c.nombre),old=names[n];dialog(nameInput('Nuevo nombre',old),()=>{const nw=freeName(names,old);if(!nw)return false;if(kind==='c')data.cats[n].nombre=nw;else{data.folders[n]=nw;data.items.forEach(i=>{if(i.espacio===old)i.espacio=nw});if(space===old)space=nw}})}
function remove(kind,n){const list=kind==='f'?data.folders:data.cats;if(list.length<2)return toast('Debe quedar al menos una');const x=list[n],key=kind==='f'?x:x.id,prop=kind==='f'?'espacio':'cat',mine=data.items.filter(i=>i[prop]===key),name=kind==='f'?x:x.nombre;
 const others=list.filter(o=>o!==x);
 dialog(`<div>¿Borrar «${esc(name)}»?</div>${mine.length?`<label>Tiene ${mine.length} guardada(s). Pasarlas a:<select id="dm">${others.map((o,k)=>`<option value="${k}">${esc(kind==='f'?o:o.nombre)}</option>`).join('')}</select></label>`:''}`,()=>{if(mine.length){const t=others[+$('#dm').value];mine.forEach(i=>i[prop]=kind==='f'?t:t.id)}list.splice(n,1);if(!data.folders.includes(space))space=data.folders[0]})}
let lastKey='';
function enter(k){if(k===lastKey)return;lastKey=k;app.classList.remove('enter');void app.offsetWidth;app.classList.add('enter');clearTimeout(enter.t);enter.t=setTimeout(()=>app.classList.remove('enter'),800)}
function collapse(el,done){if(!el||!el.animate||matchMedia('(prefers-reduced-motion:reduce)').matches)return done();el.animate([{height:el.offsetHeight+'px',opacity:1,transform:'none'},{height:el.offsetHeight+'px',opacity:0,transform:'translateX(-100%)',offset:.55},{height:'0px',opacity:0,transform:'translateX(-100%)',marginTop:'-12px'}],{duration:420,easing:'ease',fill:'forwards'}).onfinish=done}
let sw=null,opened=null,noClick=0;
function setX(f,x){f.style.transform=x?`translateX(${x}px)`:'';const a=f.parentNode.querySelector('.acts');if(x){a.style.visibility='visible'}else setTimeout(()=>{if(!f.style.transform)a.style.visibility=''},280)}
function closeRow(){if(opened){setX(opened,0);opened=null}}
document.addEventListener('pointerdown',e=>{noClick=0;if(e.target.closest('.acts'))return;const f=e.target.closest('.front');if(opened&&opened!==f)closeRow();if(!f)return;sw={f,x:e.clientX,y:e.clientY,base:opened===f?-f.parentNode.querySelector('.acts').offsetWidth:0,on:false,cur:0}});
document.addEventListener('pointermove',e=>{if(!sw)return;const dx=e.clientX-sw.x,dy=e.clientY-sw.y;if(!sw.on){if(Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){sw=null;return}if(Math.abs(dx)<10||Math.abs(dx)<Math.abs(dy))return;sw.on=true;sw.f.classList.add('drag');try{sw.f.setPointerCapture(e.pointerId)}catch(z){}}
 const w=sw.f.parentNode.querySelector('.acts').offsetWidth;let x=Math.min(0,sw.base+dx);if(x<-w)x=-w+(x+w)/4;sw.cur=x;setX(sw.f,x)});
function release(cancel){if(!sw)return;const {f,on,cur}=sw;sw=null;if(!on)return;noClick=Date.now();f.classList.remove('drag');const w=f.parentNode.querySelector('.acts').offsetWidth;if(!cancel&&cur<-w/2){setX(f,-w);opened=f}else{setX(f,0);if(opened===f)opened=null}}
document.addEventListener('pointerup',()=>release(false));document.addEventListener('pointercancel',()=>release(true));
document.addEventListener('click',e=>{const f=e.target.closest('.front');if(!f)return;if(Date.now()-noClick<400||opened===f){e.stopPropagation();e.preventDefault();if(Date.now()-noClick>=400)closeRow()}},true);
const TABS=['inicio','avisos','lugares','ajustes'];
function swipeNav(dir){const v=view;
 if(v.n==='campos')return go({n:'org'});
 if(v.n==='cat'||v.n==='org'){q='';return go({n:'inicio'})}
 if(v.n==='ver'){const i=data.items.find(x=>x.id===v.id);return go(i?{n:'cat',t:i.cat}:{n:'inicio'})}
 const n=TABS.indexOf(v.n);if(n<0)return;const next=TABS[n-dir];if(next){q='';go({n:next})}}
let tn=null;
document.addEventListener('touchstart',e=>{tn=null;if(!data||e.touches.length!==1||$('#over').style.display==='flex'||e.target.closest('input,textarea,select,nav'))return;const f=e.target.closest('.front');if(f&&f.style.transform)return;const t=e.touches[0];tn={x:t.clientX,y:t.clientY,at:Date.now(),f}},{passive:true});
document.addEventListener('touchend',e=>{if(!tn||!data)return;const s0=tn;tn=null;const t=e.changedTouches[0],dx=t.clientX-s0.x,dy=t.clientY-s0.y;if(Date.now()-s0.at>800||Math.abs(dx)<80||Math.abs(dy)>Math.abs(dx)*.6||(s0.f&&dx<0))return;swipeNav(dx>0?1:-1)},{passive:true});
function go(v){view=v;render();scrollTo(0,0)}
function grab(){form.espacio=$('#fesp').value;form.titulo=$('#ftit').value;if($('#fexp'))form.expira=$('#fexp').value;if($('#ffav'))form.fav=$('#ffav').checked;form.extra.forEach((x,n)=>{x.l=document.querySelector(`[data-xl="${n}"]`).value;x.v=document.querySelector(`[data-xv="${n}"]`).value;x.s=document.querySelector(`[data-xs="${n}"]`).checked});document.querySelectorAll('[data-f]').forEach(e=>form.campos[e.dataset.f]=e.value);form.cat=$('#fcat').value;form.tipo=catOf(form.cat).tpl}
function shrink(file){return new Promise((ok,no)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const k=Math.min(1,1400/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',.82))};im.onerror=()=>{URL.revokeObjectURL(u);no()};im.src=u})}
function demo(){const m=(tipo,titulo,campos,x={})=>data.items.push({id:id(),espacio:space,cat:(data.cats.find(c=>c.tpl===tipo)||data.cats[0]).id,extra:[],tipo,titulo,campos,fotos:[],expira:'',fav:false,...x});
 const d=new Date(Date.now()+20*864e5).toISOString().slice(0,10);
 m('web','Tienda de ejemplo',{url:'https://ejemplo.test',usuario:'usuario@ejemplo.test',clave:'inventada-123'},{fav:true});
 m('tarjeta','Tarjeta de ejemplo',{numero:'0000 0000 0000 0000',titular:'NOMBRE APELLIDO',vence:'00/00',pin:'0000'});
 m('doc','Carné de biblioteca (ejemplo)',{codigo:'EJEMPLO-0000000'},{expira:d});save();render()}
async function download(filename,text){try{await dl.save({filename,data:text})}catch(e){toast('No se guardó el archivo')}}

document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,d=b.dataset;
 if(a==='no')return shut();if(a==='si'){const f=yes;shut();return f&&f()}if(a==='shut')return shut();
 if(!data)return;
 if(a==='wipe')return needPw('Borrar toda la bóveda',()=>ask('Se borrará todo lo guardado en esta bóveda. No se puede deshacer. ¿Seguro?',async()=>{if(!data)return;await chain;await wipeBox();lock()}));
 if(a==='askrestore')return needPw('Restaurar reemplaza lo que hay ahora.',()=>over(`<div class="card">${restoreBtn('Elegir el archivo de la copia')}<button class="sec" data-a="no">Cancelar</button></div>`));
 const i=data.items.find(x=>x.id===view.id);
 if(a==='lock')return lock();
 if(a==='faceon')return faceSetup();
 if(a==='faceoff'){await faceOff();render();return toast('Face ID desactivado')}
 if(a==='swedit'){form=JSON.parse(JSON.stringify(data.items.find(x=>x.id===d.id)));view={n:'ver',id:d.id};return go({n:'form'})}
 if(a==='swdel'){const it=data.items.find(x=>x.id===d.id),row=b.closest('.sw');return ask('¿Borrar «'+it.titulo+'»?',()=>collapse(row,()=>{if(!data)return;data.items=data.items.filter(x=>x!==it);save();render()}))}
 if(a==='tab'){q='';return go({n:d.v})}
 if(a==='space'){space=data.folders[+d.n];data.last=space;save();return render()}
 if(a==='addfolder')return addFolder();
 if(a==='addcat')return addCat();
 if(a==='fields')return go({n:'campos',c:d.id});
 if(view.n==='campos'&&['fadd','fren','foff','fon','fup'].includes(a)){const c=catOf(view.c),f=c.fields.find(x=>x.k===d.k);
  if(a==='fadd')return addField(c);
  if(a==='fren')return dialog(nameInput('Nuevo nombre',f.l),()=>{const n=fieldName(c,f.l);if(!n)return false;f.l=n});
  if(a==='foff')f.off=true;
  if(a==='fon')delete f.off;
  if(a==='fup'){const on=c.fields.filter(x=>!x.off),prev=on[on.indexOf(f)-1],x=c.fields.indexOf(f),y=c.fields.indexOf(prev);[c.fields[x],c.fields[y]]=[c.fields[y],c.fields[x]]}
  save();return render()}
 if(a==='ren')return rename(d.k,+d.n);
 if(a==='rm')return remove(d.k,+d.n);
 if(a==='addx'){grab();form.extra.push({l:'',v:'',s:true});return render()}
 if(a==='delx'){grab();form.extra.splice(+d.n,1);return render()}
 if(a==='showx'){const x=i.extra[+d.n],el=$('#x-'+d.n);el.textContent=el.textContent==='••••••'?x.v:'••••••';return}
 if(a==='copyx'){try{await navigator.clipboard.writeText(i.extra[+d.n].v);toast('Copiado')}catch(z){toast('No se pudo copiar')}return}
 if(a==='cat')return go({n:'cat',t:d.v});
 if(a==='ver')return go({n:'ver',id:d.id});
 if(a==='demo')return demo();
 if(a==='new'){const c=catOf(d.v||'web');form={nuevo:1,id:id(),espacio:space,cat:c.id,tipo:c.tpl,extra:[],titulo:'',campos:{},fotos:[],expira:'',fav:false};return go({n:'form'})}
 if(a==='edit'){form=JSON.parse(JSON.stringify(i));return go({n:'form'})}
 if(a==='cancel'){const f=form;form=null;if(data.draft){delete data.draft;save()}return go(f.nuevo?{n:'inicio'}:{n:'ver',id:f.id})}
 if(a==='del')return ask('¿Borrar «'+i.titulo+'»?',()=>{data.items=data.items.filter(x=>x!==i);save();go({n:'inicio'})});
 if(a==='show'){const s=$('#v-'+d.k);s.textContent=s.textContent==='••••••'?i.campos[d.k]:'••••••';return}
 if(a==='copy'){try{await navigator.clipboard.writeText(i.campos[d.k]);toast('Copiado')}catch(x){toast('No se pudo copiar')}return}
 if(a==='big')return over(`<div class="card c"><div style="font:700 28px ui-monospace,monospace;overflow-wrap:anywhere">${esc(i.campos.codigo)}</div></div><button class="btn" data-a="shut">Cerrar</button>`);
 if(a==='zoom')return over(`<img src="${i.fotos[+d.n]}" alt="Foto"><button class="btn" data-a="shut">Cerrar</button>`);
 if(a==='gen'){const abc='abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!#%+-?';let s='';const buf=new Uint32Array(1),max=Math.floor(4294967296/abc.length)*abc.length;while(s.length<18){crypto.getRandomValues(buf);if(buf[0]<max)s+=abc[buf[0]%abc.length]}const f=document.querySelector('[data-f="clave"]');f.value=s;f.type='text';return}
 if(a==='unphoto'){grab();form.fotos.splice(+d.n,1);return render()}
 if(a==='delav'){const row=b.closest('.sw');return ask('¿Borrar este aviso?',()=>collapse(row,()=>{if(!data)return;data.avisos=data.avisos.filter(x=>x.id!==d.id);save();render()}))}
 if(a==='delpl'){const row=b.closest('.sw');return ask('¿Borrar este lugar?',()=>collapse(row,()=>{if(!data)return;data.lugares=data.lugares.filter(x=>x.id!==d.id);save();render()}))}
 if(a==='ics'){const day=d.d.replace(/-/g,''),t=d.t.replace(/[\;,]/g,'\\$&').replace(/\n/g,' ');const next=new Date(Date.parse(d.d)+864e5).toISOString().slice(0,10).replace(/-/g,'');const when_=d.h?`DTSTART:${day}T${d.h.replace(':','')}00`:`DTSTART;VALUE=DATE:${day}\r\nDTEND;VALUE=DATE:${next}`;
  return download('aviso.ics',`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//MiBoveda//ES\r\nBEGIN:VEVENT\r\nUID:${id()}@boveda\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g,'')}\r\n${when_}\r\nSUMMARY:${t}\r\nBEGIN:VALARM\r\nTRIGGER:-PT1H\r\nACTION:DISPLAY\r\nDESCRIPTION:${t}\r\nEND:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`)}
 if(a==='backup'){await chain;return download('mi-boveda-copia-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(await seal(key,salt,data)))}
});
document.addEventListener('change',async e=>{if(e.target.id!=='restore'||!e.target.files[0])return;let box;
 if(!data&&await readBox())return;
 try{box=JSON.parse(await e.target.files[0].text());if(box.app!=='mi-boveda'||!box.data)throw 0}catch(x){return toast('Ese archivo no es una copia de Mi Bóveda')}
 over(`<form class="card" id="rf"><label>Clave maestra de esa copia<input id="rp" type="password" autocomplete="off" required></label><div class="m">Reemplaza lo que haya ahora en esta app.</div><div class="row"><button type="button" class="sec" data-a="no">Cancelar</button><button class="btn">Restaurar</button></div></form>`);
 $('#rf').onsubmit=async ev=>{ev.preventDefault();try{const r=await open_(box,$('#rp').value);key=r.k;salt=r.s;data=migrate(r.obj);await writeBox(box);shut();go({n:'inicio'});toast('Copia restaurada')}catch(x){toast('Clave incorrecta o archivo dañado')}};
});
let hidden=0,idle=Date.now();
document.addEventListener('visibilitychange',()=>{if(document.hidden){saveDraft();hidden=Date.now()}else{if(data&&hidden&&Date.now()-hidden>=data.lockMin*60000&&(data.lockMin>0||view.n!=='form'))lock();hidden=0}});
['pointerdown','keydown'].forEach(n=>document.addEventListener(n,()=>idle=Date.now()));
setInterval(()=>{if(data&&Date.now()-idle>5*60000)lock()},10000);
start();
