'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
// Original approved 1536x1536 WebPs and complete-frame 256x256 lossless icons.
const expected = {
  "ability-resonance-art.webp": {
    "sha256": "fc87c54f67d92502305e2ea97a3a1c032b54d8206c622cdc8593ede2aa55fed3",
    "size": 1536,
    "bytes": 209734
  },
  "ability-resonance.webp": {
    "sha256": "355d83c8c005754d92debf7dcd46245bd0fae70d13f8a232f394667d9c8969ca",
    "size": 256,
    "bytes": 107824
  },
  "ability-vow-art.webp": {
    "sha256": "ea9b854ba327fe7e16092d22e8c897ccf7d700a79237518c11bf1b16f00f2eef",
    "size": 1536,
    "bytes": 174526
  },
  "ability-vow.webp": {
    "sha256": "b8ad06ff1800da274a9032979267ca703b927801a0f75bc840fd31ead7f3af58",
    "size": 256,
    "bytes": 97896
  },
  "ability-wind-art.webp": {
    "sha256": "0f0f8fb2a0f6ae44c91eaaa70d42332bdacf368bc17bd91821353c949645a1cb",
    "size": 1536,
    "bytes": 217558
  },
  "ability-wind.webp": {
    "sha256": "e179be5d07f2f5d04e7d925dd7da2efc2180bae15b9f4c5caa671a8500016f8b",
    "size": 256,
    "bytes": 112504
  }
};
function dimensions(b) {
  assert.equal(b.toString('ascii',0,4),'RIFF');
  assert.equal(b.toString('ascii',8,12),'WEBP');
  assert.equal(b.readUInt32LE(4)+8,b.length);
  for(let p=12;p+8<=b.length;){
    const kind=b.toString('ascii',p,p+4),len=b.readUInt32LE(p+4),q=p+8;
    assert.ok(q+len<=b.length,'Invalid WebP chunk');
    if(kind==='VP8X') return [1+b.readUIntLE(q+4,3),1+b.readUIntLE(q+7,3)];
    if(kind==='VP8L') {
      assert.equal(b[q],0x2f);const n=b.readUInt32LE(q+1);
      return [1+(n&0x3fff),1+((n>>>14)&0x3fff)];
    }
    if(kind==='VP8 ') {
      assert.deepEqual([...b.subarray(q+3,q+6)],[0x9d,0x01,0x2a]);
      return [b.readUInt16LE(q+6)&0x3fff,b.readUInt16LE(q+8)&0x3fff];
    }
    p=q+len+(len%2);
  }
  throw new Error('WebP image chunk missing');
}
const root=path.resolve(__dirname,'..');
const prefix=fs.existsSync(path.join(root,'public/art/spells'))?'public/art/spells':'art/spells';
const folder=process.argv[2]||path.join(root,prefix);
for(const [file,record] of Object.entries(expected)){
  const b=fs.readFileSync(path.join(folder,file));
  assert.equal(b.length,record.bytes,file+' byte count');
  assert.equal(crypto.createHash('sha256').update(b).digest('hex'),record.sha256,file+' approved file fingerprint');
  assert.deepEqual(dimensions(b),[record.size,record.size],file+' dimensions');
}
console.log('APPROVED_TACTICAL_ART_OK: 3 exact square masters and 3 square icons');
