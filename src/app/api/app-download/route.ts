// Serves /downloads/cbgpu.apk (see next.config.ts). Installed apps open that exact
// address in the browser, so the path stays and only the bytes follow the newest release.
import {createReadStream} from 'node:fs';
import {readFile,stat} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {Readable} from 'node:stream';
import {androidRelease} from '@/lib/appUpdates';
import {publishedRelease} from '@/lib/appReleaseSource';
export const runtime='nodejs';export const dynamic='force-dynamic';
function send(body:ReadableStream,length:string|null){
 const headers=new Headers({'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="cbgpu.apk"','Cache-Control':'no-store'});
 if(length)headers.set('Content-Length',length);
 return new Response(body,{headers});
}
export async function GET(){
 const manifest=process.env.CBGPU_ANDROID_RELEASE_PATH||join(process.cwd(),'public/downloads/android-release.json');
 const file=join(dirname(manifest),'cbgpu.apk');
 let local=null;
 try{local=androidRelease(JSON.parse(await readFile(manifest,'utf8')))}catch{}
 const published=await publishedRelease(androidRelease);
 if(published&&(!local||published.buildNumber>local.buildNumber)){
  try{const apk=await fetch(published.apkUrl,{cache:'no-store',signal:AbortSignal.timeout(120_000)});if(apk.ok&&apk.body)return send(apk.body,apk.headers.get('content-length'))}catch{}
 }
 try{const {size}=await stat(file);return send(Readable.toWeb(createReadStream(file)) as ReadableStream,String(size))}
 catch{return Response.json({message:'APK unavailable'},{status:404,headers:{'Cache-Control':'no-store'}})}
}
