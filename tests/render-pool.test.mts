import test from'node:test';
import assert from'node:assert/strict';
import{renderable}from'../scripts/renderPool.mts';
test('only safe page reads leave the stateful process',()=>{
 for(const url of['/','/services','/docs/api-guide','/apis'])assert.equal(renderable('GET',url),true,url);
 for(const url of['/api/workspaces/session','/api/study/proxy/x','/%61pi/latex/run','/API/x','/developer/api/y','/%E0%A4%A'])assert.equal(renderable('GET',url),false,url);
 assert.equal(renderable('POST','/'),false);
});
