import test from 'node:test';
import assert from 'node:assert/strict';
import {BOOKABLE_GPU_IDS,EGPU_ID,REMOTE_GPU_IDS,gpuLabel,isPhysicalGpu,nodeGpuNumber} from '../src/lib/gpuCatalog.ts';
import {filterAdminGpuReservations} from '../src/lib/adminGpuReservations.ts';
import {schoolGpuRowLabel} from '../src/lib/schoolGpuReservationsAdmin.ts';
test('the eGPU is bookable but never treated as a remote GPU',()=>{
 assert.equal(EGPU_ID,6);
 assert.ok(BOOKABLE_GPU_IDS.includes(EGPU_ID));
 assert.ok(!REMOTE_GPU_IDS.includes(EGPU_ID));
 assert.deepEqual(REMOTE_GPU_IDS.map(isPhysicalGpu),[false,false,false,false]);
});
test('labels distinguish the eGPU in student and school administration lists',()=>{
 assert.equal(gpuLabel(1),'GPU #1');
 assert.equal(gpuLabel(EGPU_ID),'eGPU #1');
 assert.equal(schoolGpuRowLabel({source:'legacy',gpu_id:'6',gpu_label:'GPU #6'}),'eGPU #1');
 assert.equal(schoolGpuRowLabel({source:'legacy',gpu_id:'2',gpu_label:'GPU #2'}),'GPU #2');
 assert.equal(schoolGpuRowLabel({source:'registry',gpu_id:'6',gpu_label:'Lab GPU'}),'Lab GPU');
});
test('administrators can search for the eGPU by its shown name',()=>{
 const rows=[1,EGPU_ID].map(gpu_id=>({id:'row-'+gpu_id,status:'approved',gpu_id,start_time:'2026-12-01T00:00:00Z',end_time:'2026-12-02T00:00:00Z'}));
 assert.deepEqual(filterAdminGpuReservations(rows,{query:'eGPU #1'}).map(row=>row.gpu_id),[EGPU_ID]);
 assert.deepEqual(filterAdminGpuReservations(rows,{query:'GPU #1'}).map(row=>row.gpu_id),[1]);
});
test('school node GPUs continue the numbering without taking the eGPU number',()=>{
 assert.deepEqual([0,1,2].map(nodeGpuNumber),[5,7,8]);
});
