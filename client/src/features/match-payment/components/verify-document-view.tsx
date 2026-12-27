'use client'

import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'next/navigation'
import { useMutation } from '@tanstack/react-query'
import {
  CheckCircle2,
  ClipboardPaste,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import {
  Badge,
  Button,
  Input,
  PageHeaderCard,
  SectionCard,
  Select,
  Textarea,
} from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatVnd } from '@/lib/format'
import { useToast } from '@/providers/toast-provider'
import { verifySignedDocument } from '../services/payment.service'
import type { SignedDocumentType, VerifyDocumentResponse } from '@/types/match'

interface ParsedPdfQrPayload {
  type?: string
  bookingCode?: string
  orderCode?: string
  amount?: string | number
  paymentStatus?: string
  issuedAt?: string
  sig?: string
}

export function VerifyDocumentView() {
  const searchParams = useSearchParams()
  return <VerifyDocumentViewInner key={searchParams.toString()} />
}

function VerifyDocumentViewInner() {
  const searchParams = useSearchParams()
  const { showToast } = useToast()

  const initialDocType: SignedDocumentType =
    searchParams.get('docType') === 'ORDER_INVOICE'
      ? 'ORDER_INVOICE'
      : 'BOOKING_TICKET'

  const [docType, setDocType] = useState<SignedDocumentType>(initialDocType)
  const [code, setCode] = useState(() => searchParams.get('code') || '')
  const [amount, setAmount] = useState(() => searchParams.get('amount') || '')
  const [paymentStatus, setPaymentStatus] = useState(
    () => searchParams.get('paymentStatus') || 'PAID',
  )
  const [issuedAt, setIssuedAt] = useState(
    () => searchParams.get('issuedAt') || '',
  )
  const [signature, setSignature] = useState(
    () => searchParams.get('signature') || '',
  )
  const [qrRawInput, setQrRawInput] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [result, setResult] = useState<VerifyDocumentResponse | null>(null)

  const verifyMutation = useMutation({
    mutationFn: verifySignedDocument,
    onSuccess: (data) => {
      setResult(data)
      setFormError(null)
    },
    onError: (err) => {
      setResult(null)
      setFormError(
        getApiErrorMessage(err, 'Dữ liệu xác thực chưa đúng định dạng'),
      )
    },
  })

  const handleParseQrJson = () => {
    const trimmed = qrRawInput.trim()
    if (!trimmed) return
    try {
      const parsed = JSON.parse(trimmed) as ParsedPdfQrPayload
      if (parsed.type === 'ORDER_INVOICE' || parsed.orderCode) {
        setDocType('ORDER_INVOICE')
        setCode(String(parsed.orderCode ?? ''))
      } else {
        setDocType('BOOKING_TICKET')
        setCode(String(parsed.bookingCode ?? ''))
      }
      if (parsed.amount !== undefined) setAmount(String(parsed.amount))
      if (parsed.paymentStatus) setPaymentStatus(String(parsed.paymentStatus))
      if (parsed.issuedAt) setIssuedAt(String(parsed.issuedAt))
      if (parsed.sig) setSignature(String(parsed.sig))
      setResult(null)
      setFormError(null)
      showToast('Đã trích xuất thông tin từ dữ liệu QR PDF', 'success')
    } catch {
      showToast(
        'Chuỗi QR không đúng định dạng JSON của chứng từ DatSanVN',
        'error',
      )
    }
  }

  const handleReset = () => {
    setCode('')
    setAmount('')
    setPaymentStatus('PAID')
    setIssuedAt('')
    setSignature('')
    setQrRawInput('')
    setFormError(null)
    setResult(null)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setFormError(null)
    const trimmedAmount = amount.trim()
    if (!/^\d+$/.test(trimmedAmount)) {
      setFormError('Tổng tiền phải là chuỗi số nguyên không âm (chỉ gồm chữ số 0-9).')
      return
    }
    const cleanedSig = signature.trim().toLowerCase()
    if (!/^[0-9a-f]{64}$/.test(cleanedSig)) {
      setFormError('Chữ ký HMAC-SHA256 phải gồm đúng 64 ký tự thập lục phân.')
      return
    }
    verifyMutation.mutate({
      docType,
      code: code.trim(),
      amount: trimmedAmount,
      paymentStatus: paymentStatus.trim().toUpperCase(),
      issuedAt: issuedAt.trim(),
      signature: cleanedSig,
    })
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6">
      <PageHeaderCard
        headingSize="h1"
        icon={<ShieldCheck className="h-5 w-5" strokeWidth={1.75} />}
        title="Xác thực chứng từ điện tử"
        description="Kiểm tra chữ ký số HMAC-SHA256 trên Vé đặt sân hoặc Hóa đơn PDF do DatSanVN phát hành."
        badge={<Badge variant="success">HMAC-SHA256</Badge>}
        actions={
          <Button
            type="button"
            variant="secondary"
            onClick={handleReset}
            leftIcon={<RotateCcw className="h-4 w-4" strokeWidth={1.75} />}
          >
            Làm mới
          </Button>
        }
      />

      <SectionCard
        title="Nhập nhanh từ mã QR trên file PDF (tùy chọn)"
        description="Dán chuỗi JSON đọc được từ mã QR in trên vé hoặc hóa đơn PDF để tự động điền toàn bộ trường bên dưới."
      >
        <div className="flex flex-col gap-3">
          <Textarea
            rows={3}
            value={qrRawInput}
            onChange={(e) => setQrRawInput(e.target.value)}
            placeholder='{"type":"BOOKING_TICKET","bookingCode":"BK-...","amount":"250000","paymentStatus":"PAID","issuedAt":"...","sig":"..."}'
            className="font-mono text-micro"
          />
          <div>
            <Button
              type="button"
              variant="secondary"
              disabled={!qrRawInput.trim()}
              onClick={handleParseQrJson}
              leftIcon={
                <ClipboardPaste className="h-4 w-4" strokeWidth={1.75} />
              }
            >
              Trích xuất dữ liệu từ QR
            </Button>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Thông tin đối chiếu chữ ký số"
        description="Thay đổi bất kỳ giá trị nào (ví dụ số tiền hoặc trạng thái) sẽ khiến chữ ký không khớp."
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Loại chứng từ"
              value={docType}
              onChange={(e) => {
                setDocType(e.target.value as SignedDocumentType)
                setResult(null)
              }}
              options={[
                { value: 'BOOKING_TICKET', label: 'Vé đặt sân (BOOKING_TICKET)' },
                { value: 'ORDER_INVOICE', label: 'Hóa đơn đơn hàng (ORDER_INVOICE)' },
              ]}
            />
            <Input
              label="Mã chứng từ (bookingCode / orderCode)"
              value={code}
              onChange={(e) => {
                setCode(e.target.value)
                setResult(null)
              }}
              placeholder="VD: BK-20261225-AABBCCDD"
              className="font-mono tabular-nums"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Tổng tiền (VND)"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value)
                setResult(null)
              }}
              inputMode="numeric"
              placeholder="250000"
              className="font-mono tabular-nums"
              microText={
                /^\d+$/.test(amount.trim())
                  ? `Hiển thị: ${formatVnd(amount.trim())}`
                  : 'Nhập số nguyên không dấu chấm.'
              }
              required
            />
            <Select
              label="Trạng thái thanh toán"
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value)
                setResult(null)
              }}
              options={[
                { value: 'PAID', label: 'PAID (Đã thanh toán)' },
                { value: 'PENDING', label: 'PENDING (Chờ thanh toán)' },
                { value: 'REFUNDED', label: 'REFUNDED (Đã hoàn tiền)' },
                { value: 'FAILED', label: 'FAILED (Thất bại)' },
              ]}
            />
            <Input
              label="Thời điểm phát hành (ISO 8601)"
              value={issuedAt}
              onChange={(e) => {
                setIssuedAt(e.target.value)
                setResult(null)
              }}
              placeholder="2026-12-25T00:00:00.000Z"
              className="font-mono text-micro tabular-nums"
              microText="Lấy chính xác chuỗi ISO trong ngoặc trên file PDF."
              required
            />
          </div>

          <Input
            label="Chữ ký xác thực (HMAC-SHA256)"
            value={signature}
            onChange={(e) => {
              setSignature(e.target.value)
              setResult(null)
            }}
            placeholder="64 ký tự hex in ở cuối file PDF"
            className="font-mono text-micro"
            microText="Chữ ký được máy chủ ký bằng khóa bí mật QR_HMAC_SECRET."
            required
          />

          {formError ? (
            <p className="text-micro font-bold text-error">{formError}</p>
          ) : null}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-micro text-secondary">
              Hệ thống so sánh chữ ký theo thời gian hằng (timingSafeEqual) trên máy chủ.
            </p>
            <Button
              type="submit"
              variant="booking"
              size="cta"
              isLoading={verifyMutation.isPending}
              loadingText="Đang xác thực..."
              leftIcon={<ShieldCheck className="h-4 w-4" strokeWidth={1.75} />}
            >
              Kiểm tra chữ ký số
            </Button>
          </div>
        </form>
      </SectionCard>

      {result ? (
        <section
          role="status"
          className={
            result.valid
              ? 'flex min-h-16 flex-wrap items-center justify-between gap-4 rounded-lg bg-booking px-6 py-4 text-on-brand'
              : 'flex min-h-16 flex-wrap items-center justify-between gap-4 rounded-lg bg-error px-6 py-4 text-on-brand'
          }
        >
          <div className="flex items-center gap-3">
            {result.valid ? (
              <CheckCircle2 className="h-6 w-6 shrink-0" strokeWidth={2} />
            ) : (
              <XCircle className="h-6 w-6 shrink-0" strokeWidth={2} />
            )}
            <div>
              <p className="text-body-bold font-bold">
                {result.valid
                  ? `Chứng từ hợp lệ: ${result.code}`
                  : `Chứng từ không hợp lệ hoặc đã bị chỉnh sửa: ${result.code}`}
              </p>
              <p className="font-mono text-micro tabular-nums">
                Loại: {result.docType} | Thuật toán: {result.algorithm}
              </p>
            </div>
          </div>
        </section>
      ) : null}
    </main>
  )
}
