'use strict';
const {unmountSkin}=require('./skin-renderer')
const {editorInfoField,editorLivePreviewField}=require('obsidian')
const {marker,revision,tidy}=require('./parser')

// Isolate a Q line even when a soft line break shares its paragraph with the answer.
function wrapPrompts(root,sources,prefixes,note){
 const promptLines=new Set(note.qs.filter(q=>!q.level).map(q=>q.line))
 for(const p of root.querySelectorAll(".markdown-preview-view p")){
  if(p.closest(".internal-embed,.markdown-embed,blockquote,.callout,li")||p.querySelector(".xr-qline")||!prefixes.some(token=>p.textContent.includes(token)))continue
  const source=sources.get(p)
  const rows=[[]]
  let afterBreak=false
  for(const node of Array.from(p.childNodes)){
   if(node.nodeName==="BR"){rows.push([]);afterBreak=true;continue}
   if(node.nodeType!==3){afterBreak=false;rows.at(-1).push(node);continue}
   if(!node.data)continue
   // Obsidian renders a soft break as <br> followed by a literal newline.
   // Count that pair once and leave both nodes in place across rule changes.
   let part=node
   while(part){
    const at=part.data.indexOf("\n")
    if(at<0){rows.at(-1).push(part);afterBreak=false;break}
    const br=at?part.splitText(at):part
    if(at)rows.at(-1).push(part)
    if(at||!afterBreak)rows.push([])
    afterBreak=false
    part=br.data.length>1?br.splitText(1):null
   }
  }
  for(const [offset,row] of rows.entries()){
   if(!row.length||!marker(row.map(node=>node.textContent).join("").trimStart(),prefixes))continue
   // Markdown renders Q\: and an inline code span as visible Q: text.
   // Only decorate lines that the source parser accepted.
   if(source&&source.rev===note.rev&&!promptLines.has(source.line+offset))continue
   if(!source&&note.quizLabels?.has("0 "+tidy(row.map(n=>n.textContent).join(""))))continue
   const first=row.find(node=>node.textContent.trim())
   if(first?.nodeName==="CODE")continue
   const span=p.ownerDocument.createElement("span")
   span.className="xr-qline"
   if(source)sources.set(span,{...source,line:source.line+offset,offset})
   p.insertBefore(span,row[0]);span.append(...row)
  }
 }
}
function addEditor(plugin){
 if(!plugin.registerEditorExtension||!editorInfoField||!editorLivePreviewField)return
 const {ViewPlugin,Decoration,WidgetType}=require("@codemirror/view")
 const {StateEffect}=require("@codemirror/state")
 const update=StateEffect.define()
 class Boxes extends WidgetType{
  constructor(q){super();this.q=q;this.k=plugin.mark(q);this.star=plugin.isFavorite(q);this.off=plugin.skipped(q);this.mode=plugin.overall(q);this.look=plugin.s.options.appearance;this.lang=plugin.guideLang;this.skin=plugin.skinRevision}
  eq(b){return this.skin===b.skin&&this.star===b.star&&this.lang===b.lang&&this.look===b.look&&this.mode===b.mode&&this.q.rev===b.q.rev&&this.q.key===b.q.key&&this.k===b.k&&this.off===b.off}
  toDOM(view){
   const box=view.dom.ownerDocument.createElement("span");box.className="xr-inline"
   plugin.controls(box,this.q,view);return box
  }
  destroy(node){unmountSkin(node?.querySelector?.('.xr-ctrl'))}
  ignoreEvent(){return true}
 }
 const editors=new Set()
 plugin.redraw=()=>{for(const view of editors)if(view.dom.isConnected)view.dispatch({effects:update.of(true)})}
 function decorations(view){
  if(plugin.dead||plugin.studyVisible===false)return Decoration.none
  const state=view.state,file=state.field(editorInfoField,false)?.file
  if(!file||!state.field(editorLivePreviewField,false))return Decoration.none
  const c=plugin.idx.get(file.path)
  if(!c?.def||!c.qs.length||revision(state.doc.toString())!==c.rev)return Decoration.none
  const values=[]
  for(const q of c.qs){
   if(q.line>=state.doc.lines)continue
   const line=state.doc.line(q.line+1)
   if(tidy(q.level?line.text.replace(/^\s*#{1,6}\s+/,"").replace(/\s+#+$/,""):line.text)!==q.title)continue
   const dim=plugin.mark(q)||plugin.skipped(q)
   values.push(Decoration.line({class:"xr-question"+(q.level?"":" xr-plain")+(dim?" xr-dim":"")}).range(line.from))
   values.push(Decoration.widget({widget:new Boxes(q),side:1}).range(line.to))
  }
  return Decoration.set(values,true)
 }
 plugin.registerEditorExtension(ViewPlugin.fromClass(class{
  constructor(view){this.view=view;editors.add(view);this.d=decorations(view)}
  update(v){
   if(v.docChanged||v.viewportChanged||v.transactions.some(t=>t.effects.some(e=>e.is(update)))||
     v.state.field(editorLivePreviewField,false)!==v.startState.field(editorLivePreviewField,false)||
     v.state.field(editorInfoField,false)?.file!==v.startState.field(editorInfoField,false)?.file)this.d=decorations(v.view)
  }
  destroy(){editors.delete(this.view)}
 },{decorations:v=>v.d}))
}

module.exports={addEditor,wrapPrompts};
