'use strict';
// All property names are local constants. A skin supplies validated numbers, colors and PNG bytes only.
function light(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*r+.7152*g+.0722*b;
}
function contrast(a,b){
  const x=light(a),y=light(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const ink=bg=>light(bg)>.179?'#101113':'#ffffff';
const readable=(value,bg,minimum)=>contrast(value,bg)>=minimum?value:ink(bg);
function easing(m){
  if(!m)return 'ease-out';
  if(m.bezier)return 'cubic-bezier('+m.bezier.join(',')+')';
  if(!globalThis.CSS?.supports?.('transition-timing-function','linear(0,1)'))return 'ease-out';
  const [d,f]=m.spring,k=Math.sqrt(1-d*d);
  return 'linear('+Array.from({length:45},(_,i)=>{
    if(i===44)return 1;
    const t=i*f/44,v=k?Math.cos(k*t)+d*Math.sin(k*t)/k:1+t;
    return (1-Math.exp(-d*t)*v).toFixed(4);
  }).join(',')+')';
}
const alpha=(hex,v)=>hex+Math.round((v??1)*255).toString(16).padStart(2,'0');
const px=(n,min=0,max=36)=>clamp(n||0,min,max)+'px';
function gradients(g){
  if(!g)return 'none';
  return 'linear-gradient('+(g.angle%360)+'deg,'+g.stops.map(s=>alpha(s.color,s.opacity)+' '+s.position*100+'%').join(',')+')';
}
function shadows(list,fallback){
  if(!list)return fallback;
  return list.map(l=>(l.inset?'inset ':'')+[px(l.x,-16,16),px(l.y,-16,16),px(l.blur),px(l.spread,-10,10),alpha(l.color,l.opacity)].join(' ')).join(',')||'none';
}
// The three visual variants use exactly the same native controls.
function finish({id,look}){
  if(id&&/^[A-O]$/.test(id))return id;
  const p=look.pattern;
  if(p?.band&&look.textures?.key)return p.ticks?'N':p.segments?'O':'M';
  if(p?.segments&&look.textures?.key)return 'B';
  return 'custom';
}
function skinTokens({style,images}){
  const kind=finish(style),{colors:c={},sizes:s={},textures:t={},pattern:p={},motion:m={},gradients:g={},shadows:h={}}=style.look;
  const bg=c.surface||'#242639',bright=light(bg)>.35;
  const fg=readable(c.text||(bright?'#202226':'#f9f7ee'),bg,4.5);
  const quiz=readable(c.quiz||(bright?'#6637a0':'#bb9bff'),bg,3);
  const recall=readable(c.recall||(bright?'#086550':'#61dcb6'),bg,3);
  const image=name=>name&&Object.hasOwn(images,name)?'url("data:image/png;base64,'+images[name]+'")':'none';
  const time=(item,ms)=>(item?.ms??ms)+'ms '+easing(item);
  const stripe=p.band&&images[p.band]?image(p.band):
    p.band||kind==='L'?'linear-gradient('+(p.inks||(kind==='L'?['#c04b23','#e79932','#17776b']:['#ed5a38','#ffa849','#e7c753','#4aac95','#407dbb']))
      .map((color,i,a)=>color+' '+i*100/a.length+'% '+(i+1)*100/a.length+'%').join(',')+')':'none';
  const vars={
    bg,fg,quiz,recall,'on-quiz':ink(quiz),'on-recall':ink(recall),
    muted:readable(c.muted||(bright?'#575b60':'#c8cad2'),bg,3.5),line:c.divider||(bright?'#b7b9b9':'#515664'),
    yes:readable(c.correct||(bright?'#00634b':'#82e6c2'),bg,3),no:readable(c.wrong||(bright?'#ad2a1c':'#ff968b'),bg,3),
    focus:readable(c.focus||quiz,bg,3),warning:readable(bright?'#ad4115':'#ffb373',bg,3),
    radius:px(s.radius??7,0,32),gap:px(s.gap??10,4,18),align:s.align||'start',
    title:clamp(s.titleScale??1,.9,1.15),label:clamp(s.labelScale??1,.9,1.1),
    down:time(m.press,82),up:time(m.release,180),slide:time(m.toggle,200),
    stripe,tile:image(t.panel?.file),'tile-size':px(t.panel?.tileWidth??112,8,600),
    'panel-light':gradients(g.panel),'cap-light':gradients(g.key),
    'film':t.panel?clamp(t.panel.opacity??.18,0,.55):0,
    lamp:image(t.key?.file),'lamp-size':t.key?.tileWidth?px(t.key.tileWidth,8,600):'300% 100%',
    'lamp-opacity':t.key?.opacity??1,'key-shadow':shadows(h.key,'none'),'down-shadow':shadows(h.pressed,'none'),
    'panel-shadow':shadows(h.panel,'none')
  };
  return {kind,vars,flags:{
    light:bright,band:stripe!=='none',ticks:p.ticks||kind==='L',segments:p.segments,
    lines:['E','G','I','J','N'].includes(kind),underline:['E','G','J','M','O'].includes(kind),
    tactile:['A','B','C','K','L','M','N','O'].includes(kind)||!!t.key
  }};
}
function createSkinTheme(plugin){
  const linked=new Map();
  let current=null;
  function clear(body){
    const old=linked.get(body);
    if(!old)return;
    body.removeAttribute('data-xrs');
    for(const key of Object.keys(old.flags))body.removeAttribute('data-xrs-'+key);
    for(const key of Object.keys(old.vars))body.style.removeProperty('--xrs-'+key);
    linked.delete(body);
  }
  function attach(doc){
    const body=doc?.body;
    if(!body?.style?.setProperty||!body.setAttribute)return;
    if(linked.get(body)===current)return;
    clear(body);
    if(!current)return;
    for(const [k,v] of Object.entries(current.vars))body.style.setProperty('--xrs-'+k,String(v));
    for(const [k,v] of Object.entries(current.flags))if(v)body.setAttribute('data-xrs-'+k,'');
    body.setAttribute('data-xrs',current.kind);linked.set(body,current);
  }
  function sync(){
    if(plugin.dead)return;
    const docs=plugin.reviewDocuments();
    for(const body of Array.from(linked.keys()))if(!current||body.ownerDocument?.defaultView?.closed)clear(body);
    for(const doc of docs)attach(doc);
  }
  return {
    apply(value){current=value?skinTokens(value):null;sync()},
    sync,attach,detach(doc){if(doc?.body)clear(doc.body)},
    dispose(){current=null;for(const body of Array.from(linked.keys()))clear(body)}
  };
}
module.exports={createSkinTheme,skinTokens,finish};
