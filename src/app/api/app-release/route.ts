import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {androidRelease} from '@/lib/appUpdates';
import {publishedRelease} from '@/lib/appReleaseSource';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){
 let local=null;
 try{local=androidRelease(JSON.parse(await readFile(process.env.CBGPU_ANDROID_RELEASE_PATH||join(process.cwd(),'public/downloads/android-release.json'),'utf8')))}catch{}
 const published=await publishedRelease(androidRelease);
 // The newer of the file an operator placed here and the newest GitHub release.
 const release=published&&(!local||published.buildNumber>local.buildNumber)?androidRelease(published):local;
 if(!release)return Response.json({message:'Release information unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
 return Response.json(release,{headers:{'Cache-Control':'no-store'}});
}
