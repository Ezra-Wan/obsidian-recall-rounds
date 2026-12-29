'use strict';
const {mediaParts}=require('./media');
const {normalizeOutsideCode}=require('./question-text');
const {stripNumber,legacyIdText}=require('./numbering');

// The display text stays as written. Only identity matching ignores whitespace,
// list formatting, answer changes and option order.
const norm=normalizeOutsideCode(text=>text.normalize('NFKC').replace(/\s+/gu, ''));
function identity(stem, options) {
  const key = JSON.stringify([norm(stem), ...options.map(norm).sort()]);
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i=0; i<key.length; i++) {
    a = Math.imul(a ^ key.charCodeAt(i), 16777619);
    b = Math.imul(b ^ key.charCodeAt(key.length - i - 1), 0x5bd1e995);
  }
  const hex = x => (x >>> 0).toString(16).padStart(8, '0');
  return 'md-auto-' + hex(a) + hex(b);
}

const choiceLine=/^(?:[-+*]\s+)?([A-Za-zＡ-Ｚａ-ｚ])(?:\s*[.．、)）:：]\s*|\s+)(.*)$/s;
const explicitPrompt=/^Q[:：]\s*\S/;
const answerLine=/^(?:参考|正确)?答案\s*[:：]\s*(.*)$/;
const explanationLine=/^(?:(?:答案)?解析\s*[:：]|【(?:答案)?解析】\s*[:：]?|(\*\*|__)(?:【(?:答案)?解析】|(?:答案)?解析)\s*[:：]?\1\s*[:：]?)\s*(.*)$/;
const divider=/^(?:-{3,}|\*{3,}|_{3,})$/;
const codeFence=/^(\x60{3,}|~{3,})/;

// Markers are control lines, never substrings of prose or code samples.
// Mask non-content with null, not a blank line: a partial question may not
// borrow a choice, an answer or an explanation across a structural boundary.
const quizTag=/^<!--\s*(\/?)\s*quiz\s*-->$/i;
function quizRegions(lines,raw) {
  // A closed fence can supply literal content inside an explicit quiz. Leave
  // its lines masked so no syntax inside can act as a tag, divider or answer.
  const ranges=[],errors=[],blocks=new Map();
  let opening=0;
  let yaml=false, fence='',comment='',marked=false,depth=0,start=0,nested=false;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(i===0 && line==='---')yaml=true;
    if(yaml){
      if(i>0 && (line==='---'||line==='...'))yaml=false;
      lines[i]=null;continue;
    }
    if(fence){
      if(line.length>=fence.length && line.split('').every(ch=>ch===fence[0])){
        if(depth===1&&!nested){
          const quote=raw[opening].match(/^\s*(?:>[ \t]?)+/)?.[0];
          const body=raw.slice(opening+1,i).map(s=>quote&&s.startsWith(quote)?s.slice(quote.length):s);
          // Do not pass a language/processor name to Obsidian in explanations.
          blocks.set(opening,{end:i,text:[fence,...body,fence].join('\n')});
        }
        fence='';
      }
      lines[i]=null;continue;
    }
    if(comment){
      // A literal quiz marker inside a comment example is not its closing line.
      if(line.includes(comment)&&!quizTag.test(line))comment='';
      lines[i]=null;continue;
    }
    // A Recall note is quoted Markdown. Even copied quiz markers belong to the note.
    if(/^ {0,3}>[ \t]?\[!note\][-+]?[ \t]+(?:背诵备注|Recall notes?)[ \t]*$/i.test(raw[i])){
      while(i<raw.length&&/^ {0,3}>/.test(raw[i]))lines[i++]=null;
      i--;continue;
    }
    const code=codeFence.exec(line);
    if(code){opening=i;fence=code[1];lines[i]=null;continue}
    const tag=quizTag.exec(line);
    if(!tag){
      const open=line.startsWith('<!--')?'<!--':line.startsWith('%%')?'%%':'';
      if(open){
        const close=open==='%%'?'%%':'-->';
        if(!line.includes(close,open.length))comment=close;
        lines[i]=null;
      }
      continue;
    }
    marked=true;lines[i]=null;
    if(!tag[1]){
      if(depth++===0){start=i;nested=false}
      else if(!nested){errors.push({line:i+1,reason:'quiz 标记不能嵌套'});nested=true}
    }else if(!depth){
      errors.push({line:i+1,reason:'缺少 <!-- quiz -->'});
    }else if(--depth===0&&!nested){
      ranges.push([start+1,i]);
    }
  }
  if(depth&&!nested)errors.push({line:start+1,reason:'缺少 <!-- /quiz -->'});
  // Even a stray closing marker opts out of whole-note recognition.
  if(!marked)ranges.push([0,lines.length]);
  return {ranges,marked,errors,blocks};
}

