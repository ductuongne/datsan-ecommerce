import type { Metadata } from 'next'
import { KeoListView } from '@/features/match-payment/components/keo-list-view'

export const metadata: Metadata = {
  title: 'Ghép kèo & chia tiền sân thể thao',
}

export default function KeoPage() {
  return <KeoListView />
}
