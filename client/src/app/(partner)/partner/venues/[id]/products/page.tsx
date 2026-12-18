import { PartnerVenueProductsView } from '@/features/marketplace/components/partner-venue-products-view'

export default async function PartnerVenueProductsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <PartnerVenueProductsView venueId={Number(id)} />
}
