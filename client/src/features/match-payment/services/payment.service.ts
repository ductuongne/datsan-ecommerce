import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AdminPaymentTransactionItem,
  ListAdminTransactionsQuery,
  ListMyTransactionsQuery,
  PaymentTargetRequest,
  PaymentTransactionItem,
  SandboxVietQrRequest,
  SandboxVietQrResponse,
  VerifyDocumentRequest,
  VerifyDocumentResponse,
  VietQrPaymentData,
  WalletBalanceData,
  WalletTopupRequest,
  WalletTopupStatusData,
} from '@/types/match'

export async function getMyWallet(): Promise<WalletBalanceData> {
  const res = await apiFetch<WalletBalanceData>('/match-payment/payments/wallet')
  return res.data
}

export async function getWalletTopupStatus(
  transferContent: string,
): Promise<WalletTopupStatusData> {
  const res = await apiFetch<WalletTopupStatusData>(
    `/match-payment/payments/wallet/topup/status?transferContent=${encodeURIComponent(transferContent)}`,
  )
  return res.data
}

export async function createWalletTopup(payload: WalletTopupRequest): Promise<VietQrPaymentData> {
  const res = await apiFetch<VietQrPaymentData>('/match-payment/payments/wallet/topup', {
    method: 'POST',
    body: payload,
  })
  return res.data
}

export async function payWithWallet(
  payload: PaymentTargetRequest,
  idempotencyKey?: string,
): Promise<unknown> {
  const res = await apiFetch<unknown>('/match-payment/payments/wallet', {
    method: 'POST',
    body: payload,
    idempotencyKey,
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
  if (query.transactionType) params.set('transactionType', query.transactionType)
  if (query.status) params.set('status', query.status)
  if (query.onlyPayouts !== undefined) {
    params.set('onlyPayouts', String(query.onlyPayouts))
  }
  const qs = params.toString()
  return apiFetch<PaymentTransactionItem[]>(
    `/match-payment/payments/transactions${qs ? `?${qs}` : ''}`,
  )
}

export async function listAdminTransactions(
  query: ListAdminTransactionsQuery = {},
): Promise<ApiSuccessResponse<AdminPaymentTransactionItem[]>> {
  const params = new URLSearchParams()
  if (query.page) params.set('page', String(query.page))
  if (query.limit) params.set('limit', String(query.limit))
  if (query.transactionType) params.set('transactionType', query.transactionType)
  if (query.provider) params.set('provider', query.provider)
  if (query.status) params.set('status', query.status)
  if (query.errorCode) params.set('errorCode', query.errorCode)
  if (query.excludePayouts !== undefined) {
    params.set('excludePayouts', String(query.excludePayouts))
  }
  if (query.search) params.set('search', query.search)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  const qs = params.toString()
  return apiFetch<AdminPaymentTransactionItem[]>(
    `/match-payment/payments/admin/transactions${qs ? `?${qs}` : ''}`,
  )
}

export async function simulateSandboxVietQr(
  payload: SandboxVietQrRequest,
): Promise<SandboxVietQrResponse> {
  const res = await apiFetch<SandboxVietQrResponse>(
    '/match-payment/payments/vietqr/sandbox-confirm',
    {
      method: 'POST',
      body: payload,
    },
  )
  return res.data
}

export async function verifySignedDocument(
  payload: VerifyDocumentRequest,
): Promise<VerifyDocumentResponse> {
  const res = await apiFetch<VerifyDocumentResponse>(
    '/match-payment/payments/documents/verify',
    {
      method: 'POST',
      body: payload,
    },
  )
  return res.data
}
