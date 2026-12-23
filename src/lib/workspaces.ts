import {siteHref} from './siteHref';
import{safeAuthReturn}from'./authReturn';
export type WorkspaceId='student'|'researcher';
// Students and research share one home and one feature list.
const primary=['/study','/timetable','/meal','/wakeup','/ai','/dashboard','/deploy','/minecraft','/materials','/community'];
const shared={label:'홈',eyebrow:'필요한 일을 한곳에서.',description:'자습, 급식부터 GPU, 배포, 제작까지 바로 이용하세요.',primary};
export const workspaces:Record<WorkspaceId,{name:string;label:string;eyebrow:string;description:string;host:string;accent:string;primary:string[]}>={
 student:{...shared,name:'',host:'student.cbgpu.com',accent:'#4678ed'},
 researcher:{...shared,name:'',host:'researcher.cbgpu.com',accent:'#4678ed'},
};
export const workspaceIds:WorkspaceId[]=['student','researcher'];
export function isWorkspace(value:unknown):value is WorkspaceId{return value==='student'||value==='researcher'}
/** Old bookmarks, native clients and saved preferences still resolve to the combined space. */
export function normalizeWorkspace(value:unknown):WorkspaceId|null{return value==='developer'?'researcher':isWorkspace(value)?value:null}
export function workspaceForHost(host:string):WorkspaceId|undefined{return host==='developer.cbgpu.com'?'researcher':workspaceIds.find(id=>workspaces[id].host===host)}
export const workspaceOrigins=['https://cbgpu.com','https://www.cbgpu.com','https://app.cbgpu.com','https://student.cbgpu.com','https://researcher.cbgpu.com','https://developer.cbgpu.com'];
export function safeWorkspacePath(path:string){return safeAuthReturn(path)}
// Discovery preferences do not grant permissions.
const paths=['/study','/timetable','/meal','/wakeup','/materials','/ai','/ai/chat','/dashboard','/dashboard/ssh-guide','/compute','/pc','/deploy','/server','/minecraft','/latex','/notes','/manufacturing','/manufacturing/print','/manufacturing/laser','/clubs','/community','/contests','/match','/polls','/feed','/tools','/games','/download','https://docs.cbgpu.com','https://arxiv.cbgpu.com'];
export const workspaceServicePaths:Record<WorkspaceId,string[]>={student:paths,researcher:paths};
export function appWorkspaceHome(mode:WorkspaceId){return siteHref((process.env.NEXT_PUBLIC_CBGPU_DEMO==='1'?'/?mode=':'https://app.cbgpu.com/?mode=')+mode)}
