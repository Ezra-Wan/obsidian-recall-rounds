'use strict';

// Keep the original Markdown in the bank. Only the visible prompt and choices
// are expanded. Text uses DOM text nodes, never HTML or arbitrary note embeds.
const tokens=/(?:!\[\[([^\]\n]+)\]\]|!\[([^\]\n]*)\]\((<[^>\n]+>|(?:[^\\()\n]|\\.|\([^()\n]*\))+)\)|\$\$([\s\S]*?[^\\])\$\$|\$(?![\s$])((?:\\[^\n]|[^\\$\n])+?)\$(?!\$))/gu;

function imageToken(raw,wiki,alt,target) {
  const internal=wiki!=null;
  const fields=(internal?wiki:alt).split('|');
  let link=internal?fields.shift():target.trim().replace(/\s+["'][^"']*["']$/,'');
  link=link.trim().replace(/^<(.+)>$/,'$1').replace(/\\([()])/g,'$1');
  if(!internal){
    try{link=decodeURIComponent(link)}catch{/* Literal percent in an attachment name. */}
  }
  const size=/^(\d{1,5})(?:[xX](\d{1,5}))?$/.exec(fields.at(-1)?.trim()||'');
  if(size)fields.pop();
  return {type:'image',raw,link,alt:fields.join('|').trim()||link.split('/').pop(),
    width:Number(size?.[1])||0,height:Number(size?.[2])||0};
}

// parseMarkdown stores literal blocks with matching, unlabelled fences.
// Tokenize the surrounding prose independently so even a pair of dollar
// signs cannot cause code between them to be evaluated as a formula.
const {literalFence}=require('./question-text');

function mediaParts(text) {
  const parts=[];
  let from=0;
  for(const m of text.matchAll(literalFence)){
    if(m.index>from)parts.push(...proseParts(text.slice(from,m.index)));
    parts.push({type:'code',raw:m[0],text:m[2].replace(/\n$/,''),display:true});
    from=m.index+m[0].length;
  }
  if(!from)return proseParts(text);
  if(from<text.length)parts.push(...proseParts(text.slice(from)));
  return parts;
}

function proseParts(text) {
  const parts=[];
  let from=0;
  // Older iPad WebViews reject a whole script containing lookbehind syntax.
  // Check the opener in ordinary code and retry after a literal delimiter.
  const scan=new RegExp(tokens);
  let m;
  while((m=scan.exec(text))){
    const [raw,wiki,alt,target,block,inline]=m;
    const before=text[m.index-1];
    if(before==='\\'||(inline!=null&&(before==='$'||/\s$/.test(inline)))){
      scan.lastIndex=m.index+1;
      continue;
    }
    if(m.index>from)parts.push({type:'text',raw:text.slice(from,m.index)});
    parts.push(wiki!=null||alt!=null ? imageToken(raw,wiki,alt,target)
      :{type:'math',raw,tex:(block??inline).trim(),display:block!=null});
    from=m.index+raw.length;
  }
  if(from<text.length)parts.push({type:'text',raw:text.slice(from)});
  return parts;
}

// The vault supplies resource URLs. Never interpret an OS path or request an
// external URL just because it appears in a study question.
function resolveImage(app,link,source) {
  if(!link||/^(?:[a-z][\w+.-]*:|\/\/)|[\\\0]/i.test(link))return null;
  const raster=/\.(?:png|jpe?g|gif|webp|bmp|svg|avif|apng|ico)$/i;
  if(!raster.test(link))return null;
  const segments=link.startsWith('/')?[]:source.split('/').slice(0,-1);
  for(const part of link.split('/')){
    if(!part||part==='.')continue;
    if(part==='..'){
      if(!segments.length)return null;
      segments.pop();
    }else segments.push(part);
  }
  const nearby=segments.join('/');
  const file=app.vault.getAbstractFileByPath?.(nearby)
    ||app.metadataCache?.getFirstLinkpathDest?.(link,source)
    ||app.vault.getAbstractFileByPath?.(link.replace(/^\//,''));
  if(!file||file.children||!raster.test(file.path))return null;
  return app.vault.getResourcePath(file);
}

function createMediaRenderer(app,api){
  let mathReady;
  function prepareMath(){
    if(!mathReady){
      mathReady=Promise.resolve().then(()=>api.loadMathJax?.()).catch(error=>{
        mathReady=null;throw error;
      });
    }
    return mathReady;
  }
  return function renderMedia(host,text,source){
    if(!text.includes('$')&&!text.includes('![')&&!text.includes('\x60\x60\x60')&&!text.includes('~~~'))return null;
    const parts=mediaParts(text);
    if(!parts.some(p=>p.type!=='text'))return null;
    const doc=host.ownerDocument,jobs=[],cleanup=[];
    let active=true;
    host.replaceChildren();
    for(const [i,part] of parts.entries()){
      const node=doc.createElement('span');
      host.appendChild(node);
      if(part.type==='text'){
        // The display element already supplies a line break on both sides.
        let plain=part.raw;
        if(parts[i-1]?.display)plain=plain.replace(/^[ \t]*\r?\n/,'');
        if(parts[i+1]?.display)plain=plain.replace(/\r?\n[ \t]*$/,'');
        node.textContent=plain;
        continue;
      }
      if(part.type==='code'){
        node.className='yp-literal';
        node.textContent=part.text;
        continue;
      }
      if(part.type==='math'){
        node.className=part.display?'yp-math yp-display':'yp-math';
        node.textContent=part.raw;
        jobs.push(prepareMath().then(async()=>{
          if(!active||!api.renderMath)return false;
          const formula=api.renderMath(part.tex,part.display);
          if(formula.querySelector?.('[data-mjx-error]'))return false;
          // A formula is part of the answer button, not a navigation target.
          for(const anchor of formula.querySelectorAll?.('a')||[])anchor.replaceWith(...anchor.childNodes);
          node.replaceChildren(formula);
          await api.finishRenderMath?.();
          return true;
        }).catch(()=>{
          if(active)node.textContent=part.raw;
          return false;
        }));
        continue;
      }
      let url;
      try{url=resolveImage(app,part.link,source)}catch{/* Recover below. */}
      const missing=()=>{
        node.className='yp-missing-image';
        node.textContent='图片不可用 · '+(part.alt||'请检查附件');
        node.title=part.link;
      };
      if(!url){missing();jobs.push(false);continue}
      node.className='yp-image';
      const img=doc.createElement('img');
      img.alt=part.alt;img.draggable=false;
      if(part.width)img.width=part.width;
      if(part.height)img.height=part.height;
      node.appendChild(img);
      jobs.push(new Promise(resolve=>{
        const finish=ok=>{
          img.onload=img.onerror=null;
          if(!ok&&active)missing();
          resolve(ok);
        };
        cleanup.push(()=>finish(false));
        img.onload=()=>finish(true);
        img.onerror=()=>finish(false);
        img.src=url;
      }));
    }
    return {
      ready:Promise.all(jobs).then(outcomes=>active&&outcomes.every(Boolean)),
      dispose(){active=false;for(const cancel of cleanup)cancel()}
    };
  };
}

module.exports={mediaParts,resolveImage,createMediaRenderer};
