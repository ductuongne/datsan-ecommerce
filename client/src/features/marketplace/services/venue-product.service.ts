import { apiFetch } from '@/lib/api'
import type { VenueProductItem } from '@/types/shop'

export async function listVenueProducts(venueId: number): Promise<VenueProductItem[]> {
  const res = await apiFetch<VenueProductItem[]>(
    `/marketplace/venue-products/venues/${venueId}`,
  )
  return res.data
}
