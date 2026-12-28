'use client'

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Modal } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { AUTH_ME_QUERY_KEY } from '@/features/identity/hooks/use-auth'
import { MY_PROFILE_QUERY_KEY } from '@/features/identity/hooks/use-profile'
import { usePaymentPolling, type PaymentSuccessEventPayload } from '../hooks/use-payment-polling'
import { createWalletTopup, getMyWallet } from '../services/payment.service'
import { SandboxVietQrButton } from './sandbox-vietqr-button'
import { VietQrBox } from './viet-qr-box'
import type { VietQrPaymentData } from '@/types/match'

const PRESET_AMOUNTS = ['50000', '100000', '200000', '500000', '1000000'] as const

interface WalletTopupModalProps {
  open: boolean
  onClose: () => void
  currentBalance: string
}

export function WalletTopupModal({
  open,
  onClose,
  currentBalance,
}: WalletTopupModalProps) {
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const [amountInput, setAmountInput] = useState('200000')
  const [qrData, setQrData] = useState<VietQrPaymentData | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const completedRef = useRef(false)

  useEffect(() => {
    if (open) {
      completedRef.current = false
    }
  }, [open, qrData?.transferContent])

  const topupMutation = useMutation({
    mutationFn: (amount: string) => createWalletTopup({ amount }),
    onSuccess: (data) => {
      setQrData(data)
      setFormError(null)
    },
    onError: (err) => {
      const msg =
        getApiErrorMessage(err, 'Không thể tạo mã nạp ví lúc này')
      setFormError(msg)
    },
  })

  const handleTopupSuccess = () => {
    if (completedRef.current) return
    completedRef.current = true
    void queryClient.invalidateQueries({ queryKey: ['wallet'] })
    void queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY })
    void queryClient.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY })
    showToast('Nạp tiền vào ví thành công', 'success')
    setQrData(null)
    onClose()
  }

  usePaymentPolling({
    enabled: open && Boolean(qrData),
    onPaid: (payload?: PaymentSuccessEventPayload) => {
      if (payload && payload.kind !== 'WALLET_TOPUP') return
      handleTopupSuccess()
    },
    onFallbackPoll: async () => {
      if (!qrData) return false
      const latest = await getMyWallet()
      const expectedMin =
        BigInt(currentBalance || '0') + BigInt(qrData.amount || '0')
      return BigInt(latest.walletBalance || '0') >= expectedMin
    },
  })

  const handleClose = () => {
    setQrData(null)
    setFormError(null)
    onClose()
  }

  const handleGenerateQr = () => {
    const cleaned = amountInput.replace(/\D/g, '')
    if (!cleaned || Number(cleaned) < 10_000) {
      setFormError('Số tiền nạp tối thiểu là 10.000 đ')
      return
    }
    setFormError(null)
    topupMutation.mutate(cleaned)
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Nạp tiền vào Ví DatSanVN"
      description="Chọn mệnh giá hoặc nhập số tiền cần nạp qua mã VietQR."
      footer={
        qrData ? (
          <Button variant="secondary" onClick={() => setQrData(null)}>
            Đổi số tiền
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={handleClose} disabled={topupMutation.isPending}>
              Hủy
            </Button>
            <Button
              variant="booking"
              isLoading={topupMutation.isPending}
              loadingText="Đang tạo mã QR..."
              onClick={handleGenerateQr}
            >
              Tạo mã VietQR
            </Button>
          </>
        )
      }
    >
      {qrData ? (
        <div className="flex flex-col gap-3">
          <VietQrBox
            amount={qrData.amount}
            transferContent={qrData.transferContent}
            qrCodeUrl={qrData.qrCodeUrl}
          />
          <SandboxVietQrButton
            transferContent={qrData.transferContent}
            amount={qrData.amount}
            onConfirmed={handleTopupSuccess}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {PRESET_AMOUNTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setAmountInput(preset)
                  setFormError(null)
                }}
                className={
                  amountInput === preset
                    ? 'h-11 cursor-pointer rounded-md bg-booking px-3 font-mono text-label font-bold tabular-nums text-on-brand'
                    : 'h-11 cursor-pointer rounded-md bg-surface-muted px-3 font-mono text-label font-bold tabular-nums text-primary hover:bg-surface-muted-hover'
                }
              >
                {formatVnd(preset)}
              </button>
            ))}
          </div>

          <Input
            label="Số tiền muốn nạp (VND)"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            inputMode="numeric"
            className="font-mono tabular-nums"
            error={formError ?? undefined}
            microText="Số tiền nạp tối thiểu 10.000 đ."
          />
        </div>
      )}
    </Modal>
  )
}
