import { VenueDetailView } from '@/features/booking-o2o/components/venue-detail-view'

export default async function VenueDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  return <VenueDetailView slug={slug} />
}
