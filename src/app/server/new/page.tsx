'use client';
import{cpuReason}from'@/lib/centralCPU';
import{useCentralCPU}from'@/lib/useCentralCPU';
import CentralCPUNotice from '@/components/deploy/CentralCPUNotice';
import{useDeploymentCompute}from'@/lib/useDeploymentCompute';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import BackendPresets from '@/components/deploy/BackendPresets';
import {SERVER_RUNTIMES,legacyServerRuntime,serverGitEnvironment,type ServerRuntime} from '@/lib/serverRuntime';
import {serverDomains} from '@/lib/deployDomains';
import {serverProjectRequest} from '@/lib/deploymentApi';
import { useAuth } from '@/lib/useAuth';
import { useAlert } from '@/lib/alert';
import { formatMemoryLimit } from '@/lib/formatMemoryLimit';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { LoadingSpinner } from '@/components/ui/spinner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ArrowLeft, Plus, Trash2, Container, GitBranch,
  Lock, School, Globe, ShieldAlert, Layers,
} from 'lucide-react';

type DeployType = 'docker' | 'git' | 'compose';
type AccessScope = 'private' | 'school' | 'public';
type Runtime = ServerRuntime;

const RUNTIMES=SERVER_RUNTIMES;

const MEMORY_OPTS = ['128m', '256m', '512m', '1g', '2g', '4g', '8g', '16g'] as const;
type MemoryLimit = typeof MEMORY_OPTS[number];

type EnvEntry = { key: string; value: string };

interface FormState {
  name: string;
  description: string;
  deployType: DeployType;
  dockerImage: string;
  gitUrl: string;
  gitBranch: string;
  rootDirectory: string;
  composeFile:string;
  gatewayService:string;
  storageGB:string;
  runtime: Runtime;
  runCommand: string;
  containerPort: string;
  hostPort: string;
  accessScope: AccessScope;
  cpuLimit: string;
  memoryLimit: string;
  envVars: EnvEntry[];
}

const DEFAULT_FORM: FormState = {
  name: '',
  description: '',
  deployType: 'docker',
  dockerImage: '',
  gitUrl: '',
  gitBranch: 'main',
  rootDirectory: '.',
  composeFile:'',
  gatewayService:'api-gw',
  storageGB:'40',
  runtime: 'node22',
  runCommand: '',
  containerPort: '80',
  hostPort: '',
  accessScope: 'private',
  cpuLimit: '1',
  memoryLimit: '512m' as MemoryLimit,
  envVars: [],
};

const labelCls = 'text-sm font-semibold text-muted-foreground mb-1.5 block';
const cardCls = 'rounded-2xl border border-border/60 bg-card p-6 space-y-5';

const SCOPE_OPTS: { value: AccessScope; label: string; icon: React.ReactNode; desc: string }[] = [
  { value: 'private', label: '비공개',  icon: <Lock   className="size-4" />, desc: 'Tailscale VPN 접속자만' },
  { value: 'school',  label: '교내·VPN',   icon: <School className="size-4" />, desc: '교내 네트워크 + VPN' },
  { value: 'public',  label: '공개',   icon: <Globe  className="size-4" />, desc: '인터넷 어디서나 접근' },
];

