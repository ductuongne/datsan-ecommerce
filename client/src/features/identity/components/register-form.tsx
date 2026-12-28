'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button, Input } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { setReferralUtmAttribution } from '@/lib/tracking'
import { trackReferralClick } from '@/features/engage-promo/services/referral.service'
import { useToast } from '@/providers/toast-provider'
import { registerSchema, verifyOtpSchema } from '../schemas/auth.schema'
import { useLogin, useRegister, useVerifyRegisterOtp } from '../hooks/use-auth'

const REF_STORAGE_KEY = 'datsan_ref_code'

function getSafeNextPath(nextParam: string | null): string | null {
  if (!nextParam) return null
  if (
    !nextParam.startsWith('/') ||
    nextParam.startsWith('//') ||
    nextParam.startsWith('/\\') ||
    /[\r\n]/.test(nextParam)
  ) {
    return null
  }
  return nextParam
}

export function RegisterForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const safeNext = getSafeNextPath(searchParams.get('next'))
  const { showToast } = useToast()

  const registerMutation = useRegister()
  const verifyMutation = useVerifyRegisterOtp()
  const loginMutation = useLogin()

  const [step, setStep] = useState<'FORM' | 'OTP'>('FORM')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [referralCode, setReferralCode] = useState(() => {
    const refParam = searchParams.get('ref')?.trim().toUpperCase()
    if (refParam) return refParam
    if (typeof window !== 'undefined') {
      try {
        return window.sessionStorage.getItem(REF_STORAGE_KEY) ?? ''
      } catch {
        return ''
      }
    }
    return ''
  })
  const [otp, setOtp] = useState('')
  const [acceptedPolicy, setAcceptedPolicy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)

  useEffect(() => {
    const refParam = searchParams.get('ref')?.trim().toUpperCase()
    if (!refParam) return
    try {
      const trackedKey = `datsan_ref_clicked_${refParam}`
      window.sessionStorage.setItem(REF_STORAGE_KEY, refParam)
      if (!window.sessionStorage.getItem(trackedKey)) {
        window.sessionStorage.setItem(trackedKey, '1')
        setReferralUtmAttribution(refParam)
        void trackReferralClick(refParam).catch(() => undefined)
      }
    } catch {
      // Ignore storage errors
    }
  }, [searchParams])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  const handleRegisterSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFieldErrors({})
    setServerError(null)

    const parsed = registerSchema.safeParse({
      fullName,
      email,
      phoneNumber,
      password,
      confirmPassword,
      referralCode,
    })
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '')
        if (key && !nextErrors[key]) nextErrors[key] = issue.message
      }
      setFieldErrors(nextErrors)
      return
    }

    if (!acceptedPolicy) {
      setFieldErrors((prev) => ({
        ...prev,
        policy: 'Vui lòng đồng ý với Chính sách bảo mật trước khi đăng ký',
      }))
      return
    }

    try {
      await registerMutation.mutateAsync({
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        phoneNumber: parsed.data.phoneNumber,
        password: parsed.data.password,
        referralCode: parsed.data.referralCode || undefined,
        acceptedPolicy: true,
      })
      setStep('OTP')
      setCooldown(60)
      showToast('Mã OTP xác thực đã được gửi tới email của bạn', 'success')
    } catch (err) {
      setServerError(
        getApiErrorMessage(err, 'Không thể đăng ký lúc này'),
      )
    }
  }

  const handleResendOtp = async () => {
    setServerError(null)
    try {
      await registerMutation.mutateAsync({
        fullName: fullName.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim(),
        password,
        referralCode: referralCode.trim() || undefined,
        acceptedPolicy: true,
      })
      setCooldown(60)
      showToast('Đã gửi lại mã OTP xác thực', 'success')
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Không thể gửi lại mã OTP'))
    }
  }

  const handleVerifySubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFieldErrors({})
    setServerError(null)

    const parsed = verifyOtpSchema.safeParse({ otp })
    if (!parsed.success) {
      setFieldErrors({ otp: parsed.error.issues[0]?.message ?? 'Mã OTP không hợp lệ' })
      return
    }

    try {
      await verifyMutation.mutateAsync({
        email: email.trim().toLowerCase(),
        otp: parsed.data.otp,
      })
      try {
        window.sessionStorage.removeItem(REF_STORAGE_KEY)
      } catch {
        // Ignore storage errors
      }
      try {
        await loginMutation.mutateAsync({
          email: email.trim().toLowerCase(),
          password,
        })
        showToast('Đăng ký tài khoản thành công', 'success')
        router.push(safeNext ?? '/tai-khoan')
      } catch {
        showToast('Tài khoản đã được tạo. Vui lòng đăng nhập.', 'success')
        router.push(
          safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : '/login',
        )
      }
      return
    } catch (err) {
      setServerError(
        getApiErrorMessage(err, 'Xác thực OTP thất bại'),
      )
    }
  }

  const isVerifying = verifyMutation.isPending || loginMutation.isPending

  return (
    <div className="mx-auto w-full max-w-[28rem] rounded-lg bg-surface p-6 md:p-8">
      <h1 className="text-h2 font-bold text-primary">
        {step === 'FORM' ? 'Đăng ký tài khoản DatSanVN' : 'Xác thực mã OTP'}
      </h1>
      <p className="mt-1 text-micro text-secondary">
        {step === 'FORM'
          ? 'Tạo tài khoản để đặt sân, ghép kèo và nhận ưu đãi thành viên mới.'
          : `Nhập mã OTP 6 chữ số đã gửi đến ${email}.`}
      </p>

      {serverError ? (
        <div
          role="alert"
          className="mt-4 rounded-md bg-error-soft p-3 text-micro font-bold text-error"
        >
          {serverError}
        </div>
      ) : null}

      {step === 'FORM' ? (
        <form onSubmit={handleRegisterSubmit} className="mt-5 flex flex-col gap-4" noValidate>
          <Input
            label="Họ và tên"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nguyễn Văn An"
            error={fieldErrors.fullName}
          />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ban@example.com"
            error={fieldErrors.email}
          />
          <Input
            label="Số điện thoại"
            type="tel"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="0901234567"
            error={fieldErrors.phoneNumber}
            microText="Dùng để nhận thông báo đặt sân và giao hàng."
          />
          <Input
            label="Mật khẩu"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Tối thiểu 8 ký tự"
            error={fieldErrors.password}
          />
          <Input
            label="Xác nhận mật khẩu"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Nhập lại mật khẩu"
            error={fieldErrors.confirmPassword}
          />
          <Input
            label="Mã giới thiệu (nếu có)"
            value={referralCode}
            onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
            placeholder="Ví dụ: REF12A3B4"
            className="font-mono uppercase"
            error={fieldErrors.referralCode}
            microText="Nhập mã từ bạn bè để nhận ưu đãi sau giao dịch đầu tiên."
          />

          <div className="flex flex-col gap-1">
            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-md bg-surface-subtle p-3 text-micro text-primary">
              <input
                type="checkbox"
                checked={acceptedPolicy}
                onChange={(e) => {
                  setAcceptedPolicy(e.target.checked)
                  if (fieldErrors.policy) {
                    setFieldErrors((prev) => {
                      const next = { ...prev }
                      delete next.policy
                      return next
                    })
                  }
                }}
                className="mt-0.5 h-5 w-5 shrink-0"
              />
              <span>
                Tôi đồng ý với{' '}
                <Link
                  href="/chinh-sach-bao-mat"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-booking underline hover:text-booking-hover"
                >
                  Chính sách bảo mật &amp; Quyền riêng tư
                </Link>{' '}
                (Luật BVDLCN 91/2025/QH15).
              </span>
            </label>
            {fieldErrors.policy ? (
              <p className="text-micro font-bold text-error">{fieldErrors.policy}</p>
            ) : null}
          </div>

          <Button
            type="submit"
            variant="booking"
            size="cta"
            isLoading={registerMutation.isPending}
            loadingText="Đang gửi mã OTP..."
          >
            Tiếp tục
          </Button>
        </form>
      ) : (
        <form onSubmit={handleVerifySubmit} className="mt-5 flex flex-col gap-4" noValidate>
          <Input
            label="Mã OTP 6 chữ số"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            maxLength={6}
            inputMode="numeric"
            placeholder="000000"
            className="font-mono tabular-nums"
            error={fieldErrors.otp}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={cooldown > 0 || registerMutation.isPending}
                onClick={handleResendOtp}
              >
                {cooldown > 0 ? `Gửi lại (${cooldown}s)` : 'Gửi lại OTP'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={isVerifying}
                onClick={() => {
                  setStep('FORM')
                  setOtp('')
                  setServerError(null)
                  setFieldErrors({})
                }}
              >
                Sửa email
              </Button>
            </div>
            <Button
              type="submit"
              variant="booking"
              isLoading={isVerifying}
              loadingText="Đang hoàn tất..."
            >
              Xác thực & Đăng nhập
            </Button>
          </div>
        </form>
      )}

      <p className="mt-6 text-center text-micro text-secondary">
        Đã có tài khoản?{' '}
        <Link
          href={safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : '/login'}
          className="font-bold text-booking hover:underline"
        >
          Đăng nhập
        </Link>
      </p>
    </div>
  )
}
