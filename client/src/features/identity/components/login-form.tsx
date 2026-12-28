'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button, Input, Modal } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { useToast } from '@/providers/toast-provider'
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  verifyOtpSchema,
} from '../schemas/auth.schema'
import {
  useForgotPassword,
  useLogin,
  useResetPassword,
  useVerifyForgotOtp,
} from '../hooks/use-auth'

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

export function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const safeNext = getSafeNextPath(searchParams.get('next'))
  const { showToast } = useToast()
  const loginMutation = useLogin()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [serverError, setServerError] = useState<string | null>(null)

  const [forgotOpen, setForgotOpen] = useState(false)
  const [forgotStep, setForgotStep] = useState<'EMAIL' | 'OTP' | 'RESET'>('EMAIL')
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotOtp, setForgotOtp] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [forgotError, setForgotError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  const forgotMutation = useForgotPassword()
  const verifyOtpMutation = useVerifyForgotOtp()
  const resetMutation = useResetPassword()

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  const handleLoginSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setFieldErrors({})
    setServerError(null)

    const parsed = loginSchema.safeParse({ email, password })
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '')
        if (key && !nextErrors[key]) nextErrors[key] = issue.message
      }
      setFieldErrors(nextErrors)
      return
    }

    try {
      const user = await loginMutation.mutateAsync(parsed.data)
      showToast('Đăng nhập thành công', 'success')
      if (safeNext) {
        router.push(safeNext)
        return
      }
      if (user.role === 'ADMIN') {
        router.push('/admin/dashboard')
      } else if (user.role === 'PARTNER') {
        router.push('/partner/dashboard')
      } else {
        router.push('/tai-khoan')
      }
    } catch (err) {
      setServerError(
        getApiErrorMessage(err, 'Đăng nhập thất bại, vui lòng kiểm tra lại thông tin'),
      )
    }
  }

  const handleSendForgotEmail = async () => {
    setForgotError(null)
    const parsed = forgotPasswordSchema.safeParse({ email: forgotEmail })
    if (!parsed.success) {
      setForgotError(parsed.error.issues[0]?.message ?? 'Email không hợp lệ')
      return
    }
    try {
      await forgotMutation.mutateAsync(parsed.data)
      setForgotStep('OTP')
      setCooldown(60)
      showToast('Mã OTP khôi phục đã được gửi tới email', 'success')
    } catch (err) {
      setForgotError(getApiErrorMessage(err, 'Không thể gửi mã OTP'))
    }
  }

  const handleVerifyForgotOtp = async () => {
    setForgotError(null)
    const parsed = verifyOtpSchema.safeParse({ otp: forgotOtp })
    if (!parsed.success) {
      setForgotError(parsed.error.issues[0]?.message ?? 'Mã OTP không hợp lệ')
      return
    }
    try {
      const res = await verifyOtpMutation.mutateAsync({
        email: forgotEmail.trim().toLowerCase(),
        otp: parsed.data.otp,
      })
      setResetToken(res.resetToken)
      setForgotStep('RESET')
    } catch (err) {
      setForgotError(getApiErrorMessage(err, 'Mã OTP không chính xác'))
    }
  }

  const handleResetPassword = async () => {
    setForgotError(null)
    const parsed = resetPasswordSchema.safeParse({
      newPassword,
      confirmPassword: confirmNewPassword,
    })
    if (!parsed.success) {
      setForgotError(parsed.error.issues[0]?.message ?? 'Mật khẩu mới không hợp lệ')
      return
    }
    try {
      await resetMutation.mutateAsync({
        resetToken,
        newPassword: parsed.data.newPassword,
      })
      showToast('Đặt lại mật khẩu thành công, vui lòng đăng nhập lại', 'success')
      setForgotOpen(false)
      setForgotStep('EMAIL')
      setForgotOtp('')
      setNewPassword('')
      setConfirmNewPassword('')
    } catch (err) {
      setForgotError(getApiErrorMessage(err, 'Không thể đặt lại mật khẩu'))
    }
  }

  return (
    <div className="mx-auto w-full max-w-[28rem] rounded-lg bg-surface p-6 md:p-8">
      <h1 className="text-h2 font-bold text-primary">Đăng nhập DatSanVN</h1>
      <p className="mt-1 text-micro text-secondary">
        Sử dụng tài khoản để đặt sân, ghép kèo và quản lý đơn hàng dụng cụ.
      </p>

      {serverError ? (
        <div
          role="alert"
          className="mt-4 rounded-md bg-error-soft p-3 text-micro font-bold text-error"
        >
          {serverError}
        </div>
      ) : null}

      <form onSubmit={handleLoginSubmit} className="mt-5 flex flex-col gap-4" noValidate>
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ban@example.com"
          error={fieldErrors.email}
        />

        <Input
          label="Mật khẩu"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Nhập mật khẩu"
          error={fieldErrors.password}
        />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setForgotEmail(email)
              setForgotError(null)
              setForgotStep('EMAIL')
              setForgotOpen(true)
            }}
            className="cursor-pointer text-label font-bold text-booking hover:underline"
          >
            Quên mật khẩu?
          </button>
        </div>

        <Button
          type="submit"
          variant="booking"
          size="cta"
          isLoading={loginMutation.isPending}
          loadingText="Đang đăng nhập..."
        >
          Đăng nhập
        </Button>
      </form>

      <p className="mt-6 text-center text-micro text-secondary">
        Chưa có tài khoản?{' '}
        <Link
          href={safeNext ? `/register?next=${encodeURIComponent(safeNext)}` : '/register'}
          className="font-bold text-booking hover:underline"
        >
          Đăng ký ngay
        </Link>
      </p>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Khôi phục mật khẩu"
        description="Xác thực mã OTP 6 chữ số được gửi về email đăng ký."
      >
        {forgotError ? (
          <div className="mb-4 rounded-md bg-error-soft p-3 text-micro font-bold text-error">
            {forgotError}
          </div>
        ) : null}

        {forgotStep === 'EMAIL' ? (
          <div className="flex flex-col gap-4">
            <Input
              label="Email tài khoản"
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="ban@example.com"
              microText="Hệ thống sẽ gửi mã OTP gồm 6 chữ số."
            />
            <Button
              variant="booking"
              isLoading={forgotMutation.isPending}
              loadingText="Đang gửi OTP..."
              onClick={handleSendForgotEmail}
            >
              Gửi mã OTP
            </Button>
          </div>
        ) : null}

        {forgotStep === 'OTP' ? (
          <div className="flex flex-col gap-4">
            <Input
              label="Mã OTP 6 chữ số"
              value={forgotOtp}
              onChange={(e) => setForgotOtp(e.target.value)}
              maxLength={6}
              inputMode="numeric"
              className="font-mono tabular-nums"
              microText={`Đã gửi tới ${forgotEmail}.`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  disabled={cooldown > 0 || forgotMutation.isPending}
                  onClick={handleSendForgotEmail}
                >
                  {cooldown > 0 ? `Gửi lại (${cooldown}s)` : 'Gửi lại OTP'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={verifyOtpMutation.isPending}
                  onClick={() => {
                    setForgotStep('EMAIL')
                    setForgotOtp('')
                    setForgotError(null)
                  }}
                >
                  Đổi email
                </Button>
              </div>
              <Button
                variant="booking"
                isLoading={verifyOtpMutation.isPending}
                loadingText="Đang xác thực..."
                onClick={handleVerifyForgotOtp}
              >
                Xác thực OTP
              </Button>
            </div>
          </div>
        ) : null}

        {forgotStep === 'RESET' ? (
          <div className="flex flex-col gap-4">
            <Input
              label="Mật khẩu mới"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              microText="Tối thiểu 8 ký tự."
            />
            <Input
              label="Xác nhận mật khẩu mới"
              type="password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
            />
            <Button
              variant="booking"
              isLoading={resetMutation.isPending}
              loadingText="Đang cập nhật..."
              onClick={handleResetPassword}
            >
              Đặt lại mật khẩu
            </Button>
          </div>
        ) : null}
      </Modal>
    </div>
  )
}
