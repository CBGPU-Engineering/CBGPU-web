# 컴퓨터 두 대로 운영하기

- **웹 컴퓨터**: 지금의 cbgpu.com 그대로.
- **GPU 컴퓨터**: 만들기, 채팅, 배포한 앱, 마인크래프트. 만들기·채팅은 `ai.cbgpu.com`, 마인크래프트 화면은 `minecraft.cbgpu.com`을 씁니다.

GPU 컴퓨터에도 같은 코드를 빌드해 둡니다. 웹 컴퓨터는 설정 없이도 공식 주소의 AI·마인크래프트 화면을 위 두 주소로 보냅니다. GPU 컴퓨터에 서비스 키가 없으면 로그인한 사용자 자신의 토큰으로 세션과 학교 AI 권한을 확인합니다. 다른 메뉴를 열면 웹 컴퓨터로 돌아갑니다.

## 두 컴퓨터 모두

| 값 | 예 |
| --- | --- |
| `CBGPU_BUILDER_URL` | `https://ai.cbgpu.com` (빌드할 때도 필요) |
| `CBGPU_MINECRAFT_URL` | `https://minecraft.cbgpu.com` (빌드할 때도 필요, 없으면 위 주소) |

## GPU 컴퓨터만

| 값 | 설명 |
| --- | --- |
| Supabase 값들 | 웹 컴퓨터의 Supabase 를 가리키게 둡니다 (계정 공유) |
| `CBGPU_MAIN_URL` | 기본 `https://cbgpu.com` |
| `OLLAMA_URL`, `OLLAMA_MODEL` | 로컬 AI |
| `CBGPU_APPS_DOMAIN` | 배포한 앱 주소 (`app-<id>.<도메인>`) |
| `CBGPU_MC=1` | 웹에서 마인크래프트 서버 상태 보기 |
| `~/.cbgpu-minecraft/addresses.json` | 바깥 접속 주소 `{"java":["A","B","C"]}` (로컬 25565, 25566, 25567) |

Cloudflare 에서 `ai`, `minecraft`, `app-*` 주소는 GPU 컴퓨터의 터널로 연결합니다. 웹 컴퓨터에는 `OLLAMA_URL`, `CBGPU_MC`를 넣지 않습니다.

앱 데이터(`~/.cbgpu-apps`)와 마인크래프트 월드(`~/.cbgpu-minecraft`)는 GPU 컴퓨터에만 있으니 따로 백업해야 합니다.

## 마인크래프트 서버

`node scripts/minecraft-host.mts` 가 Java 서버 3개를 항상 켜 두고, 꺼지면 다시 켭니다. 웹사이트와 따로 돌아가므로 사이트를 다시 빌드해도 접속이 끊기지 않습니다. GPU 컴퓨터에는 로그인할 때 자동 실행되게 작업 스케줄러에 등록합니다. 기록은 `~/.cbgpu-minecraft/host.log` 에 남습니다.
허용 목록이 없어 주소를 아는 정품 계정은 누구나 들어올 수 있습니다. 다시 막으려면 `src/lib/mcRules.ts` 에서 `white-list=true`, `enforce-whitelist=true` 로 바꿉니다.

자동 복구: 꺼지거나 3분 동안 응답이 없는 서버, 죽은 중계 프로그램, 5분 동안 바깥에서 닿지 않는 중계를 다시 시작합니다. 관리 프로그램 자체가 죽으면 작업 스케줄러가 5분 안에 다시 켭니다. 완전히 끄려면 작업 스케줄러에서 'CBGPU Minecraft' 를 사용 안 함으로 바꿉니다.

Linux 에서는 작업 스케줄러 대신 systemd 사용자 서비스로 등록합니다(`deploy/minecraft/cbgpu-minecraft.service`에 방법이 있습니다). 관리 프로그램이 죽으면 15초 뒤 다시 켜집니다. 끄려면 `systemctl --user disable --now cbgpu-minecraft`. Java 는 `~/.cbgpu-minecraft/java/<이름>/bin/java`, 중계 프로그램은 `~/.cbgpu-minecraft/playit/playitd` 에 둡니다.

### 월드 백업

- 6시간마다, 그사이 누가 접속했던 서버의 월드만 `~/.cbgpu-minecraft/backups/<서버>/`에 압축합니다(파일 이름은 UTC 시각).
- 서버마다 최근 8개 + 하루 1개씩 14일치를 남기고, 10GB를 넘으면 오래된 것부터 지웁니다. 디스크 여유가 20GB 미만이면 백업을 건너뜁니다.
- 되돌리기: `node scripts/minecraft-restore.mts java`로 목록을 보고 `node scripts/minecraft-restore.mts java <파일>`. 바뀌기 전 월드는 서버 폴더의 `replaced-<시각>`에 남습니다.
- 백업은 같은 디스크에 있으므로 디스크 고장에는 대비가 되지 않습니다.
