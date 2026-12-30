/** Actual Next UI; synthetic accounts/records only. Run against scripts/gpu-extension-preview.mts. */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const origin=process.env.CBGPU_GPU_EXTENSION_ORIGIN||'http://localhost:13900';assert.match(origin,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
const output=process.env.CBGPU_EGPU_OUTPUT||'/tmp/cbgpu-egpu-rental';fs.mkdirSync(output,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CBGPU_CHROMIUM||chromium.executablePath(),args:['--no-sandbox','--disable-dev-shm-usage']});
const active='11111111-1111-4111-8111-111111111111',remote='22222222-2222-4222-8222-222222222222';
const session=await fetch(origin+'/backend/auth/v1/token?grant_type=password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'student@example.invalid',password:'demo-only'})}).then(r=>r.json());
const results=[];
try{for(const [width,theme,app]of[[1280,'light',false],[390,'dark',true],[320,'light',true]]as const){
 const context=await browser.newContext({viewport:{width,height:900},colorScheme:theme,locale:'ko-KR',timezoneId:'Asia/Seoul',reducedMotion:'reduce',userAgent:app?'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0 Mobile Safari/537.36':undefined});
 await context.addInitScript(s=>localStorage.setItem('sb-localhost-auth-token',JSON.stringify(s)),session);
 const rows=[{id:active,gpu_id:6},{id:remote,gpu_id:1}].map(row=>({...row,user_id:session.user.id,status:'approved',start_time:new Date(Date.now()-3600000).toISOString(),end_time:new Date(Date.now()+86400000).toISOString(),created_at:new Date().toISOString()}));
 const inserted:Record<string,unknown>[]=[],updated:string[]=[],nodeBookings:Record<string,unknown>[]=[],passwords:number[]=[];
 await context.route('**/*',async route=>{const request=route.request(),u=new URL(request.url());if(!['localhost','127.0.0.1'].includes(u.hostname))return route.abort();const json=(body:unknown,status=200)=>route.fulfill({status,json:body});
  const school={id:'cbsh',official_name:'대여 검증 학교',display_name:'대여 검증 학교',type:'HIGH',region:'test',status:'APPROVED',features:['gpu_compute','school_life','projects','community','ai'],life_capabilities:{timetable:true,meal:true,news:true},brand_color:'#3182f6',logo_path:null};
  const resources={gpu:true,study:true,school_storage:true,fabrication:true,school_compute:true,contests:true,ai:true,central_cpu:true};
  if(u.pathname==='/api/auth/shared-session')return json({state:'active',value:JSON.stringify(session)});
  if(u.pathname==='/api/schools/memberships')return json({items:[{id:'synthetic-member',user_id:session.user.id,school_id:'cbsh',membership_type:'STUDENT',status:'ACTIVE',verified:true,school_roles:[],school}],current_school_id:'cbsh'});
  if(u.pathname==='/api/schools/resource-contexts')return json({items:[{school_id:'cbsh',school,type:'MEMBERSHIP',membership_id:'synthetic-member',resources:Object.keys(resources),expires_at:null,can_administer:false}],current_school_id:'cbsh',server_time:new Date().toISOString()});
  if(/\/resource-access$/.test(u.pathname))return json({school_id:'cbsh',legacy_cbsh_access:true,context_type:'MEMBERSHIP',expires_at:null,server_time:new Date().toISOString(),resources,reasons:{}});
  if(u.pathname==='/backend/rest/v1/reservations'){
   if(request.method()==='POST'){inserted.push(request.postDataJSON());return json(null,201)}
   if(request.method()==='PATCH'){const id=String(u.searchParams.get('id')).replace('eq.','');updated.push(id);const row=rows.find(item=>item.id===id)!;row.end_time=request.postDataJSON().end_time;return json([{id}])}
   return json(rows);
  }
  if(u.pathname.startsWith('/backend/rest/v1/rpc/get_gpu_'))return json([{id:active,gpu_id:6,start_time:rows[0].start_time,end_time:rows[0].end_time}].filter(()=>request.postDataJSON()?.p_gpu_id==null));
  if(u.pathname.includes('/rpc/get_active_gpu_password')){passwords.push(request.postDataJSON().p_gpu_id);return json('synthetic')}
  if(u.pathname==='/api/compute/schools/cbsh/gpu/resources')return json({items:['A','B'].map((name,index)=>({id:`33333333-3333-4333-8333-33333333333${index}`,node_id:active,school_id:'cbsh',name:'RTX 4500 Ada '+name,memory_total_mib:24570,state:index?'NONRUNNABLE':'READY',reason:index?'EXECUTOR_NOT_CONFIGURED':'',execution_enabled:!index,execution_ready:!index,transport_ready:!index,sharing_enabled:false}))});
  if(u.pathname==='/api/compute/schools/cbsh/gpu/reservations')return json({items:nodeBookings});
  if(/^\/api\/compute\/schools\/cbsh\/gpu\/resources\/[^/]+\/reservations$/.test(u.pathname)&&request.method()==='POST'){const reservation={id:'44444444-4444-4444-8444-444444444444',resource_id:u.pathname.split('/')[7],owner_id:session.user.id,status:'RESERVED',created_at:new Date().toISOString(),...request.postDataJSON()};nodeBookings.push(reservation);return json({reservation})}
  if(u.pathname.endsWith('/notebook'))return json({job:null,notebook_url:null});
  if(u.pathname.endsWith('/extension'))return json({can_extend:false,reason:'NOT_ACTIVE'});
  if(u.pathname==='/api/gpu-status')return json({checkedAt:new Date().toISOString(),gpus:[1,2,3,4].map(id=>({id,status:'online'}))});
  if(!['GET','HEAD'].includes(request.method())&&!u.pathname.startsWith('/backend/auth/'))return route.abort();return route.continue();
 });
 const page=await context.newPage(),errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/dashboard?mode=researcher'+(app?'&native=1':'&demo-frame=web'),{waitUntil:'domcontentloaded'});
 // GPU #4 is booked by the week like GPUs 2 and 3. Node GPUs follow it, before the eGPU.
 const tabs=page.getByLabel('GPU 예약 선택');await tabs.getByText('GPU #5',{exact:true}).waitFor();
 assert.deepEqual((await tabs.innerText()).split('\n').map(text=>text.trim()).filter(Boolean),['GPU #1','GPU #2','GPU #3','GPU #4','GPU #5','GPU #7','eGPU #1']);
 await page.getByText('GPU 4 · 연결됨',{exact:true}).waitFor();await page.getByText('GPU 7 · 준비 중',{exact:true}).waitFor();
 await tabs.getByText('GPU #4',{exact:true}).click();await page.getByText('예약할 주차 선택',{exact:true}).waitFor();await page.getByText('RTX 4500 Ada',{exact:true}).waitFor();
 await page.waitForFunction(()=>{const image=document.querySelector<HTMLImageElement>('img[alt="NVIDIA RTX 4500 Ada"]');return !!image?.complete&&image.naturalWidth>0});
 await page.screenshot({path:`${output}/${width}-${theme}-gpu4.png`,fullPage:true});
 await page.getByRole('button',{name:/1주 후/}).click();await page.getByRole('button',{name:'1주 예약 신청하기',exact:true}).click();await page.getByText('예약 신청을 보냈어요',{exact:true}).waitFor();
 const weekly=[inserted.pop()].flat()[0] as Record<string,unknown>;assert.equal(weekly.gpu_id,4);assert.equal(weekly.status,'pending');
 await tabs.getByText('GPU #7',{exact:true}).click();const preparing=page.getByRole('region',{name:'GPU #7 예약',exact:true});await preparing.waitFor();assert.equal(await preparing.getByRole('button',{name:'예약하기',exact:true}).isDisabled(),true);
 await tabs.getByText('GPU #5',{exact:true}).click();const node=page.getByRole('region',{name:'GPU #5 예약',exact:true});await node.waitFor();await preparing.waitFor({state:'detached'});
 await node.getByRole('button',{name:'예약하기',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'GPU 예약하기',exact:true}).click();await node.getByText('GPU를 예약했어요.',{exact:false}).waitFor();
 assert.equal(nodeBookings.length,1);await page.locator('#my-gpu-reservations').getByRole('heading',{name:'GPU #5',exact:true}).waitFor();
 // Booking: day presets only, stored through the existing reservation table as a pending request.
 await page.getByText('eGPU #1',{exact:true}).first().waitFor();
 await page.getByLabel('GPU 예약 선택').getByText('eGPU #1',{exact:true}).click();
 await page.getByText('노트북에 직접 연결하는 외장 GPU예요.').waitFor();
 assert.equal(await page.getByRole('button',{name:'3시간',exact:true}).count(),0);
 await page.getByRole('button',{name:'30일',exact:true}).click();
 await page.screenshot({path:`${output}/${width}-${theme}-booking.png`,fullPage:true});
 await page.getByRole('button',{name:'예약 신청하기',exact:true}).click();
 await page.getByText('예약 신청을 보냈어요').waitFor();
 assert.equal(inserted.length,1);assert.equal(inserted[0].gpu_id,6);assert.equal(inserted[0].status,'pending');
 assert.equal(Date.parse(String(inserted[0].end_time))-Date.parse(String(inserted[0].start_time)),30*86400000);
 // Active loan: hand-over guidance instead of credentials, then return.
 await page.getByRole('button',{name:'대여 안내 보기',exact:true}).click();
 await page.getByRole('heading',{name:'대여 안내',exact:true}).waitFor();
 assert.equal(await page.getByText('접속 비밀번호').count(),0);assert.ok(passwords.includes(1));assert.ok(!passwords.includes(6));
 await page.screenshot({path:`${output}/${width}-${theme}-loan.png`,fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByRole('button',{name:'반납했어요',exact:true}).click();
 const dialog=page.getByRole('dialog');await dialog.getByText('반납 확인',{exact:true}).waitFor();assert.equal(await dialog.getByText(/컨테이너/).count(),0);
 await dialog.getByRole('button',{name:'종료하기',exact:true}).click();await dialog.waitFor({state:'hidden'});
 assert.deepEqual(updated,[active]);
 // Remote GPUs keep the credential panel.
 await page.getByRole('button',{name:'접속 안내 보기',exact:true}).click();await page.getByText('접속 비밀번호').waitFor();
 assert.deepEqual(errors,[]);results.push({width,theme,app});await context.close();
}
fs.writeFileSync(output+'/PASSED.json',JSON.stringify({results,syntheticOnly:true},null,2));console.log(JSON.stringify(results));
}finally{await browser.close()}
