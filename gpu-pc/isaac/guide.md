# 시작하기

- 이 탭은 VS Code, 다른 탭은 Isaac Sim이에요. 두 탭은 같은 파일을 써요.
- 터미널에서 창을 띄우는 프로그램을 실행하면 **Isaac Sim 탭**에 창이 나와요.
- Isaac Sim을 닫았다면 터미널에 `isaac-sim`을 입력하거나, Isaac Sim 탭의 빈 화면을 오른쪽 클릭해서 다시 열어요.

## 강화학습 해 보기

메뉴에서 터미널 → 새 터미널을 열고 입력하세요.

```bash
train --task Isaac-Cartpole --num_envs 1024 --max_iterations 100    # 창 없이 빠르게 학습
train --task Isaac-Cartpole --num_envs 64 --viz kit                 # 학습하는 모습 보기
play  --task Isaac-Cartpole --num_envs 32 --viz kit                 # 학습한 결과 보기
isaaclab list_envs                                                  # 준비된 환경 목록
```

결과는 터미널을 연 폴더의 `logs`에 저장돼요. GPU 메모리가 부족하면 Isaac Sim 창을 닫고 학습하거나 `--num_envs`를 줄여 보세요.

## 알아두기

- 탭을 닫거나 컴퓨터를 꺼도 예약한 동안에는 학습이 계속 돌아요. 다시 열면 이어서 볼 수 있어요.
- 예약이 끝나면 돌던 학습은 멈춰요. 다음 예약에서 같은 `train` 명령에 `--checkpoint $PWD/logs/…/model_100.pt`처럼 저장된 파일을 붙이면 거기서부터 이어서 학습해요.
- 탭을 24일 넘게 한 번도 열지 않으면 터미널이 정리되면서 학습도 멈춰요. 긴 학습은 가끔 열어 확인하세요. 파일은 50GB까지 남아요.
- 30일 동안 쓰지 않으면 파일이 지워져요. 중요한 파일은 내려받거나 GitHub에 올려 두세요.
- `pip install`로 설치한 패키지도 다음 예약 때 남아 있어요.
- 예제 코드는 `/workspace/isaaclab`에 있어요(읽기 전용).
