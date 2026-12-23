'use client';
import {useEffect,useState} from 'react';
import {useParams} from 'next/navigation';
import Link from 'next/link';
import {ArrowLeft,Download,FileText} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {useAuth} from '@/lib/useAuth';
import {getNativeBridge} from '@/lib/nativeBridge';
import {materialsToken,formatBytes} from '@/lib/materialsApi';
import {saveAiBlob} from '@/lib/aiClient';
import {Button} from '@/components/ui/button';
type Material={id:string;title:string;file_name:string;size_bytes:number;created_at:string;tags:string[]};
export default function MaterialDetail(){
 const {id}=useParams<{id:string}>();const {user}=useAuth();const [material,setMaterial]=useState<Material|null>(null),[error,setError]=useState(''),[downloadBusy,setDownloadBusy]=useState(false);
 useEffect(()=>{let cancelled=false;setMaterial(null);setError('');if(user)void supabase.from('shared_materials').select('id,title,file_name,size_bytes,created_at,tags').eq('id',id).eq('status','ready').maybeSingle().then(({data,error})=>{if(!cancelled){if(error||!data)setError('자료를 찾을 수 없거나 열람 권한이 없어요.');else setMaterial(data)}});return()=>{cancelled=true}},[id,user?.id]);
 async function download(){if(!material)return;setDownloadBusy(true);try{const token=await materialsToken(),bridge=getNativeBridge();if(bridge)await bridge.downloadMaterial({id:material.id,fileName:material.file_name,accessToken:token});else{const r=await fetch('/api/files/materials/'+id+'/content',{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error('파일을 받지 못했어요.');saveAiBlob(await r.blob(),material.file_name)}}catch(e){setError((e as Error).message)}finally{setDownloadBusy(false)}}
 return <div className="cb-page-content mx-auto max-w-3xl space-y-6"><Link href="/materials" className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4"/>자료 공유</Link>{error&&<p role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">{error}</p>}{!material&&!error?<p className="py-10 text-center text-muted-foreground">자료를 불러오고 있어요…</p>:material&&<><section className="space-y-5 rounded-2xl border bg-card p-5 sm:p-7"><FileText className="size-9 text-primary"/><h1 className="cb-page-title break-words">{material.title}</h1><p className="break-words text-sm text-muted-foreground">{material.file_name} · {formatBytes(material.size_bytes)}</p><div className="flex flex-wrap gap-2">{material.tags.map(tag=><span key={tag} className="rounded-full bg-muted px-3 py-1 text-sm">#{tag}</span>)}</div><Button onClick={()=>void download()} disabled={downloadBusy}><Download className="size-4"/>원본 다운로드</Button></section></>}</div>;
}
