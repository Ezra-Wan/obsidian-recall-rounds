'use strict';
const {colors}=require('./groups')
const {Platform}=require('obsidian')

const lookDefaults={size:Platform?.isMobile?20:8.5,shape:"square",colors:[null,null,null]}
function checkmarkLook(value){
 const size=Number(value?.size)
 return {
  size:Number.isFinite(size)&&size>=8&&size<=24?Math.round(size*2)/2:lookDefaults.size,
  shape:["square","circle","tick"].includes(value?.shape)?value.shape:lookDefaults.shape,
  colors:colors.map((_,i)=>{
   const hex=value?.colors?.[i]
   return typeof hex==="string"&&/^#[0-9a-f]{6}$/i.test(hex)?hex.toLowerCase():null
  })
 }
}
function checkmarkInk(hex){
 const channels=hex.slice(1).match(/../g).map(pair=>{
  const v=parseInt(pair,16)/255
  return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
 })
 return .2126*channels[0]+.7152*channels[1]+.0722*channels[2]>.179?"#000000":"#ffffff"
}
const roundNames=["first","second","third"]
function styleChecks(node,value){
 const look=checkmarkLook(value)
 node.setAttribute("data-shape",look.shape)
 node.style.setProperty("--xr-size",look.size+"px")
 for(const [i,name] of roundNames.entries()){
  const key="--xr-"+name,hex=look.colors[i]
  if(hex){
   node.style.setProperty(key,hex)
   node.style.setProperty(key+"-ink",checkmarkInk(hex))
  }else{
   node.style.removeProperty?.(key)
   node.style.removeProperty?.(key+"-ink")
  }
 }
}

module.exports={checkmarkLook,lookDefaults,roundNames,styleChecks};
