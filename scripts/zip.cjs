'use strict';
// Fixed order, DOS timestamp and UTF-8 names keep repeat builds byte-identical.
// Only four small first-party files are passed in. No directory walking.
const {crc32,deflateRawSync}=require('node:zlib');
function zip(entries){
  const data=[],directory=[];
  let offset=0;
  for(const [filename,plain] of entries){
    const name=Buffer.from(filename),packed=deflateRawSync(plain,{level:9});
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(0x0800,6);
    local.writeUInt16LE(8,8);
    local.writeUInt16LE(33,12); // 1980-01-01
    local.writeUInt32LE(crc32(plain),14);
    local.writeUInt32LE(packed.length,18);
    local.writeUInt32LE(plain.length,22);
    local.writeUInt16LE(name.length,26);
    data.push(local,name,packed);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20,4);
    local.copy(central,6,4,30);
    central.writeUInt32LE(offset,42);
    directory.push(central,name);
    offset+=local.length+name.length+packed.length;
  }
  const index=Buffer.concat(directory),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length,8);
  end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(index.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...data,index,end]);
}
module.exports={zip};
