import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createSessionStore} from '../src/session-store.mjs';

async function setup(t){const root=await mkdtemp(join(tmpdir(),'wb-ledger-'));t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5}));return {root,store:createSessionStore(root)};}
const operation=()=>({version:1,id:randomUUID(),sessionId:randomUUID(),phase:'submitting',receipts:[]});
test('inspection of a missing chat is read-only',async t=>{
 const {root,store}=await setup(t);assert.equal((await store.inspect('chat')).phase,'absent');assert.deepEqual(await readdir(root),[]);
});
test('independent receipts preserve exact content and reject conflicting retransmission',async t=>{
 const {store}=await setup(t);const handle=await store.open('chat');const op=operation();await handle.reserve(op);
 await handle.offer(op,[{id:'call-one',name:'read_marker',args:{path:'a'}}]);op.phase='awaiting_tools';op.tools=['call-one'];await handle.record(op);
 const result={id:'call-one',content:[{type:'text',text:'  meaningful whitespace\n'}],isError:false};
 await handle.acceptResults(op,[result]);await handle.acceptResults(op,[result]);
 await assert.rejects(handle.acceptResults(op,[{...result,content:[{type:'text',text:'changed'}]}]),{code:'tool_result_conflict'});
 const inspected=await store.inspect('chat',{includeResults:true});assert.deepEqual(inspected.receipts[0].result,result);
 assert.equal(inspected.receipts[0].nativeAcknowledgedAt,null);
});
test('conditional recovery requires the inspected operation and generation',async t=>{
 const {store}=await setup(t);const h=await store.open('chat');const op=operation();await h.reserve(op);
 await assert.rejects(store.reconcile('chat',{operationId:op.id,generation:'wrong',action:'settle'}),{code:'recovery_conflict'});
 assert.equal((await store.inspect('chat')).operation.id,op.id);
});
