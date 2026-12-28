import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  CreateVoucherRequest,
  EligibleVoucherOption,
  EligibleVouchersQuery,
  ListVouchersQuery,
  UpdateVoucherRequest,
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
  if (query.shopId) params.set('shopId', String(query.shopId))
  if (query.appliesTo) params.set('appliesTo', query.appliesTo)
  if (query.voucherCategory) params.set('voucherCategory', query.voucherCategory)
  if (query.isActive !== undefined) params.set('isActive', String(query.isActive))
  if (query.includeAll !== undefined) params.set('includeAll', String(query.includeAll))
  if (query.search) params.set('search', query.search)
  const qs = params.toString()
  return apiFetch<VoucherItem[]>(`/engage-promo/vouchers${qs ? `?${qs}` : ''}`)
}

export async function listMyVouchers(): Promise<VoucherItem[]> {
  const res = await apiFetch<VoucherItem[]>('/engage-promo/vouchers/my')
  return res.data
}

export async function listEligibleVouchers(
  query: EligibleVouchersQuery,
): Promise<EligibleVoucherOption[]> {
  const params = new URLSearchParams()
  params.set('targetType', query.targetType)
  if (query.orderAmount) params.set('orderAmount', query.orderAmount)
  if (query.shopId) params.set('shopId', String(query.shopId))
  if (query.slotStartTime) params.set('slotStartTime', query.slotStartTime)
  if (query.slotEndTime) params.set('slotEndTime', query.slotEndTime)
  const res = await apiFetch<EligibleVoucherOption[]>(
    `/engage-promo/vouchers/eligible?${params.toString()}`,
  )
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

export async function createVoucher(payload: CreateVoucherRequest): Promise<VoucherItem> {
  const res = await apiFetch<VoucherItem>('/engage-promo/vouchers', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function updateVoucher(
  voucherId: number,
  payload: UpdateVoucherRequest,
): Promise<VoucherItem> {
  const res = await apiFetch<VoucherItem>(`/engage-promo/vouchers/${voucherId}`, {
    method: 'PUT',
    body: payload,
  })
  return res.data
}

export async function deleteVoucher(voucherId: number): Promise<void> {
  await apiFetch(`/engage-promo/vouchers/${voucherId}`, {
    method: 'DELETE',
  })
}
