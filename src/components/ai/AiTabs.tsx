import Link from 'next/link';

export default function AiTabs({ current }: { current: 'build' | 'chat' }) {
  return (
    <nav aria-label="CBGPU AI" className="flex justify-center gap-1 p-2">
      {([['build', '/ai', '만들기'], ['chat', '/ai/chat', '채팅']] as const).map(([id, href, label]) => (
        <Link key={id} href={href} aria-current={id === current ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center rounded-full px-5 text-sm font-bold ${id === current ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}>{label}</Link>
      ))}
    </nav>
  );
}
