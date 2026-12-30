/** Optional page-render workers. Everything stateful (API routes, writes, upgrades) stays in the primary process. */
import http from'node:http';
import{fork}from'node:child_process';
import{mkdtempSync}from'node:fs';
import os from'node:os';
import path from'node:path';

/** Only safe, non-API reads may leave the primary: API routes keep in-memory tickets, locks and limits. */
export function renderable(method:string|undefined,url:string|undefined){
 if(method!=='GET'&&method!=='HEAD')return false;
 let pathname:string;try{pathname=decodeURIComponent(new URL(url||'/','http://x').pathname)}catch{return false}
 return!/(^|\/)api(\/|$)/i.test(pathname);
}

/** Returns a forwarder that reports false when no worker is ready, so the primary renders the page itself. */
export function renderPool(script:string,count:number){
 const dir=mkdtempSync(path.join(os.tmpdir(),'cbgpu-render-')),ready:string[]=[];let turn=0,closing=false;
 const start=(index:number)=>{
  const socket=path.join(dir,`${index}-${Date.now()}.sock`);
  const child=fork(script,[],{env:{...process.env,CBGPU_WEB_RENDER_SOCKET:socket,CBGPU_WEB_RENDERERS:'0'}});
  child.on('message',()=>{ready.push(socket)});
  child.on('exit',()=>{const at=ready.indexOf(socket);if(at>=0)ready.splice(at,1);if(!closing)setTimeout(()=>start(index),2000).unref()});
  process.once('exit',()=>{closing=true;child.kill()});
 };
 for(let i=0;i<count;i++)start(i);
 return(request:http.IncomingMessage,response:http.ServerResponse)=>{
  if(!ready.length||!renderable(request.method,request.url))return false;
  const socketPath=ready[turn++%ready.length];
  const upstream=http.request({socketPath,method:request.method,path:request.url,headers:request.headers},reply=>{response.writeHead(reply.statusCode||502,reply.rawHeaders);reply.pipe(response)});
  upstream.on('error',()=>{if(response.headersSent)response.destroy();else{response.writeHead(502,{'content-length':'0'});response.end()}});
  response.on('close',()=>{if(!response.writableFinished)upstream.destroy()});
  upstream.end();
  return true;
 };
}
