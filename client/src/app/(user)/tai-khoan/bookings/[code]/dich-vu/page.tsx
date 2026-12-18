import { BookingServicesView } from '@/features/marketplace/components/booking-services-view'

export default async function BookingServicesPage({
  params,
}: {
  params: Promise<{ code: string }>
}) {
  const { code } = await params
  return <BookingServicesView code={code} />
}
