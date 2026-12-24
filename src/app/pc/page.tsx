import type { Metadata } from 'next';
import PcBookings from '@/components/pc/PcBookings';

export const metadata: Metadata = { title: 'GPU 컴퓨터 예약' };

export default function PcPage() {
  return <PcBookings />;
}
