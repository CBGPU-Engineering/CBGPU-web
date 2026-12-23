export type Question = { question: string; options: string[] };

export const QUESTION_PROMPT = [
  'Someone asked for a small web app. Before building, ask what would change the result most: who uses it, which features, what information is recorded, the look and mood.',
  'Ask 3 or 4 short questions in Korean, each with 2 to 4 short concrete answer choices. Never ask about technology, and never ask what the request already says.',
  'The app cannot send messages, take payments, upload files or log visitors in, so do not offer those.',
  'Write Korean in Hangul only: no Chinese characters, no Japanese.',
  'Reply as JSON only: {"questions":[{"question":"...","options":["...","..."]}]}',
].join('\n');

export function parseQuestions(reply: string): Question[] {
  try {
    const list = (JSON.parse(reply) as { questions?: unknown }).questions;
    if (!Array.isArray(list)) return [];
    return list.flatMap(item => {
      const question = typeof item?.question === 'string' ? item.question.trim().slice(0, 120) : '';
      const options = Array.isArray(item?.options) ? item.options.filter((o: unknown): o is string => typeof o === 'string' && !!o.trim()).map((o: string) => o.trim().slice(0, 40)).slice(0, 4) : [];
      return question && options.length > 1 ? [{ question, options }] : [];
    }).slice(0, 4);
  } catch {
    return [];
  }
}
