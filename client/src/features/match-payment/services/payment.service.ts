import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  ListMyTransactionsQuery,
  PaymentTargetRequest,
  PaymentTransactionItem,
  VietQrPaymentData,
  WalletBalanceData,
  WalletTopupRequest,
} from '@/types/match'

export async function getMyWallet(): Promise<WalletBalanceData> {
  const res = await apiFetch<WalletBalanceData>('/match-payment/payments/wallet')
  return res.data
}

export async function createWalletTopup(payload: WalletTopupRequest): Promise<VietQrPaymentData> {
  const res = await apiFetch<VietQrPaymentData>('/match-payment/payments/wallet/topup', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function payWithWallet(payload: PaymentTargetRequest): Promise<unknown> {
  const res = await apiFetch<unknown>('/match-payment/payments/wallet', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function createVietQr(payload: PaymentTargetRequest): Promise<VietQrPaymentData> {
  const res = await apiFetch<VietQrPaymentData>('/match-payment/payments/vietqr', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function listMyTransactions(
  query: ListMyTransactionsQuery = {},
): Promise<ApiSuccessResponse<PaymentTransactionItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.scope) params.set('scope', query.scope)
  if (query.userId) params.set('userId', String(query.userId))
  if (query.provider) params.set('provider', query.provider)
  if (query.transactionType) params.set('transactionType', query.transactionType)
  if (query.status) params.set('status', query.status)
  if (query.search) params.set('search', query.search)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  const qs = params.toString()
  return apiFetch<PaymentTransactionItem[]>(
    `/match-payment/payments/transactions${qs ? `?${qs}` : ''}`,
  )
}

export async function listAdminTransactions(
  query: Omit<ListMyTransactionsQuery, 'scope'> = {},
): Promise<ApiSuccessResponse<PaymentTransactionItem[]>> {
  return listMyTransactions({ ...query, scope: 'all' })
}
