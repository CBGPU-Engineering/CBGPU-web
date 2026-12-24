import type { Metadata } from 'next';
import PcBookings from '@/components/pc/PcBookings';

export const metadata: Metadata = { title: 'Isaac Sim' };

export default function PcPage() {
  return <PcBookings />;
}