export default function NewServerPage() {
  const { user, profile, isApproved, isLoading: authLoading } = useAuth();
  const permission=useDeploymentCompute(),central=useCentralCPU('compose'),[draftOnly,setDraftOnly]=useState(true),[personalDraft,setPersonalDraft]=useState(false);
  const { showError, showSuccess } = useAlert();
  const router = useRouter();

  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const otherSchool=central.enabled&&!!central.access?.school_id&&central.access.school_id!=='cbsh';const canStart=otherSchool?form.deployType==='compose'&&central.access?.allowed===true:permission.canExecute;const saveDraft=central.enabled&&personalDraft||permission.enabled&&(draftOnly||!canStart);
  const [domainName,setDomainName]=useState(''),[bulkEnv,setBulkEnv]=useState('');
  const [submitting, setSubmitting] = useState(false);const submissionRef=useRef(false);

  const set = <K extends keyof FormState>(key: K, val: FormState[K]) =>
    setForm(f => ({ ...f, [key]: val }));

  const addEnvVar    = () => set('envVars', [...form.envVars, { key: '', value: '' }]);
  const removeEnvVar = (i: number) => set('envVars', form.envVars.filter((_, idx) => idx !== i));
  const updateEnvVar = (i: number, field: 'key' | 'value', val: string) =>
    set('envVars', form.envVars.map((e, idx) => idx === i ? { ...e, [field]: val } : e));

  const handleSubmit = async () => {
    if (!user||submissionRef.current||central.enabled&&!personalDraft&&central.loading) return;
    if (!profile || profile.id !== user.id) { showError('계정 정보를 확인하지 못했어요. 새로고침 후 다시 시도하고, 계속되면 관리자에게 문의해 주세요.'); return; }
    if (!permission.enabled&&!isApproved) { showError('이름과 학번 확인이 필요해요. 프로필에서 정보를 확인해 주세요.'); return; }
    if (domainName&&!/^[a-z][a-z0-9-]{2,34}$/.test(domainName)) {showError('도메인 이름은 영문 소문자로 시작하는 3~35자의 영문·숫자·하이픈으로 입력해 주세요.');return;}
    if (!form.name.trim())                                         { showError('프로젝트 이름을 입력해 주세요.'); return; }
    if (form.deployType === 'docker' && !form.dockerImage.trim()) { showError('Docker 이미지 이름을 입력해 주세요.'); return; }
    if (form.deployType !== 'docker'    && !form.gitUrl.trim())      { showError('Git 저장소 주소를 입력해 주세요.'); return; }
    if (form.deployType==='git'&&/YOUR_PROJECT|YOUR_APP/.test(form.runCommand)){showError('실행 명령의 YOUR_PROJECT 또는 YOUR_APP을 실제 프로젝트 이름으로 바꿔 주세요.');return;}


    const hostPort      = form.hostPort.trim()?parseInt(form.hostPort):null;
    const containerPort = parseInt(form.containerPort);
    if (hostPort!==null&&(isNaN(hostPort)      || hostPort < 1024      || hostPort > 65535))      { showError('외부 포트는 1024~65535 사이의 숫자로 입력해 주세요.'); return; }
    if (isNaN(containerPort) || containerPort < 1 || containerPort > 65535) { showError('컨테이너 포트는 1~65535 사이의 숫자로 입력해 주세요.'); return; }

    const envVarsObj: Record<string, string> = {};
    for (const e of form.envVars) if (e.key.trim()) envVarsObj[e.key.trim()] = e.value;

    try{for(const line of bulkEnv.split('\n')){const text=line.trim();if(!text||text.startsWith('#'))continue;const pos=text.indexOf('=');if(pos<1)throw Error('환경변수는 KEY=value 형식으로 입력해 주세요.');const key=text.slice(0,pos).trim().replace(/^export\s+/,'');let value=text.slice(pos+1).trim();if((value.startsWith('\"')&&value.endsWith('\"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);envVarsObj[key]=value}}catch(error){showError(error instanceof Error?error.message:'환경변수를 확인해 주세요.');return;}
    let deploymentEnvironment=envVarsObj;try{if(form.deployType!=='docker')deploymentEnvironment=serverGitEnvironment(envVarsObj,form.runtime,form.rootDirectory)}catch(error){showError(error instanceof Error?error.message:'폴더 설정을 확인해 주세요.');return;}
    if(form.deployType==='compose'){const {CBGPU_RUNTIME_PRESET:unused,...values}=deploymentEnvironment;void unused;deploymentEnvironment={...values,CBGPU_DEPLOY_ENGINE:'compose',CBGPU_COMPOSE_FILE:form.composeFile,CBGPU_GATEWAY_SERVICE:form.gatewayService,CBGPU_STORAGE_GB:form.storageGB};}
    submissionRef.current=true;setSubmitting(true);
    const fresh=central.enabled&&!personalDraft?await central.refresh():null;if(central.enabled&&!personalDraft&&(!fresh||!fresh.school_id||fresh.school_id!==central.access?.school_id)){submissionRef.current=false;setSubmitting(false);showError('현재 학교가 바뀌었거나 CPU 할당을 확인하지 못했어요. 학교와 설정을 다시 확인해 주세요.');return;}
    const allocated=!!fresh?.school_id&&fresh.school_id!=='cbsh';if(allocated&&!fresh!.allowed){submissionRef.current=false;setSubmitting(false);showError(cpuReason(fresh!.reason)+' 입력한 설정은 유지돼요.');return;}const requestedDraft=central.enabled&&personalDraft?true:allocated?(draftOnly||form.deployType!=='compose'||!fresh!.allowed):saveDraft;
    setSubmitting(true);
    const { data:created, error, deployment_requested, warning } = await serverProjectRequest(undefined,{
      ...(central.enabled&&personalDraft?{execution_mode:'UNASSIGNED_V1',allocation_school_id:null,draft:true}:allocated?{execution_mode:'CENTRAL_V1',allocation_school_id:fresh!.school_id,draft:requestedDraft}:permission.enabled?{draft:requestedDraft}:{}),
      user_id:        user.id,
      user_email:     user.email,
      name:           form.name.trim(),
      description:    form.description.trim(),
      deploy_type:    form.deployType==='compose'?'git':form.deployType,
      docker_image:   form.deployType === 'docker' ? form.dockerImage.trim() : null,
      git_url:        form.deployType !== 'docker'    ? form.gitUrl.trim()      : null,
      git_branch:     form.deployType !== 'docker'    ? (form.gitBranch.trim() || 'main') : null,
      runtime:        form.deployType !== 'docker'    ? legacyServerRuntime(form.runtime)            : null,
      run_command:    form.deployType==='compose'?'docker compose up -d':form.deployType !== 'docker'    ? form.runCommand.trim()  : null,
      container_port: containerPort,
      host_port:      hostPort,
      access_scope:   form.accessScope,
      cpu_limit:      form.cpuLimit.trim()    || '1',
      memory_limit:   form.memoryLimit.trim() || '512m',
      env_vars:       deploymentEnvironment,
    });
    setSubmitting(false);submissionRef.current=false;

    if (error) {
      if (error.code === '23505') showError('이미 사용 중인 포트예요. 다른 포트를 입력해 주세요.');
      else if (error.code === '42501') showError('프로젝트를 만들 권한을 확인하지 못했어요. 프로필 승인 상태를 확인해 주세요.');
      else showError('프로젝트 생성 결과를 확인하지 못했어요. ' + error.message);
    } else {
      const retainedDraft=requestedDraft||created?.execution_mode==='UNASSIGNED_V1'||deployment_requested===false;if(!retainedDraft&&domainName&&created){try{await serverDomains(created.id,domainName)}catch(error){showError('배포를 요청했지만 도메인은 연결하지 못했어요. 프로젝트 상세에서 다시 연결해 주세요. '+(error instanceof Error?error.message:''));router.push('/server/'+created.id);return;}}
      showSuccess(warning||(retainedDraft?'프로젝트 초안을 저장했어요. 서버는 아직 실행하지 않았어요.':'프로젝트를 만들고 배포를 요청했어요.'));
      router.push('/server');
    }
  };

  if (authLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <LoadingSpinner size={56} label="인증 확인 중" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-6">
        <div className="bg-muted p-8 rounded-full">
          <ShieldAlert className="w-16 h-16 text-muted-foreground" />
        </div>
        <div className="space-y-2">
          <h1 className="cb-page-title">로그인이 필요해요</h1>
          <p className="cb-page-sub mt-1">
            로그인하고 서버 프로젝트를 만들어 보세요.
          </p>
        </div>
        <Button onClick={() => router.push('/auth/login?next=%2Fserver%2Fnew')} className="font-semibold px-10 h-12">
          로그인하기
        </Button>
      </div>
    );
  }

  return (
    <div className="cb-page-content animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
      <CentralCPUNotice {...central}/>{central.enabled&&<label className="flex items-start gap-3 rounded-2xl border bg-card p-4 text-sm"><input type="checkbox" checked={personalDraft} onChange={e=>setPersonalDraft(e.target.checked)}/><span>개인 초안으로 저장 (학교 CPU 연결 없음)<small className="mt-1 block text-muted-foreground">프로젝트 ID와 설정만 보관해요. 자원 실행은 시작하지 않으며, 나중에 같은 프로젝트를 실제 할당에 명시적으로 연결할 수 있어요.</small></span></label>}{otherSchool&&form.deployType!=='compose'&&<aside role="status" className="rounded-xl border p-4 text-sm"><p>이 학교의 새 서버 실행은 Docker Compose 방식만 지원해요. 일반 Docker·Git 런타임은 초안으로만 보관할 수 있어요.</p><Button type="button" variant="outline" onClick={()=>setForm(old=>({...old,deployType:'compose'}))}>Docker Compose로 전환</Button></aside>}{permission.enabled&&!personalDraft&&<label className="flex items-start gap-3 rounded-2xl border bg-card p-4 text-sm"><input type="checkbox" checked={saveDraft} disabled={!canStart||central.enabled&&central.loading} onChange={e=>setDraftOnly(e.target.checked)}/><span>프로젝트 초안만 저장<small className="mt-1 block text-muted-foreground">초안은 실행 권한 없이 보관할 수 있어요. 실행에는 해당 프로젝트 학교의 서버 사용 권한과 실제 자원 승인이 필요해요.</small></span></label>}
      {/* 상단 헤더 */}
      <div className="flex flex-col items-start sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <button
            onClick={() => router.back()} aria-label="이전 화면으로 돌아가기"
            className="flex shrink-0 items-center justify-center size-11 rounded-lg border border-border/60 bg-card text-muted-foreground hover:text-foreground hover:border-border transition-all"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div>
            <h1 className="cb-page-title">새 서버 프로젝트</h1>
            <p className="cb-page-sub mt-1">
              {saveDraft?'초안은 저장하고, 학교 실행 권한이 있을 때 배포할 수 있어요.':'배포를 시작하기 전에 현재 학교의 실행 권한을 확인해요.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="font-semibold text-sm h-9"
            onClick={() => router.back()}
            disabled={submitting}
          >
            취소
          </Button>
          <Button
            className="font-semibold text-sm h-9 px-6"
            onClick={handleSubmit}
            disabled={submitting||central.enabled&&!personalDraft&&(central.loading||!central.access?.school_id||otherSchool&&!central.access?.allowed)}
          >
            {submitting ? '생성 중…' : saveDraft?'프로젝트 초안 저장':'배포 시작'}
          </Button>
        </div>
      </div>

<BackendPresets onSelect={preset=>setForm(current=>({...current,deployType:preset.runtime?'git':'docker',...(preset.runtime?{runtime:preset.runtime,runCommand:preset.command||''}:{}),containerPort:preset.port,memoryLimit:preset.memory}))}/>
      {/* 메인 그리드 */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">

        {/* ── 왼쪽: 배포 설정 (3/5) ── */}
        <div className="lg:col-span-3 space-y-6">

          {/* 기본 정보 */}
          <section className={cardCls}>
            <h2 className="text-sm font-semibold text-muted-foreground">프로젝트 기본 정보</h2>
            <div className="space-y-4">
              <div>
                <label className={labelCls} htmlFor="server-project-name">프로젝트 이름 *</label>
                <Input
                  id="server-project-name" aria-required="true" placeholder="my-web-server"
                  value={form.name}
                  onChange={e => set('name', e.target.value)}
                  className="h-10"
                />
              </div>
              <div><label className={labelCls} htmlFor="server-domain-name">공개 주소</label><Input id="server-domain-name" placeholder="my-server" value={domainName} onChange={e=>setDomainName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,''))}/><p className="text-sm text-muted-foreground mt-2 break-all">{domainName||'자동 발급 이름'}.server.cbgpu.com · 공개 범위를 선택하고 배포하면 연결돼요.</p></div>
              <div>
                <label className={labelCls} htmlFor="server-description">설명</label>
                <Textarea id="server-description"
                  rows={3}
                  placeholder="이 서버에 대한 간단한 설명..."
                  value={form.description}
                  onChange={e => set('description', e.target.value)}
                  className="min-h-28"
                />
              </div>
            </div>
          </section>

          {/* 배포 방식 */}
          <section className={cardCls}>
            <h2 className="text-sm font-semibold text-muted-foreground">배포 방식</h2>

            {/* Deploy type 선택 카드 */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {([
                { value: 'docker', label: 'Docker 이미지', icon: <Container className="size-5" />, desc: 'Docker Hub 이미지로 바로 실행' },
                { value: 'git',    label: 'Git 저장소',     icon: <GitBranch  className="size-5" />, desc: 'Git 저장소 클론 후 실행' },
                { value:'compose',label:'Docker Compose',icon:<Layers className="size-5"/>,desc:'DB·Storage와 여러 서비스를 함께 배포' },
              ] as const).map(opt => (
                <button
                  key={opt.value} type="button" aria-pressed={form.deployType===opt.value}
                  onClick={()=>setForm(current=>({...current,deployType:opt.value,...(opt.value==='compose'?{containerPort:'8000',cpuLimit:'3',memoryLimit:'4g',accessScope:'public'}:{})}))}
                  className={`flex items-start gap-3 p-4 rounded-lg border text-left transition-all ${ form.deployType === opt.value ? 'border-primary bg-primary/5 text-foreground' : 'border-border/60 bg-muted/20 text-muted-foreground hover:border-border' }`}
                >
                  <span className={`mt-0.5 ${form.deployType === opt.value ? 'text-primary' : ''}`}>{opt.icon}</span>
                  <div>
                    <p className="font-semibold text-sm tracking-tight">{opt.label}</p>
                    <p className="text-sm opacity-60 mt-0.5">{opt.desc}</p>
                  </div>
                </button>
              ))}
            </div>

            {form.deployType==='compose'&&<div className="rounded-2xl bg-muted/30 border p-4 space-y-4"><p className="text-sm font-semibold">docker compose up -d</p><p className="text-sm text-muted-foreground leading-relaxed">저장소 폴더와 Compose 파일을 지정해 주세요. DB·Storage 데이터는 코드와 분리된 프로젝트 전용 영구 볼륨에 보관해요. 다른 프로젝트나 호스트 파일, Docker 제어 소켓에 접근하는 설정은 사용할 수 없어요.</p><div className="grid grid-cols-1 sm:grid-cols-2 gap-4"><label className="text-sm font-medium">Compose 파일<Input aria-label="Compose 파일" value={form.composeFile} onChange={e=>set('composeFile',e.target.value)} placeholder="compose.yaml / docker-compose.yml 자동 감지"/></label><label className="text-sm font-medium">HTTPS 연결 서비스<Input aria-label="Compose 게이트웨이 서비스" value={form.gatewayService} onChange={e=>set('gatewayService',e.target.value)} placeholder="api-gw"/></label></div><label className="block text-sm font-medium">영구 스토리지 (GB)<Input type="number" min="40" max="1024" value={form.storageGB} onChange={e=>set('storageGB',e.target.value)}/></label><p className="text-sm text-muted-foreground">컨테이너 포트에는 게이트웨이 서비스의 포트(예: 8000)를 입력해 주세요. 기존 데이터는 별도로 복원해야 해요.</p></div>}
            {/* Docker 필드 */}
            {form.deployType === 'docker' && (
              <div>
                <label className={labelCls} htmlFor="server-image">Docker 이미지 *</label>
                <Input
                  id="server-image" aria-required="true" placeholder="nginx:latest / python:3.11-slim"
                  value={form.dockerImage}
                  onChange={e => set('dockerImage', e.target.value)}
                  className="h-10 font-mono"
                />
                <p className="text-sm text-muted-foreground mt-1.5">Docker Hub 이미지 이름 (tag 포함)</p>
              </div>
            )}

            {/* Git 필드 */}
            {form.deployType !== 'docker' && (
              <div className="space-y-4">
                <div>
                  <label className={labelCls} htmlFor="server-git-url">Git 저장소 주소 *</label>
                  <Input
                    id="server-git-url" aria-required="true" placeholder="https://github.com/user/repo"
                    value={form.gitUrl}
                    onChange={e => set('gitUrl', e.target.value)}
                    className="h-10 font-mono"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls} htmlFor="server-git-branch">브랜치</label>
                    <Input
                      id="server-git-branch" placeholder="main"
                      value={form.gitBranch}
                      onChange={e => set('gitBranch', e.target.value)}
                      className="h-10"
                    />
                  </div>
                  <div className={form.deployType==='compose'?'hidden':''}>
                    <label className={labelCls} htmlFor="server-runtime">실행 환경 *</label>
                    <Select value={form.runtime} onValueChange={v => set('runtime', v as Runtime)}>
                      <SelectTrigger id="server-runtime" className="h-10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RUNTIMES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
<div><label className={labelCls} htmlFor="server-root-directory">프로젝트 폴더</label><Input id="server-root-directory" value={form.rootDirectory} onChange={e=>set('rootDirectory',e.target.value)} placeholder="services/api"/><p className="text-sm text-muted-foreground mt-2">저장소 안의 폴더를 지정해 주세요. 이 폴더에서 의존성을 설치하고 실행해요.</p></div>
                <div className={form.deployType==='compose'?'hidden':''}>
                  <label className={labelCls} htmlFor="server-run-command">실행 명령어</label>
                  <Input
                    id="server-run-command" placeholder="npm start  /  python app.py"
                    value={form.runCommand}
                    onChange={e => set('runCommand', e.target.value)}
                    className="h-10 font-mono"
                  />
                </div>
              </div>
            )}
          </section>

          {/* 환경변수 */}
          <section className={cardCls}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-muted-foreground">환경변수</h2>
              <Button variant="ghost" size="sm" onClick={addEnvVar} className="h-7 px-2 text-sm font-semibold gap-1">
                <Plus className="size-3" /> 추가
              </Button>
            </div>
            <details className="border rounded-2xl p-4"><summary className="text-sm cursor-pointer">.env 여러 항목 한 번에 붙여넣기</summary><label className="sr-only" htmlFor="server-env-bulk">서버 환경변수 .env</label><textarea id="server-env-bulk" className="mt-3 w-full min-h-40 rounded-lg border bg-background p-3 font-mono text-sm" value={bulkEnv} onChange={e=>setBulkEnv(e.target.value)} placeholder={'POSTGRES_PASSWORD=...\nJWT_SECRET=...\nSUPABASE_PUBLIC_URL=https://my-api.server.cbgpu.com'}/><p className="mt-2 text-sm text-muted-foreground">저장소의 .env.example과 README에서 필요한 항목을 확인해 주세요. 비밀 값은 프로젝트 소유자·편집자만 관리할 수 있어요.</p></details>
            {form.envVars.length === 0 ? (
              <button type="button"
                onClick={addEnvVar}
                className="w-full border border-dashed border-border/40 rounded-2xl py-8 text-center text-muted-foreground cursor-pointer hover:border-border/80 hover:bg-muted/10 transition-all"
              >
                <Plus className="size-5 mx-auto mb-2 opacity-30" />
                <span className="text-sm font-semibold">환경변수 추가</span>
              </button>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-[1fr_1fr_auto] gap-2 px-1">
                  <p className="text-sm font-semibold opacity-70">이름</p>
                  <p className="text-sm font-semibold opacity-70">값</p>
                  <span />
                </div>
                {form.envVars.map((e, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
                    <Input
                      aria-label={`${i+1}번째 환경변수 이름`} placeholder="DATABASE_URL"
                      value={e.key}
                      onChange={ev => updateEnvVar(i, 'key', ev.target.value)}
                      className="h-9 font-mono text-sm"
                    />
                    <Input
                      aria-label={`${i+1}번째 환경변수 값`} placeholder="값..."
                      value={e.value}
                      onChange={ev => updateEnvVar(i, 'value', ev.target.value)}
                      className="h-9 font-mono text-sm"
                    />
                    <button
                      type="button" aria-label={`${i+1}번째 환경변수 삭제`} onClick={() => removeEnvVar(i)}
                      className="flex shrink-0 items-center justify-center size-11 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* ── 오른쪽: 네트워크 & 리소스 (2/5) ── */}
        <div className="lg:col-span-2 space-y-6">

          {/* 포트 설정 */}
          <section className={cardCls}>
            <h2 className="text-sm font-semibold text-muted-foreground">포트 연결</h2>
            <div className="flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <label className={labelCls} htmlFor="server-host-port">호스트 포트 (자동 할당 가능)</label>
                <Input
                  type="number"
                  id="server-host-port" placeholder="자동 할당"
                  value={form.hostPort}
                  onChange={e => set('hostPort', e.target.value)}
                  className="h-10"
                />
              </div>
              <div className="pb-1 text-muted-foreground font-bold text-lg">:</div>
              <div className="min-w-0 flex-1">
                <label className={labelCls} htmlFor="server-container-port">컨테이너 포트</label>
                <Input
                  type="number"
                  id="server-container-port" placeholder="80"
                  value={form.containerPort}
                  onChange={e => set('containerPort', e.target.value)}
                  className="h-10"
                />
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              앱이 컨테이너에서 사용하는 포트 번호를 확인해 주세요.<br />
              호스트 포트는 외부 접속용이에요. 비워두면 사용 가능한 포트를 자동으로 정해요.
            </p>
          </section>

          {/* 접근 범위 */}
          <section className={cardCls}>
            <h2 className="text-sm font-semibold text-muted-foreground">접근 범위</h2>
            <div className="space-y-2">
              {SCOPE_OPTS.map(opt => (
                <button
                  key={opt.value} type="button" aria-pressed={form.accessScope===opt.value}
                  onClick={() => set('accessScope', opt.value)}
                  className={`w-full flex items-center gap-3 p-3.5 rounded-lg border text-left transition-all ${ form.accessScope === opt.value ? 'border-primary bg-primary/5' : 'border-border/60 bg-muted/20 hover:border-border' }`}
                >
                  <span className={`${form.accessScope === opt.value ? 'text-primary' : 'text-muted-foreground'}`}>
                    {opt.icon}
                  </span>
                  <div className="min-w-0">
                    <p className={`font-semibold text-sm tracking-tight ${form.accessScope === opt.value ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {opt.label}
                    </p>
                    <p className="text-sm text-muted-foreground mt-0.5">{opt.desc}</p>
                  </div>
                  <div className={`ml-auto size-4 rounded-full border flex items-center justify-center flex-shrink-0 transition-all ${ form.accessScope === opt.value ? 'border-primary bg-primary' : 'border-border' }`}>
                    {form.accessScope === opt.value && <div className="size-1.5 rounded-full bg-white" />}
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 리소스 제한 */}
          <section className={cardCls}>
            <h2 className="text-sm font-semibold text-muted-foreground">자원 제한</h2>
            <div className="space-y-4">
              <div>
                <label className={labelCls} htmlFor="server-cpu">CPU 코어</label>
                <Input
                  id="server-cpu" placeholder="1"
                  value={form.cpuLimit}
                  onChange={e => set('cpuLimit', e.target.value)}
                  className="h-10"
                />
                <p className="text-sm text-muted-foreground mt-1 opacity-50">0.5, 1, 2 …</p>
              </div>
              <div>
                <label className={labelCls} htmlFor="server-memory">메모리</label>
                <Select value={form.memoryLimit} onValueChange={v => set('memoryLimit', v as MemoryLimit)}>
                  <SelectTrigger id="server-memory" className="h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MEMORY_OPTS.map(m => (
                      <SelectItem key={m} value={m}>
                        {formatMemoryLimit(m)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </section>

          {/* 하단 신청 버튼 (모바일용 - lg 이상에서는 top bar 사용) */}
          <div className="lg:hidden flex gap-3">
            <Button variant="outline" className="flex-1 font-semibold text-sm h-11" onClick={() => router.back()} disabled={submitting}>
              취소
            </Button>
            <Button className="flex-1 font-semibold text-sm h-11" onClick={handleSubmit} disabled={submitting||central.enabled&&!personalDraft&&(central.loading||!central.access?.school_id||otherSchool&&!central.access?.allowed)}>
              {submitting ? '생성 중…' : saveDraft?'프로젝트 초안 저장':'배포 시작'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
