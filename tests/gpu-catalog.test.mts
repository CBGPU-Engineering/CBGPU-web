import test from 'node:test';
import assert from 'node:assert/strict';
import {BOOKABLE_GPU_IDS,EGPU_ID,REMOTE_GPU_IDS,gpuLabel,isPhysicalGpu} from '../src/lib/gpuCatalog.ts';
import {schoolGpuRowLabel} from '../src/lib/schoolGpuReservationsAdmin.ts';
test('the eGPU is bookable but never treated as a remote GPU',()=>{
 assert.equal(EGPU_ID,6);
 assert.ok(BOOKABLE_GPU_IDS.includes(EGPU_ID));
 assert.ok(!REMOTE_GPU_IDS.includes(EGPU_ID));
 assert.deepEqual(REMOTE_GPU_IDS.map(isPhysicalGpu),[false,false,false]);
});
test('labels distinguish the eGPU in student and school administration lists',()=>{
 assert.equal(gpuLabel(1),'GPU #1');
 assert.equal(gpuLabel(EGPU_ID),'eGPU #6');
 assert.equal(schoolGpuRowLabel({source:'legacy',gpu_id:'6',gpu_label:'GPU #6'}),'eGPU #6');
 assert.equal(schoolGpuRowLabel({source:'legacy',gpu_id:'2',gpu_label:'GPU #2'}),'GPU #2');
 assert.equal(schoolGpuRowLabel({source:'registry',gpu_id:'6',gpu_label:'Lab GPU'}),'Lab GPU');
});
