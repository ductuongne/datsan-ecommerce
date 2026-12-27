'use client'

import { useMutation } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useToast } from '@/providers/toast-provider'
import { simulateSandboxVietQr } from '../services/payment.service'

interface SandboxVietQrButtonProps {
  transferContent: string
  amount: string
  disabled?: boolean
  onConfirmed: () => void
}

const SANDBOX_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_SANDBOX_PAYMENT === 'true' ||
  (process.env.NEXT_PUBLIC_ENABLE_SANDBOX_PAYMENT !== 'false' &&
    process.env.NODE_ENV !== 'production')

export function SandboxVietQrButton({
  transferContent,
  amount,
  disabled = false,
  onConfirmed,
}: SandboxVietQrButtonProps) {
  const { data: me } = useMe()
  const { showToast } = useToast()

  const canUseSandbox = SANDBOX_ENABLED || me?.role === 'ADMIN'

  const sandboxMutation = useMutation({
    mutationFn: () =>
      simulateSandboxVietQr({
        transferContent,
        amount,
      }),
    onSuccess: (res) => {
      if (res.processed && res.status === 'PAID') {
        onConfirmed()
        return
      }
      if (res.ignored) {
        showToast(
          `Giao dịch đã được ghi nhận trước đó (${res.reason ?? 'DUPLICATE'})`,
          'neutral',
        )
        onConfirmed()
        return
      }
      showToast(
        `Giả lập giao dịch không thành công (${res.errorCode ?? 'FAILED'})`,
        'error',
      )
    },
    onError: (err) => {
      showToast(
        getApiErrorMessage(err, 'Không thể xác nhận thanh toán Sandbox'),
        'error',
      )
    },
  })

  if (!canUseSandbox || !transferContent) return null

  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-booking-soft p-3">
      <Button
        type="button"
        variant="booking"
        size="cta"
        disabled={disabled || sandboxMutation.isPending}
        isLoading={sandboxMutation.isPending}
        loadingText="Đang xác nhận Sandbox..."
        onClick={() => sandboxMutation.mutate()}
        leftIcon={<ShieldCheck className="h-4 w-4" strokeWidth={1.75} />}
        className="w-full"
      >
        Xác nhận thanh toán Sandbox (Demo)
      </Button>
      <p className="text-center text-micro text-secondary">
        Mô phỏng webhook SePay VietQR cho môi trường kiểm thử và bảo vệ đồ án.
      </p>
    </div>
  )
}
