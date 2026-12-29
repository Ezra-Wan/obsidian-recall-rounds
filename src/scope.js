'use strict';

// Obsidian supplies vault-relative paths using forward slashes.
function allowed(path) {
  return typeof path==='string' && !!path && !path.includes('\\') &&
    path.split('/').every(part=>part && !part.startsWith('.') && part!=='归档' && part!=='易记题库');
}

function includesPath(path, rules={}) {
  if(!allowed(path))return false;
  let key=path;
  while(key){
    if(Object.hasOwn(rules,key) && typeof rules[key]==='boolean')return rules[key];
    const slash=key.lastIndexOf('/');
    if(slash<0)break;
    key=key.slice(0,slash);
  }
  return path==='题库' || path.startsWith('题库/') || /\.题库\.md$/i.test(path);
}

// Match whole path components, e.g. moving "课" must not move "课程".
function moveScope(rules,oldPath,newPath) {
  const moved=[],kept=[];
  for(const [key,value] of Object.entries(rules)){
    if(oldPath && (key===oldPath || key.startsWith(oldPath+'/'))){
      moved.push([newPath+key.slice(oldPath.length),value]);
    }else kept.push([key,value]);
  }
  return Object.fromEntries([...kept,...moved]);
}

module.exports={allowed,includesPath,moveScope};
