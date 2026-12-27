import {describe,it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {validateNotes,fetchPlayerNotes} from '../playerReleaseNotes.mjs';
const sha='a'.repeat(40);
const rows=[{id:'one',kind:'new',text:'Nueva expedición'},{id:'two',kind:'fix',text:'Guardado más claro'}];
const value={schema:1,source_sha:sha,entries:rows},raw=JSON.stringify(value);
const receipt={sha256:createHash('sha256').update(raw).digest('hex'),bytes:Buffer.byteLength(raw)};
describe('trusted optional player notes',()=>{
 it('rejects wrong source and duplicate IDs',()=>{
  expect(validateNotes(value,sha)).toEqual(rows);
  for(const v of [{...value,source_sha:'b'.repeat(40)},{...value,entries:[rows[0],rows[0]]},{...value,entries:[{...rows[0],text:'<b>HTML</b>'}]}])expect(()=>validateNotes(v,sha)).toThrow();
 });
 it('filters known entries and fails open on invalid bytes or missing response',async()=>{
  const signal=new AbortController().signal;
  try{
   vi.stubGlobal('fetch',vi.fn(async()=>new Response(raw,{headers:{'content-type':'application/json'}})));
   expect(await fetchPlayerNotes(receipt,sha,'/release-notes.json',signal,['one'])).toEqual([rows[1]]);
   expect(await fetchPlayerNotes({...receipt,sha256:'f'.repeat(64)},sha,'/release-notes.json',signal)).toEqual([]);
   expect(await fetchPlayerNotes({...receipt,bytes:2},sha,'/release-notes.json',signal)).toEqual([]);
   vi.stubGlobal('fetch',vi.fn(async()=>new Response('',{status:404})));
   expect(await fetchPlayerNotes(receipt,sha,'/release-notes.json',signal)).toEqual([]);
  }finally{vi.unstubAllGlobals();}
 });
});
