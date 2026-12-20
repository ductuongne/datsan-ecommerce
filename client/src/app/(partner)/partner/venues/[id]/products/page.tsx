import { notFound } from 'next/navigation'
import { PartnerVenueProductsView } from '@/features/marketplace/components/partner-venue-products-view'

export default async function PartnerVenueProductsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const venueId = Number(id)
  if (!Number.isInteger(venueId) || venueId <= 0) {
    notFound()
  }
  return <PartnerVenueProductsView venueId={venueId} />
}
