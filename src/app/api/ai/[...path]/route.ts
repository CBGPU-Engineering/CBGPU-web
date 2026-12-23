import {aiResourceRequired} from '@/lib/aiRouteAccess';
import {NextRequest,NextResponse} from 'next/server';
import {AiFailure,aiIdentity,aiInternal,aiJson,waitAi,aiUserClient} from '@/lib/aiServer';
import {conversationStream} from '@/lib/aiConversationStream';
import {agentChatModelId,chatModelIds} from '@/lib/aiModels';
import {agentGreeting,aiStream,greetingResponse,takeAiStream} from '@/lib/aiStream';
import {cbgpuKnowledge} from '@/lib/cbgpuKnowledge';
import {aiSources} from '@/lib/aiSources';
import {readJsonBody,RequestBodyError,WindowRateLimiter} from '@/lib/requestSecurity';
export const runtime='nodejs';
let activeUploads=0;
const robotPairing=new WindowRateLimiter(12,60_000);
async function audioForm(request:NextRequest){
 const maximum=201*1024*1024;if(Number(request.headers.get('content-length'))>maximum)throw new AiFailure('200 MB 이하의 파일을 올려 주세요.',413);
 const reader=request.body?.getReader();if(!reader)throw new AiFailure('파일을 넣어 주세요.');let size=0;const parts:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maximum){await reader.cancel();throw new AiFailure('200 MB 이하의 파일을 올려 주세요.',413)}parts.push(value)}
 return new Request('http://local/upload',{method:'POST',headers:{'content-type':request.headers.get('content-type')||''},body:Buffer.concat(parts)}).formData();
}
const uuid=(v:string)=>/^[a-f0-9-]{36}$/.test(v);
async function handle(request:NextRequest,context:{params:Promise<{path:string[]}>}){
 const {path}=await context.params;
 try{
  // The outside API and robot links are retired: CBGPU AI is building and chat only.
  if(path[0]==='v1')return NextResponse.json({message:'외부 AI API는 더 이상 제공하지 않아요.'},{status:410});
  if(path.join('/')==='v1/robotics/agent/enroll'||path.join('/')==='v1/robotics/agent/sync'){
   if(request.method!=='POST')throw new AiFailure('Method not allowed',405);
   const value=await readJsonBody(request,3*1024*1024);if(!value||typeof value!=='object'||Array.isArray(value))throw new AiFailure('Use a JSON object');
   const agentToken=request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]||'';
   if(path[3]==='sync'&&!agentToken.startsWith('cbgpu_robot_'))throw new AiFailure('Device authentication required',401);
   if(path[3]==='enroll'&&!robotPairing.allow(request.headers.get('cf-connecting-ip')||'unknown'))throw new AiFailure('Pairing requests are too frequent',429);
   return NextResponse.json(await aiJson(path.slice(1).join('/'),'','POST',{...value,device_token:agentToken}));
  }
  const keyManagement=path[0]==='keys',robotManagement=path[0]==='v1'&&path[1]==='robotics'&&path[2]==='devices';const identity=await aiIdentity(request,!keyManagement&&!robotManagement,aiResourceRequired(path,request.method));const {owner,token,isKey}=identity;
  if(isKey&&path[0]!=='v1')throw new AiFailure('AI API 키는 /v1의 추론·Robotics API에서 사용할 수 있어요. 작업 관리에는 계정 로그인이 필요해요.',403);
  if(path.some(p=>!/^[-a-z0-9]+$/.test(p))||path.length>5)throw new AiFailure('Not found',404);
  let body:Record<string,unknown>={};if(request.method==='POST'&&!['uploads'].includes(path[0])&&path.join('/')!=='v1/audio/transcriptions'){const value=await readJsonBody(request,3*1024*1024);if(!value||typeof value!=='object'||Array.isArray(value))throw new AiFailure('JSON 객체를 보내 주세요.');body=value as Record<string,unknown>}
  // Context must always come from authorized server-side reads.
  delete body.site_context;
  if(path.join('/')==='site-ask'&&request.method==='POST'){
   const question=typeof body.question==='string'?body.question.trim():'';
   if(!question||question.length>1000)throw new AiFailure('질문을 1,000자 이내로 입력해 주세요.');
   let id=typeof body.chat_id==='string'?body.chat_id:'';
   let lookup=question;
   if(id){
    if(!uuid(id))throw new AiFailure('대화를 확인해 주세요.');
    const existing=await aiJson('chats/'+id,owner);
    if(!existing.chat.site_search)throw new AiFailure('CBGPU 검색 대화에서 이어가 주세요.');
    const previous=existing.chat.messages?.filter((message:{role:string})=>message.role==='user').at(-1)?.content;
    if(question.length<20&&typeof previous==='string')lookup=previous.slice(0,800)+' '+question;
   }
   const snapshot=await cbgpuKnowledge(token,owner,lookup);
   if(!id)id=(await aiJson('chats',owner,'POST',{site_search:true})).chat.id;
   const result=await aiJson('chats/'+id+'/messages',owner,'POST',{
    content:question,model:'cbgpu-chat',effort:'medium',site_context:snapshot,
   });
   return NextResponse.json({...result,checked_at:snapshot.checked_at},{status:202,headers:{'Cache-Control':'no-store'}});
  }
  if(path.length===3&&path[0]==='chats'&&uuid(path[1])&&path[2]==='events'&&request.method==='GET')return conversationStream(request,owner,path[1],await aiJson('chats/'+path[1]+'/live',owner));
  if(path.join('/')==='search'&&request.method==='POST'){
   if(isKey)throw new AiFailure('웹 자료 검색에는 계정 로그인이 필요해요.',403);
   const query=typeof body.query==='string'?body.query.trim():'';if(!query||query.length>1000)throw new AiFailure('검색할 내용을 1,000자 이내로 입력해 주세요.');
   const candidates=await aiSources(token,String(body.scope||'all'));return NextResponse.json(await aiJson('jobs',owner,'POST',{kind:'search',title:'통합 검색: '+query.slice(0,80),input:{query,candidates}}),{status:202});
  }
  if(path[0]==='materials'&&path.length===3&&uuid(path[1])&&path[2]==='summarize'&&request.method==='POST'){
   if(isKey)throw new AiFailure('자료를 열 수 있는 CBGPU 계정 로그인이 필요해요.',403);
   const client=aiUserClient(token),{data:material,error}=await client.from('shared_materials').select('id,title,file_name,status').eq('id',path[1]).eq('status','ready').maybeSingle();if(error||!material)throw new AiFailure('자료를 찾을 수 없어요.',404);
   const file=await fetch('http://127.0.0.1:8421/materials/'+path[1]+'/content',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(60_000)});if(!file.ok||!file.body)throw new AiFailure('원본 파일을 읽지 못했어요.',502);
   const uploadResponse=await aiInternal('uploads',owner,'POST',undefined,file.body,'?name='+encodeURIComponent(material.file_name));const upload=await uploadResponse.json();if(!uploadResponse.ok)throw new AiFailure(upload.message||'자료 파일을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',uploadResponse.status);
   return NextResponse.json(await aiJson('jobs',owner,'POST',{kind:'document',title:'자료 요약: '+material.title,input:{upload_id:upload.id}}),{status:202});
  }
  if(path[0]==='v1'){
   if(path[1]==='robotics'&&path[2]==='devices'&&(path.length===3&&['GET','POST'].includes(request.method)||path.length===4&&uuid(path[3])&&['GET','DELETE'].includes(request.method)||path.length===5&&uuid(path[3])&&['control','goal','stop','pair'].includes(path[4])&&request.method==='POST'))return NextResponse.json(await aiJson(path.slice(1).join('/'),owner,request.method,request.method==='POST'?body:undefined),{status:request.method==='POST'&&path.length===3?201:request.method==='POST'&&path[4]==='goal'?202:200});
   if(path[1]==='robotics'&&path[2]==='plans'&&(path.length===3&&request.method==='POST'||path.length===4&&uuid(path[3])&&['GET','DELETE'].includes(request.method)))return NextResponse.json(await aiJson(path.slice(1).join('/'),owner,request.method,request.method==='POST'?body:undefined),{status:request.method==='POST'?202:200});
   if(path.length===3&&path[1]==='web'&&['search','read'].includes(path[2])&&request.method==='POST')return NextResponse.json(await aiJson(path.slice(1).join('/'),owner,'POST',body));
   if(path.join('/')==='v1/models'&&request.method==='GET')return NextResponse.json(await aiJson('models',owner));
   if(path.join('/')==='v1/chat/completions'&&request.method==='POST'){
    if(body.model&&!chatModelIds.has(String(body.model)))throw new AiFailure('지원하지 않는 로컬 모델입니다. /v1/models에서 모델 목록을 확인해 주세요.');
    const model=String(body.model||'cbgpu-chat');
    const agentModel=model===agentChatModelId;
    const includeUsage=!!(body.stream_options as {include_usage?:boolean}|undefined)?.include_usage;
    if(agentModel){
     const greeting=agentGreeting(body);
     if(greeting)return greetingResponse(model,greeting,!!body.stream,includeUsage);
    }
    const hasTools=Array.isArray(body.tools)&&body.tools.length>0&&body.tool_choice!=='none';
    const defaultMaxTokens=agentModel&&hasTools?4096:model==='cbgpu-oss'?3072:1024;
    const release=body.stream?takeAiStream(owner):undefined;
    try{
     const {job}=await aiJson('jobs',owner,'POST',{kind:'chat',input:{messages:body.messages,max_tokens:body.max_tokens??body.max_completion_tokens??defaultMaxTokens,model,effort:body.reasoning_effort||body.effort||'medium',tools:body.tools,tool_choice:body.tool_choice||'auto'},title:'API chat'});
     if(release){
      return aiStream(request,owner,job.id,model,includeUsage,agentModel,release);
     }
     return NextResponse.json(await waitAi(owner,job.id,request.signal));
    }catch(error){
     release?.();
     throw error;
    }
   }
   if(path.join('/')==='v1/embeddings'&&request.method==='POST'){
    if(body.model&&body.model!=='cbgpu-embeddings')throw new AiFailure('model은 cbgpu-embeddings를 사용해 주세요.');const {job}=await aiJson('jobs',owner,'POST',{kind:'embed',input:{input:body.input},title:'API embeddings'});return NextResponse.json(await waitAi(owner,job.id,request.signal));
   }
   if(path.join('/')==='v1/audio/transcriptions'&&request.method==='POST'){
    if(activeUploads>=2)throw new AiFailure('다른 파일을 받고 있어요. 잠시 후 다시 시도해 주세요.',429);activeUploads++;
    let upload:{id:string},language:FormDataEntryValue|null;
    try{
      const form=await audioForm(request);const file=form.get('file');language=form.get('language');if(!(file instanceof File)||file.size>200*1024*1024)throw new AiFailure('200 MB 이하의 음성 파일을 넣어 주세요.',413);
      if(form.get('model')&&form.get('model')!=='cbgpu-whisper')throw new AiFailure('model은 cbgpu-whisper를 사용해 주세요.');
      if(form.get('response_format')&&!['json','verbose_json'].includes(String(form.get('response_format'))))throw new AiFailure('현재는 JSON 전사 응답을 지원해요. SRT는 웹에서 받을 수 있어요.');
      const response=await aiInternal('uploads',owner,'POST',undefined,file.stream(),'?name='+encodeURIComponent(file.name));const data=await response.json();if(!response.ok)throw new AiFailure(data.message||'파일을 받지 못했어요.',response.status);upload=data;
    }finally{activeUploads--}
    const {job}=await aiJson('jobs',owner,'POST',{kind:'transcribe',input:{upload_id:upload.id,language},title:'API transcription'});const result=await waitAi(owner,job.id,request.signal);return NextResponse.json({text:result.text});
   }
   throw new AiFailure('지원하지 않는 AI API 경로입니다.',404);
  }
  const allowed=path.length===1&&['status','jobs','keys','uploads','chats'].includes(path[0])||path.length===2&&['jobs','keys','downloads','chats'].includes(path[0])&&uuid(path[1])||path.length===3&&path[0]==='jobs'&&uuid(path[1])&&['cancel','retry','artifact','download'].includes(path[2]);
  const chatMessage=path.length===3&&path[0]==='chats'&&uuid(path[1])&&path[2]==='messages';
  const projectRoute=path[0]==='projects'&&(
   path.length===1&&['GET','POST'].includes(request.method)||
   request.method==='DELETE'&&uuid(path[1]||'')&&(path.length===2||
    path.length===4&&path[2]==='files'&&uuid(path[3]))
  );
  const filePreparation=path[0]==='uploads'&&uuid(path[1]||'')&&(
   path.length===2&&['GET','DELETE'].includes(request.method)||
   path.length===3&&(path[2]==='prepare'&&request.method==='POST'||path[2]==='text'&&request.method==='GET')
  );
  if(!allowed&&!chatMessage&&!projectRoute&&!filePreparation)throw new AiFailure('Not found',404);
  if(path[0]==='uploads'&&path.length===1){
   if(request.method!=='POST')throw new AiFailure('Method not allowed',405);
   if(activeUploads>=2)throw new AiFailure('다른 파일을 받고 있어요. 잠시 후 다시 시도해 주세요.',429);activeUploads++;
   try{const response=await aiInternal('uploads',owner,'POST',undefined,request.body,'?name='+encodeURIComponent(request.nextUrl.searchParams.get('name')||'upload'));return new NextResponse(response.body,{status:response.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})}finally{activeUploads--}
  }
  if(path[0]==='jobs'&&path.length===1&&request.method==='POST'&&isKey&&body.kind==='python')throw new AiFailure('GPU 코드 실행에는 CBGPU 계정 로그인이 필요해요.',403);
  if(chatMessage&&request.method==='POST'){
   const existing=await aiJson('chats/'+path[1],owner);
   if(existing.chat.site_search){
    const content=typeof body.content==='string'?body.content.trim():'';
    if(!content||content.length>1000)throw new AiFailure('질문을 1,000자 이내로 입력해 주세요.');
    const previous=existing.chat.messages?.filter((message:{role:string})=>message.role==='user').at(-1)?.content;
    const lookup=content.length<20&&typeof previous==='string'?previous.slice(0,800)+' '+content:content;
    body.site_context=await cbgpuKnowledge(token,owner,lookup);
    body.web_search=false;body.research=false;
   }
  }
  const query=path[2]==='artifact'?'?path='+encodeURIComponent(request.nextUrl.searchParams.get('path')||''):'';
  const response=await aiInternal(path.join('/'),owner,request.method,request.method==='POST'?body:undefined,undefined,query);
  if(path[2]==='artifact'||path[0]==='downloads')return new NextResponse(response.body,{status:response.status,headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent((request.nextUrl.searchParams.get('path')||'output').split('/').pop()!),'Cache-Control':'no-store'}});
  const result=await response.json();
  if(response.ok&&request.method==='GET'&&result.job?.kind==='search'&&result.job?.result?.hits){if(isKey)throw new AiFailure('웹 검색 결과에는 CBGPU 계정 로그인이 필요해요.',403);const current=new Map((await aiSources(token)).map(s=>[s.id,s]));result.job.result.hits=result.job.result.hits.filter((h:{id:string})=>current.has(h.id)).map((h:{id:string;score:number;snippet?:string})=>({...current.get(h.id),snippet:/^(material|paper):/.test(h.id)&&typeof h.snippet==='string'?h.snippet.slice(0,350):current.get(h.id)?.snippet,score:h.score,text:undefined}))}
  return NextResponse.json(result,{status:response.status,headers:{'Cache-Control':'no-store'}});
 }catch(error){
  const known=error instanceof AiFailure||error instanceof RequestBodyError;
  const status=known?error.status:503;
  const message=known?error.message:'AI 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
  const type=status===401?'authentication_error':status===403?'permission_error':status===429?'rate_limit_error':status>=500?'server_error':'invalid_request_error';
  const headers:Record<string,string>={'Cache-Control':'no-store'};
  if(path[0]==='v1'&&status===429)headers['Retry-After']='5';
  return NextResponse.json(path[0]==='v1'?{message,error:{message,type}}:{message},{status,headers});
 }
}
async function route(request:NextRequest,context:{params:Promise<{path:string[]}>}){const response=await handle(request,context);response.headers.set('Cache-Control','no-store');response.headers.set('X-Robots-Tag','noindex, nofollow');return response}
export {route as GET,route as POST,route as DELETE};
