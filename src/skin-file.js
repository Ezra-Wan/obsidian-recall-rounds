'use strict';
// Read only the bytes explicitly selected in the picker. Entries never become file paths.
const {checkBatch,requireThat:must}=require('./skin-input');
const budget={source:2500000,entry:1900000,expanded:3500000,pixels:4000000,items:44,styles:48,groups:16};
const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const object=o=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
const cTable=Uint32Array.from({length:256},(_,x)=>{
  for(let i=0;i<8;i++)x=(x&1?0xedb88320:0)^(x>>>1);
  return x>>>0;
});
function crc(bytes){
  let x=0xffffffff;
  for(const c of bytes)x=(x>>>8)^cTable[(x^c)&255];
  return (x^0xffffffff)>>>0;
}
function base64(bytes){
  let raw='';
  for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(raw);
}
function asBytes(b){
  must(typeof b==='string'&&b.length>0&&b.length%4===0&&!/[^A-Za-z0-9+/=]/.test(b),'DECODE');
  const raw=atob(b);
  return Uint8Array.from(raw,s=>s.charCodeAt(0));
}
async function inflate(bytes,n){
  const input=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out=new Uint8Array(n);
  let k=0;
  try{
    for(;;){
      const {done,value}=await input.read();
      if(done)break;
      must(k+value.length<=n,'OVER_BUDGET');
      out.set(value,k);k+=value.length;
    }
  }finally{await input.cancel().catch(()=>{});}
  must(k===n,'DAMAGED');
  return out;
}
async function entries(data){
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true);
  let end=data.length-22;
  while(end>=0&&end>=data.length-65557&&!(u32(end)===0x06054b50&&end+22+u16(end+20)===data.length))end--;
  must(end>=0&&end>=data.length-65557&&u16(end+4)===0&&u16(end+6)===0,'DAMAGED');
  const total=u16(end+10), limit=u32(end+16);
  must(total>0&&total<=budget.items&&u16(end+8)===total&&limit+u32(end+12)===end,'DAMAGED');
  let p=limit,sum=0;
  const seen=new Set(),result=new Map(),spans=[];
  for(let i=0;i<total;i++){
    must(p+46<=end&&u32(p)===0x02014b50&&u16(p+34)===0,'DAMAGED');
    const flags=u16(p+8),method=u16(p+10),check=u32(p+16),compressed=u32(p+20),size=u32(p+24);
    const len=u16(p+28),kind=(u32(p+38)>>>16)&0xf000,h=u32(p+42);
    must(!(flags&0x41),'ENCRYPTED');
    must((flags&~0x80e)===0&&(method===0||method===8),'ZIP_METHOD');
    must(kind===0||kind===0x8000||kind===0x4000,'LINK');
    sum+=size;
    must(sum<=budget.expanded&&size<=budget.entry&&len<=420,'OVER_BUDGET');
    const name=text(data.subarray(p+46,p+46+len)).normalize('NFC');
    p+=46+len+u16(p+30)+u16(p+32);
    const folder=name.endsWith('/');
    const parts=(folder?name.slice(0,-1):name).split('/');
    must(p<=end&&parts.every(z=>z&&z===z.trim()&&!z.endsWith('.'))&&!/[\\:%?#\x00-\x1f\x7f]/u.test(name),'PATH');
    must(!seen.has(name.toLowerCase()),'DUPLICATE_PATH');seen.add(name.toLowerCase());
    must(folder?size===0:kind!==0x4000&&(name==='skin.json'||/\.png$/i.test(name)),'ZIP_FILES');
    must(h+30<=limit&&u32(h)===0x04034b50&&u16(h+6)===flags&&u16(h+8)===method&&u16(h+26)===len,'DAMAGED');
    must(text(data.subarray(h+30,h+30+len)).normalize('NFC')===name,'PATH');
    if(!(flags&8))must(u32(h+14)===check&&u32(h+18)===compressed&&u32(h+22)===size,'DAMAGED');
    const start=h+30+len+u16(h+28),stop=start+compressed;
    must(stop<=limit&&spans.every(([a,b])=>stop<=a||h>=b),'DAMAGED');spans.push([h,stop]);
    const bytes=method===0?data.subarray(start,stop):await inflate(data.subarray(start,stop),size);
    must(bytes.length===size&&crc(bytes)===check,'DAMAGED');
    if(!folder)result.set(name,bytes);
  }
  must(p===end&&result.has('skin.json'),'ZIP_FILES');
  return result;
}
function pngInfo(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const u32=p=>view.getUint32(p,false);
  must(bytes.length>=45&&u32(0)===0x89504e47&&u32(4)===0x0d0a1a0a&&u32(8)===13&&u32(12)===0x49484452,'DECODE');
  const w=u32(16),h=u32(20);
  must(w&&h&&w<=2048&&h<=2048&&w*h<=budget.pixels,'OVER_BUDGET');
  let p=8,last=0,image=false;
  while(p+12<=bytes.length){
    const n=u32(p),type=u32(p+4);
    must(p+12+n<=bytes.length&&crc(bytes.subarray(p+4,p+8+n))===u32(p+8+n),'DECODE');
    must(type!==0x6163544c&&type!==0x6663544c&&type!==0x66644154,'DECODE');
    if(type===0x49444154)image=true;
    p+=12+n;last=type;
    if(type===0x49454e44){must(n===0,'DECODE');break;}
  }
  must(image&&p===bytes.length&&last===0x49454e44,'DECODE');
  return {w,h};
}
async function verifyPixels(bytes,{w,h}){
  const bmp=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
  try{must(bmp.width===w&&bmp.height===h,'DECODE');}finally{bmp.close();}
}
function checkedGroups(manifest,paths,via,nameLimit=90){
  must(object(manifest)&&manifest.version===1,'UNSUPPORTED_VERSION');
  const {version,groups,author,...extra}=manifest;
  must(!Object.keys(extra).length,'UNSUPPORTED_FIELD');
  must(Array.isArray(groups)&&groups.length<=budget.groups,'OVER_BUDGET');
  let count=0;
  for(const g of groups){
    must(Array.isArray(g?.styles)&&g.styles.length+(count)<=budget.styles,'OVER_BUDGET');count+=g.styles.length;
    for(const item of [g,...g.styles]){
      if(item?.name!=null)must(typeof item.name==='string'&&item.name.length<=nameLimit&&
        item.name.normalize('NFC').length<=nameLimit&&!/[\u202a-\u202e\u2066-\u2069]/u.test(item.name),'NAME');
    }
  }
  const data=checkBatch({via,groups,assets:paths,...(author===undefined?{}:{author})});
  for(const group of data)for(const {look:l} of group.styles){
    for(const m of Object.values(l.motion||{}))must(m.ms<=1200&&(!m.spring||(m.spring[0]<=1&&m.spring[1]<=50))&&(!m.bezier||m.bezier.every(x=>Math.abs(x)<=4)),'MOTION');
    must((l.sizes?.radius??0)<=32,'VALUE');
    for(const g of Object.values(l.gradients||{}))must(g.stops.length<=12,'VALUE');
    for(const s of Object.values(l.shadows||{}))must(s.length<=6,'VALUE');
  }
  return data;
}
async function readBundle(data,decode=verifyPixels){
  must(data instanceof Uint8Array&&data.length>0&&data.length<=budget.source,'OVER_BUDGET');
  const zipped=data[0]===80&&data[1]===75;
  let manifest,files;
  if(zipped){
    files=await entries(data);
    manifest=JSON.parse(text(files.get('skin.json')));files.delete('skin.json');
  }else{
    const file=JSON.parse(text(data));must(object(file),'SHAPE');
    const {images={},...info}=file;
    must(object(images)&&Object.keys(images).length<=budget.items,'SHAPE');
    files=new Map();
    for(const [key,value] of Object.entries(images)){
      const path=key.normalize('NFC');
      must(!files.has(path),'DUPLICATE_PATH'); files.set(path,asBytes(value));
    }
    manifest=info;
  }
  const groups=checkedGroups(manifest,[...files.keys()],zipped?'zip':'file');
  const refs=new Set(groups.flatMap(g=>g.styles.flatMap(s=>s.refs)));
  const copies=new Map();let pixels=0;
  for(const name of refs){
    const bytes=files.get(name),info=pngInfo(bytes);
    pixels+=info.w*info.h;must(pixels<=budget.pixels,'OVER_BUDGET');
    await decode(bytes,info);copies.set(name,base64(bytes));
  }
  return groups.map(g=>({
    name:g.name,styles:g.styles.map(({name,look})=>({name,look})),
    images:Object.fromEntries([...new Set(g.styles.flatMap(s=>s.refs))].map(path=>[path,copies.get(path)]))
  }));
}
module.exports={readBundle,checkedGroups,verifyPixels,budget,asBytes,pngInfo};
