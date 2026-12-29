'use strict';

// Run only when this file is the Node entry point. No vault, settings or network.
function runImportCheck(fs,inspect,recall=false){
  const help='node main.js '+(recall?'--check':'--check-quiz')+' <file.md|-> [--expect N] [--summary | --find TEXT | --line N]'+
    (recall?' [--marker "###" | --marker "Q："]':'');
  const fail=message=>{throw new Error(message)};
  try{
    const args=process.argv.slice(3),file=args.shift();
    if(file==='--help'){process.stdout.write(help+'\n');return}
    if(!file||file.startsWith('--'))fail(help);
    let expected,find,line,summary=false;
    const levels=[],prefixes=[];
    const integer=(s,min=0)=>{
      if(!/^\d+$/.test(s)||!Number.isSafeInteger(+s)||+s<min)fail(help);
      return +s;
    };
    while(args.length){
      const flag=args.shift();
      if(flag==='--summary'&&!summary)summary=true;
      else if(flag==='--expect'&&expected==null)expected=integer(args.shift());
      else if(flag==='--line'&&!line)line=integer(args.shift(),1);
      else if(flag==='--find'&&!find){
        find=args.shift()?.trim().toLowerCase();
        if(!find)fail(help);
      }else if(recall&&flag==='--marker'){
        const marker=args.shift()?.trim();
        if(!marker||/[\r\n]/.test(marker))fail(help);
        if(/^#{1,6}$/.test(marker))levels.push(marker.length);
        else prefixes.push(marker);
      }else fail(help);
    }
    if([summary,find,line].filter(Boolean).length>1)fail(help);
    let bytes;
    try{
      if(file!=='-'&&!fs.statSync(file).isFile())fail(help);
      bytes=fs.readFileSync(file==='-'?0:file);
    }catch{fail('无法读取指定文件或标准输入')}
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{fail('请提供 UTF-8 Markdown')}
    if(text.includes('\0'))fail('请提供 UTF-8 Markdown');
    const rules=levels.length||prefixes.length?{levels,prefixes}:undefined;
    const {questions,...report}=inspect(text.replace(/\r\n?/g,'\n'),rules);
    if(expected!=null){
      report.expected=expected;
      if(report.recognized!==expected)report.issues.push({reason:'预计 '+expected+' 道，识别到 '+report.recognized+' 道'});
    }
    if(!report.recognized&&expected!==0)report.issues.push({reason:'没有识别到题目'});
    report.ok=!report.issues.length&&!report.warnings.length;
    // Filtering narrows the rows only. Totals and diagnostics always describe the file.
    if(summary)process.stdout.write(JSON.stringify(report)+'\n');
    else{
      const rows=questions.filter(q=>line?line>=q.line&&line<=q.endLine:
        !find||[q.stem,q.sourceTitle,...Object.values(q.options||{}),q.answer,q.explanation]
          .some(v=>v!=null&&String(v).toLowerCase().includes(find)));
      report.returned=rows.length;
      // One JSON object per line inside a valid JSON document for line-based search.
      process.stdout.write(JSON.stringify(report).slice(0,-1)+',"questions":[\n'+
        rows.map(q=>JSON.stringify(q)).join(',\n')+'\n]}\n');
    }
    process.exitCode=report.ok?0:1;
  }catch(error){
    process.stdout.write(JSON.stringify({ok:false,error:error.message})+'\n');
    process.exitCode=2;
  }
}

// Use the same question and answer boundaries as the inline editor. The local
// check has no membership or progress state and never touches the source note.

module.exports={runImportCheck};
