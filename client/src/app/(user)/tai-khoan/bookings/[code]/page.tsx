import { UserBookingDetailView } from '@/features/booking-o2o/components/user-booking-detail-view'

export default async function UserBookingDetailPage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  return <UserBookingDetailView code={code} />
}
