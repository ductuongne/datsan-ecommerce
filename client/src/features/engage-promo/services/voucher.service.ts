import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ListVouchersQuery,
  ValidateVoucherRequest,
  VoucherItem,
  VoucherValidationData,
} from '@/types/promo'

export async function listPublicVouchers(
  query: ListVouchersQuery = {},
): Promise<ApiSuccessResponse<VoucherItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.appliesTo) params.set('appliesTo', query.appliesTo)
  if (query.voucherCategory) params.set('voucherCategory', query.voucherCategory)
  if (query.isActive !== undefined) params.set('isActive', String(query.isActive))
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<VoucherItem[]>(`/engage-promo/vouchers${qs ? `?${qs}` : ''}`)
}

export async function listMyVouchers(): Promise<VoucherItem[]> {
  const res = await apiFetch<VoucherItem[]>('/engage-promo/vouchers/my')
  return res.data
}

export async function validateVoucher(
  payload: ValidateVoucherRequest,
): Promise<VoucherValidationData> {
  const res = await apiFetch<VoucherValidationData>('/engage-promo/vouchers/validate', {
    method: 'POST',
    body: payload,
  })
  return res.data
}
