import { apiFetch } from '@/lib/api'
import type {
  AssignVenueProductRequest,
  UpdateVenueProductRequest,
  VenueProductItem,
} from '@/types/shop'

export async function listVenueProducts(
  venueId: number,
  includeUnavailable = false,
): Promise<VenueProductItem[]> {
  const qs = includeUnavailable ? '?includeUnavailable=true' : ''
  const res = await apiFetch<VenueProductItem[]>(
    `/marketplace/venue-products/venues/${venueId}${qs}`,
  )
  return res.data
}

export async function assignVenueProduct(
  payload: AssignVenueProductRequest,
): Promise<VenueProductItem> {
  const res = await apiFetch<VenueProductItem>('/marketplace/venue-products', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateVenueProduct(
  id: number,
  payload: UpdateVenueProductRequest,
): Promise<VenueProductItem> {
  const res = await apiFetch<VenueProductItem>(`/marketplace/venue-products/${id}`, {
    method: 'PUT',
    body: payload,
  })
  return res.data
}

export async function deleteVenueProduct(id: number): Promise<void> {
  await apiFetch(`/marketplace/venue-products/${id}`, {
    method: 'DELETE',
  })
}
