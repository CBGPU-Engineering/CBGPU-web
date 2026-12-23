import { hostedDocument } from '@/lib/appBuilder';
import { appHtml } from '@/lib/appStore';

export const runtime = 'nodejs';

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const html = /^[a-f0-9]{16}$/.test(id) ? appHtml(id) : null;
  if (!html) return new Response('Not found', { status: 404 });
  // The sandboxing Content-Security-Policy is set in next.config.ts, where it wins over the site-wide one.
  return new Response(hostedDocument(html, id), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'no-store',
    },
  });
}