// Read a complete display formula before looking for more option labels.
// A broken equation cannot absorb a later question or cross a quiz boundary.
const oddMath=line=>line.includes('$$')&&(line.replace(/\\\$/g,'  ').match(/\$\$/g)||[]).length%2===1;
function endMath(lines,n,end){
  if(!oddMath(lines[n]))return n;
  for(let i=n+1;i<end;i++){
    const line=lines[i];
    if(line===null||divider.test(line)||answerLine.test(line)||explanationLine.test(line))break;
    if(oddMath(line))return i;
  }
  return n;
}
function mediaLine(line){
  if(!/^(?:!\[|\$)/.test(line))return false;
  const parts=mediaParts(line);
  return parts.length>0&&parts.every(p=>p.type!=='text'||!p.raw.trim());
}
const appendLine=(before,text)=>before?before+'\n'+text:text;

// An explanation may itself compare A. and B. Scan a run of choices only
// from a possible stem, and accept that boundary only if an answer follows.
function startsQuestion(lines,n,end) {
  if (choiceLine.test(lines[n])) return false;
  let count=0;
  for (let i=endMath(lines,n,end)+1;i<end;i++){
    let line=lines[i];
    if (line===null||divider.test(line))break;
    if (!line)continue;
    const to=endMath(lines,i,end);
    if(to>i){line=lines.slice(i,to+1).join('\n');i=to}
    if(mediaLine(line))continue;
    if(!choiceLine.test(line))return count>0&&answerLine.test(line);
    count++;
  }
  return false;
}

function readExplanation(raw,lines,start,first,end,marked,blocks) {
  const parts=first?[first]:[];
  let i=start+1, blank=false;
  for (;i<end;i++) {
    const line=lines[i];
    const block=blocks.get(i);
    if(block){
      if(blank&&parts.length)parts.push('');
      parts.push(block.text);
      blank=false;i=block.end;continue;
    }
    if (line===null || divider.test(line))break;
    if (!line){blank=true;continue}
    // Separate unrelated prose after a blank line. Indented and quoted
    // paragraphs explicitly continue the explanation.
    if (!marked && blank && !/^[\s>]/.test(raw[i])) break;
    if ((marked?explicitPrompt.test(line):/^#{1,6}\s+/.test(line)) ||
        answerLine.test(line) || explanationLine.test(line) || startsQuestion(lines,i,end)) break;
    if (blank && parts.length) parts.push('');
    blank=false;
    parts.push(raw[i].replace(/^\s*(?:>[ \t]?)+/, '').trimEnd());
  }
  return {text:parts.join('\n').trim(),end:i-1};
}

function parseMarkdown(text, path='',inspection=null) {
  const questions=[];
  let dividerIssue,formatIssue,promptLine=0,firstOptionLine=0,stemLine=0;
  const optionLines=inspection?.fields?[]:null;
  let skipped=0, stem='', idStem='', id='', options=new Map(), invalid=false, last=null, lastKey='', afterDiagram=false;
  function reset() {
    stem=''; idStem=''; id=''; options=new Map(); invalid=false; last=null; lastKey=''; afterDiagram=false;
    promptLine=firstOptionLine=stemLine=0;
    if(optionLines)optionLines.length=0;
  }
  function report(line,reason){
    // Only point to an actual candidate, never arbitrary prose in ordinary notes.
    if(!(marked||firstOptionLine&&options.size>=2&&stem))return;
    formatIssue??={line,reason};
    if(inspection)inspection.issues.push({line,reason});
  }
  function discard() {
    if(options.size||invalid||promptLine){
      skipped++;
      if(marked)report(promptLine||firstOptionLine,options.size?'缺少答案行':'题干后缺少选项和答案');
      else if(inspection&&stem&&options.size>=2)inspection.issues.push({line:promptLine||firstOptionLine,reason:'缺少答案行'});
    }
    reset();
  }
  function finish(answer,line) {
    last=null;
    const labels=answer.normalize('NFKC').toUpperCase().replace(/[\s、,;，；/]+/gu,'');
    const keys=[...options.keys()];
    const correct=Array.from(labels, label=>keys.indexOf(label));
    const contiguous=keys.every((_,i)=>options.has(String.fromCharCode(65+i)));
    if (invalid || !stem || options.size<2 || [...options.values()].some(v=>!v) || !contiguous || !labels ||
      correct.includes(-1) || new Set(correct).size!==correct.length) {
      let reason;
      if(!stem)reason='选项前缺少题干';
      else if(invalid)reason='选项编号重复';
      else if(options.size<2||!contiguous)reason='选项需从 A 起连续编号，至少两项';
      else if([...options.values()].some(v=>!v))reason='有选项内容为空';
      else if(!labels)reason='答案为空';
      else if(correct.includes(-1))reason='答案包含不存在的选项';
      else reason='答案中的选项重复';
      report(line,reason);
      skipped++;
      reset();
      return;
    }
    const choices=[...options.values()];
    const q={
      id:id ? 'md-id-'+id : identity(idStem||stem,choices),
      stem, options:choices, correct:correct.sort((a,b)=>a-b),
      multiple:correct.length>1, explanation:'', path
    };
    // A pasted B, A, C list can be valid. Keep the displayed letters without
    // changing option order, which is also used by saved attempts.
    if(keys.some((key,i)=>key!==String.fromCharCode(65+i)))q.optionLabels=keys;
    questions.push(q);
    if(inspection){
      const start=stemLine||promptLine||Math.max(1,firstOptionLine-1);
      inspection.lines.push(start);
      inspection.fields?.push({line:start,answerLine:line,endLine:line,labels:keys,optionLines:optionLines.slice()});
    }
    reset(); last=q;
  }
  const raw=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
  const lines=raw.map(s=>s.trim().replace(/^(?:>\s*)+/,''));
  const {ranges,marked,errors,blocks}=quizRegions(lines,raw);
  if(inspection){
    inspection.marked=marked;
    inspection.issues.push(...errors);
    if(marked&&!errors.length){
      // Warn only about actual runs of options outside the marked regions.
      // Code, comments, notes and YAML have already been masked above.
      let range=0;
      for(let i=0;i<lines.length-1;i++){
        while(range<ranges.length&&i>=ranges[range][1])range++;
        if(range<ranges.length&&i>=ranges[range][0])continue;
        if(lines[i]&&lines[i+1]&&choiceLine.exec(lines[i])?.[1].normalize('NFKC').toUpperCase()==='A'&&
          choiceLine.exec(lines[i+1])?.[1].normalize('NFKC').toUpperCase()==='B'){
          inspection.issues.push({line:i+1,reason:'选项在 quiz 标记之外'});
        }
      }
    }
  }
  for(const [start,end] of ranges){
    for(let n=start;n<end;n++){
      const sourceLine=n+1;
      let line=lines[n];
      const literal=blocks.get(n);
      if(literal)n=literal.end;
      if(literal&&stem)line=literal.text;
      if (line===null || divider.test(line)) {
        // Diagnose a cut in an unfinished question. Never guess that a real
        // divider was meant as content and join answers across it.
        if(marked&&line&&(stem||options.size||promptLine)){
          let next=n+1;
          while(next<end&&lines[next]==='')next++;
          const tail=next<end?lines[next]||'':'';
          const label=choiceLine.exec(tail)?.[1].normalize('NFKC').toUpperCase();
          if(label==='A'||((options.size||promptLine)&&(answerLine.test(tail)||label&&label!=='Q'))){
            dividerIssue??={line:n+1,divider:line};
            if(inspection)inspection.issues.push({line:n+1,reason:line+' 截断了题目，题内横线请放进代码块'});
            // Only the orphaned options/answer count as a skipped question.
            // No option, ID or answer crosses the separator.
            reset();continue;
          }
        }
        discard();continue;
      }
      if (!line) continue;
      const answer=answerLine.exec(line);
      if (answer) {finish(answer[1],n+1);continue}
      const explanation=explanationLine.exec(line);
      if (explanation) {
        if (last) {
          const block=readExplanation(raw,lines,n,explanation[2],end,marked,blocks);
          last.explanation=block.text;
          if(inspection?.fields)inspection.fields.at(-1).endLine=block.end+1;
          n=block.end;
          last=null;
        }
        continue;
      }
      const to=literal?n:endMath(lines,n,end);
      if(to>n){line=lines.slice(n,to+1).join('\n');n=to}
      // A literal block or media-only line belongs to the preceding stem or last option.
      // This also supports "A." followed by just an image or a formula.
      if((stem||lastKey)&&(literal||mediaLine(line))){
        if(lastKey)options.set(lastKey,appendLine(options.get(lastKey),line));
        else {
          stem=appendLine(stem,line);
          idStem=appendLine(idStem,line);
          afterDiagram=true;
        }
        continue;
      }
      // Inside a quiz, Q: at the start of a question is an optional stem prefix.
      // A new explicit prompt must not be swallowed by an unfinished
      // question. Preserve Q as a valid seventeenth option after A … P.
      const prompt=marked&&explicitPrompt.test(line)&&!(options.size===16&&options.has('P'));
      const choice=prompt?null:choiceLine.exec(line);
      if (choice) {
        const key=choice[1].normalize('NFKC').toUpperCase();
        const value=choice[2].trim();
        firstOptionLine||=sourceLine;
        if(optionLines)optionLines.push(sourceLine);
        if(inspection?.inline){
          const plain=mediaParts(value).filter(p=>p.type==='text').map(p=>p.raw).join(' ').normalize('NFKC');
          if(/(?:^|[\s，；;、。\u3400-\u9fff])[B-Z][.、)]\s*\S/u.test(plain))inspection.inline.push(sourceLine);
        }
        if (options.has(key)) invalid=true;
        options.set(key,value);
        lastKey=key;
        last=null;
        continue;
      }
      // Preserve "given … / diagram / what is …?". A new heading,
      // numbered question or explicit Q: still starts a different prompt.
      // Retain the original diagram boundary so existing auto IDs do not
      // absorb a separate preceding illustration when a number is ambiguous.
      const follow=(afterDiagram||promptLine)&&!options.size&&!prompt&&!/^(?:#{1,6}\s+|\d+\s*[.．、)）])/.test(line);
      if(!follow)discard();
      if(prompt)promptLine=sourceLine;
      stemLine||=sourceLine;
      const plain=(prompt?line.slice(2).trimStart():line).replace(/^#{1,6}\s+/, '').trim();
      const tag=/\s+\^([\p{L}\p{N}_-]+)$/u.exec(plain);
      if (tag) id=tag[1];
      const original=(tag ? plain.slice(0,tag.index) : plain).trim();
      const fragment=stripNumber(original);
      stem=appendLine(stem,fragment);
      idStem=appendLine(idStem,legacyIdText(original));
      afterDiagram=mediaLine(fragment)||(/!\[|\$\$/.test(fragment)&&
        mediaParts(fragment).some(p=>p.type==='image'||p.display));
    }
    discard();
  }
  if(errors.length)return {questions,skipped:skipped+errors.length,markerErrors:errors};
  return {questions,skipped,...(dividerIssue?{dividerIssue}:formatIssue?{formatIssue}:{})};
}
module.exports={parseMarkdown};
