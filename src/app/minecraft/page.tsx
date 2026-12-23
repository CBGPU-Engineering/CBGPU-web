import type { Metadata } from 'next';
import MinecraftServers from '@/components/minecraft/MinecraftServers';

export const metadata: Metadata = { title: '마인크래프트 서버' };

export default function MinecraftPage() {
  return <MinecraftServers />;
}
