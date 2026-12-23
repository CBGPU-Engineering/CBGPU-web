// 말로 만들기의 시작 틀. 모델은 처음부터 쓰지 않고 동작하는 틀을 고친다.
export type BuilderTemplate = { id: string; label: string; example: string; html: string };

const page = (title: string, body: string, script: string) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #f6f7f9; color: #1c1e21; }
  main { max-width: 560px; margin: 0 auto; }
  .card { background: #fff; border-radius: 16px; padding: 16px; margin-bottom: 12px; box-shadow: 0 1px 3px #0001; }
  button { border: 0; border-radius: 10px; padding: 10px 14px; background: #2563eb; color: #fff; cursor: pointer; }
  input { border: 1px solid #ccd; border-radius: 10px; padding: 10px; }
</style>
</head>
<body>
<main>
<h1>${title}</h1>
${body}
</main>
<script>
${script}
</script>
</body>
</html>`;

export const builderTemplates: BuilderTemplate[] = [
  {
    id: 'meal', label: '급식', example: '급식 알림 사이트 만들어줘. 오늘 메뉴를 크게 보여줘.',
    html: page('이번 주 급식', '<div id="list"></div>', `// 예시 데이터입니다. 실제 급식 정보와 연결되어 있지 않습니다.
const meals = { 월: ['쌀밥', '된장국', '불고기'], 화: ['잡곡밥', '미역국', '생선구이'], 수: ['카레라이스', '단무지'], 목: ['쌀밥', '김치찌개', '계란말이'], 금: ['비빔밥', '요구르트'] };
const list = document.getElementById('list');
for (const [day, menu] of Object.entries(meals)) {
  const card = document.createElement('div');
  card.className = 'card';
  card.textContent = day + '요일: ' + menu.join(', ');
  list.appendChild(card);
}`),
  },
  {
    id: 'poll', label: '투표', example: '동아리 회식 메뉴 투표 사이트 만들어줘.',
    html: page('투표', '<div id="options"></div>', `const votes = { '선택 1': 0, '선택 2': 0 };
const box = document.getElementById('options');
function render() {
  box.textContent = '';
  for (const name of Object.keys(votes)) {
    const card = document.createElement('div');
    card.className = 'card';
    const button = document.createElement('button');
    button.textContent = name + ' (' + votes[name] + '표)';
    button.onclick = () => { votes[name]++; render(); };
    card.appendChild(button);
    box.appendChild(card);
  }
}
render();`),
  },
  {
    id: 'intro', label: '소개 페이지', example: '로봇 동아리 소개 페이지 만들어줘.',
    html: page('우리 동아리', '<div class="card"><h2>소개</h2><p>함께 만들고 배우는 동아리입니다.</p></div><div class="card"><h2>활동</h2><ul><li>정기 모임</li><li>프로젝트</li></ul></div>', ''),
  },
  {
    id: 'blank', label: '빈 화면', example: '할 일 목록 앱 만들어줘.',
    html: page('새 앱', '<div class="card" id="app">여기에 내용을 만듭니다.</div>', ''),
  },
];
