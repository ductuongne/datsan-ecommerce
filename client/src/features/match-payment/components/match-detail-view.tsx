'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Copy,
  MapPin,
  Ticket,
  Users,
} from 'lucide-react'
import { Badge, Button, ConfirmDialog, EmptyState, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateVi, formatDateTimeVi, formatTimeRange, formatVnd } from '@/lib/format'
import { QrTicket } from '@/features/booking-o2o/components/qr-ticket'
import { downloadBookingTicketPdf } from '@/features/booking-o2o/services/booking.service'
import { useSlotHoldCountdown } from '@/features/booking-o2o/hooks/use-slot-hold-countdown'
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  SPORT_LABELS,
} from '@/features/booking-o2o/schemas/booking.schema'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useToast } from '@/providers/toast-provider'
import { useTeamMatch } from '../hooks/use-team-match'
import { MATCH_STATUS_LABELS, SKILL_LEVEL_LABELS } from '../schemas/match.schema'
import {
  applyShareVoucher,
  cancelTeamMatch,
  detachMatchBooking,
  getMatchByInviteCode,
  joinTeamMatch,
  leaveTeamMatch,
} from '../services/match.service'
import { AttachMatchBookingModal } from './attach-match-booking-modal'
import { SignedDocumentCard } from './signed-document-card'
import { VietQrPaymentModal } from './viet-qr-payment-modal'

export function MatchDetailView({ inviteCode }: { inviteCode: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { data: me } = useMe()

  const matchQuery = useTeamMatch(inviteCode)
  const match = matchQuery.data

  const [joinSlots, setJoinSlots] = useState(1)
  const [attachOpen, setAttachOpen] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [detachOpen, setDetachOpen] = useState(false)
  const [shareVoucherCode, setShareVoucherCode] = useState('')
  const [payingShareId, setPayingShareId] = useState<number | null>(null)
  const [coveringRemaining, setCoveringRemaining] = useState(false)

  const booking = match?.booking ?? null
  const countdown = useSlotHoldCountdown(
    booking?.status === 'PENDING_HOLD' ? booking.holdExpiresAt : null,
    () => {
      void queryClient.invalidateQueries({ queryKey: ['team-match', inviteCode] })
    },
    booking?.id ? { bookingId: booking.id } : undefined,
  )

  const invalidateMatch = () => {
    void queryClient.invalidateQueries({ queryKey: ['team-match', inviteCode] })
    void queryClient.invalidateQueries({ queryKey: ['team-matches'] })
  }

  const joinMutation = useMutation({
    mutationFn: (slotsToJoin: number) => joinTeamMatch(inviteCode, { slots: slotsToJoin }),
    onSuccess: () => {
      invalidateMatch()
      showToast('Đã tham gia phòng ghép kèo', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể tham gia phòng')
      showToast(msg, 'error')
    },
  })

  const leaveMutation = useMutation({
    mutationFn: () => leaveTeamMatch(match!.id),
    onSuccess: () => {
      setLeaveOpen(false)
      invalidateMatch()
      showToast('Đã rời phòng ghép kèo', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể rời phòng')
      showToast(msg, 'error')
    },
  })

  const cancelMutation = useMutation({
    mutationFn: () => cancelTeamMatch(match!.id),
    onSuccess: () => {
      setCancelOpen(false)
      invalidateMatch()
      showToast('Đã hủy phòng ghép kèo', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể hủy phòng')
      showToast(msg, 'error')
    },
  })

  const detachMutation = useMutation({
    mutationFn: () => detachMatchBooking(match!.id),
    onSuccess: () => {
      setDetachOpen(false)
      invalidateMatch()
      void queryClient.invalidateQueries({ queryKey: ['wallet'] })
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      showToast('Đã gỡ sân khỏi phòng ghép kèo', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể gỡ sân')
      showToast(msg, 'error')
    },
  })

  const voucherMutation = useMutation({
    mutationFn: () =>
      applyShareVoucher(match!.id, {
        voucherCode: shareVoucherCode.trim().toUpperCase(),
      }),
    onSuccess: () => {
      setShareVoucherCode('')
      invalidateMatch()
      showToast('Đã áp dụng voucher cho suất của bạn', 'success')
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Mã voucher không hợp lệ')
      showToast(msg, 'error')
    },
  })

  const handleCopyInvite = async () => {
    try {
      const url = typeof window !== 'undefined' ? window.location.href : inviteCode
      await navigator.clipboard.writeText(url)
      showToast('Đã sao chép link mời phòng kèo', 'success')
    } catch {
      showToast('Không thể sao chép tự động', 'neutral')
    }
  }

  if (matchQuery.isLoading) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <Skeleton className="h-48 w-full" rounded="lg" />
        <Skeleton className="h-72 w-full" rounded="lg" />
      </main>
    )
  }

  if (matchQuery.isError || !match) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
        <EmptyState
          title="Không tìm thấy phòng ghép kèo"
          description={
            getApiErrorMessage(matchQuery.error, 'Mã mời không tồn tại hoặc phòng đã bị đóng.')
          }
          action={
            <Link href="/keo">
              <Button variant="booking">Về bảng ghép kèo</Button>
            </Link>
          }
        />
      </main>
    )
  }

  const isHost = Boolean(me && me.id === match.hostUserId)
  const isMember = Boolean(
    me && (isHost || match.members?.some((m) => m.userId === me.id)),
  )
  const remainingSlots = Math.max(0, match.targetSlots - match.currentSlots)
  const effectiveJoinSlots = Math.min(joinSlots, Math.max(1, remainingSlots))
  const isHoldActive = booking?.status === 'PENDING_HOLD' && !countdown.isExpired
  const shares = booking?.splitShares ?? []
  const payingShare =
    payingShareId !== null
      ? (shares.find((s) => s.id === payingShareId) ?? null)
      : null
  const myPendingShare = me
    ? shares.find((s) => s.userId === me.id && s.status === 'PENDING')
    : undefined
  const getNetShareAmount = (share: { shareAmount: string; discountAmount?: string | null }) => {
    const gross = BigInt(share.shareAmount || '0')
    const discount = BigInt(share.discountAmount || '0')
    return gross > discount ? gross - discount : BigInt(0)
  }
  const pendingSharesTotal = shares
    .filter((s) => s.status === 'PENDING')
    .reduce((sum, s) => sum + getNetShareAmount(s), BigInt(0))

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <div>
        <Link
          href="/keo"
          className="inline-flex items-center gap-1.5 text-label font-bold text-secondary hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          <span>Quay lại bảng ghép kèo</span>
        </Link>
      </div>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">{SPORT_LABELS[match.sportType]}</Badge>
              <Badge variant={match.status === 'MATCHED' ? 'success' : 'neutral'}>
                {MATCH_STATUS_LABELS[match.status]}
              </Badge>
              <span className="font-mono text-label font-bold text-secondary">
                Mã: {match.inviteCode}
              </span>
            </div>
            <h1 className="mt-2 text-h2 font-bold text-primary md:text-h1">{match.hostTeamName}</h1>
            <p className="mt-1 text-micro text-secondary">
              Trình độ: {SKILL_LEVEL_LABELS[match.skillLevel]} | Hạn ghép:{' '}
              {formatDateTimeVi(match.matchDeadline)}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={handleCopyInvite}
              leftIcon={<Copy className="h-4 w-4" strokeWidth={1.75} />}
            >
              Sao chép link mời
            </Button>
            {isHost &&
            !booking &&
            match.status !== 'CANCELLED' &&
            match.status !== 'EXPIRED' ? (
              <Button
                variant="danger"
                disabled={cancelMutation.isPending}
                onClick={() => setCancelOpen(true)}
              >
                Hủy phòng
              </Button>
            ) : null}
            {isMember && !isHost && !booking ? (
              <Button
                variant="secondary"
                disabled={leaveMutation.isPending}
                onClick={() => setLeaveOpen(true)}
              >
                Rời phòng
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-lg bg-surface-subtle p-4 md:grid-cols-3">
          <div className="flex items-center gap-2 text-micro text-primary">
            <MapPin className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span>
              {match.district}, {match.province}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-micro font-bold tabular-nums text-primary">
            <CalendarDays className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span>
              {formatDateVi(match.matchDate)} |{' '}
              {formatTimeRange(match.preferredStartTime, match.preferredEndTime)}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-micro font-bold tabular-nums text-booking">
            <Users className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>
              {match.currentSlots}/{match.targetSlots} suất đã tham gia
            </span>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6 lg:col-span-5">
          <h2 className="text-h2 font-bold text-primary">Thành viên trong phòng</h2>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between rounded-md bg-booking-soft p-3">
              <div>
                <p className="text-label font-bold text-primary">
                  {match.host?.fullName ?? `Chủ phòng #${match.hostUserId}`}
                </p>
                <p className="text-micro text-booking">Chủ phòng</p>
              </div>
              <span className="font-mono text-label font-bold tabular-nums text-booking">
                {match.hostSlots} suất
              </span>
            </div>

            {(match.members ?? [])
              .filter((m) => m.userId !== match.hostUserId)
              .map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between rounded-md bg-surface-subtle p-3"
                >
                  <p className="text-label font-bold text-primary">
                    {member.user?.fullName ?? `Thành viên #${member.userId}`}
                  </p>
                  <span className="font-mono text-label font-bold tabular-nums text-primary">
                    {member.slots} suất
                  </span>
                </div>
              ))}
          </div>

          {!isMember && match.status === 'WAITING_OPPONENT' && remainingSlots > 0 ? (
            <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
              <p className="text-label font-bold text-primary">
                Tham gia ghép kèo (còn {remainingSlots} suất)
              </p>
              <div className="flex gap-2">
                <select
                  aria-label="Số suất muốn tham gia"
                  value={effectiveJoinSlots}
                  onChange={(e) => setJoinSlots(Number(e.target.value))}
                  className="h-11 rounded-md border border-outline bg-surface px-3 font-mono text-body text-primary"
                >
                  {Array.from({ length: remainingSlots }, (_, idx) => idx + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} suất
                    </option>
                  ))}
                </select>
                <Button
                  variant="booking"
                  className="flex-1"
                  disabled={joinMutation.isPending}
                  onClick={() => {
                    if (!me) {
                      router.push(`/login?next=${encodeURIComponent(`/keo/${inviteCode}`)}`)
                      return
                    }
                    joinMutation.mutate(effectiveJoinSlots)
                  }}
                >
                  {joinMutation.isPending ? 'Đang tham gia...' : 'Tham gia ngay'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-h2 font-bold text-primary">Sân thi đấu & Chia tiền</h2>
            {isHost && match.status === 'MATCHED' && !booking ? (
              <Button variant="booking" onClick={() => setAttachOpen(true)}>
                Chọn sân & Giữ chỗ cho kèo
              </Button>
            ) : null}
          </div>

          {!booking ? (
            <div className="rounded-lg bg-surface-subtle p-6 text-center text-micro text-secondary">
              {match.status === 'WAITING_OPPONENT'
                ? 'Phòng cần ghép đủ số suất trước khi chủ phòng chọn sân và chia tiền.'
                : match.status === 'MATCHED'
                  ? isHost
                    ? 'Phòng đã đủ người. Hãy bấm "Chọn sân & Giữ chỗ cho kèo" để giữ sân và chia tiền tự động.'
                    : 'Phòng đã đủ người. Đang chờ chủ phòng chọn sân và giữ chỗ.'
                  : 'Phòng ghép kèo đã kết thúc.'}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-subtle p-4">
                <div>
                  <p className="font-mono text-body-bold font-bold text-primary">
                    {booking.bookingCode}
                  </p>
                  <p className="text-micro text-secondary">
                    {booking.court?.venue.name} - {booking.court?.name}
                  </p>
                  <p className="font-mono text-micro tabular-nums text-primary">
                    {formatDateVi(booking.bookingDate)} |{' '}
                    {formatTimeRange(booking.startTime, booking.endTime)}
                  </p>
                </div>

                <div className="flex flex-col items-start gap-1 sm:items-end">
                  <Badge variant={booking.status === 'CONFIRMED' ? 'success' : 'neutral'}>
                    {BOOKING_STATUS_LABELS[booking.status]}
                  </Badge>
                  <span className="font-mono text-h2 font-bold tabular-nums text-booking">
                    {formatVnd(booking.finalAmount)}
                  </span>
                </div>
              </div>

              {booking.status === 'PENDING_HOLD' ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-booking-soft p-3 text-micro">
                  <span className="inline-flex items-center gap-1.5 font-bold text-booking">
                    <Clock className="h-4 w-4" strokeWidth={1.75} />
                    <span>
                      Giữ chỗ 2 nấc (10p đầu cho chủ phòng, gia hạn tối đa 2h sau khi chủ phòng trả)
                    </span>
                  </span>
                  <span className="font-mono text-body-bold font-bold tabular-nums text-booking">
                    {countdown.formatted}
                  </span>
                </div>
              ) : null}

              {shares.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {shares.map((share) => {
                    const isMine = Boolean(me && share.userId === me.id)
                    return (
                      <div
                        key={share.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface-subtle p-3"
                      >
                        <div>
                          <p className="text-label font-bold text-primary">
                            {share.user?.fullName ?? `Thành viên #${share.userId}`}
                            {isMine ? ' (Bạn)' : ''}
                          </p>
                          <p className="text-micro text-secondary">
                            {share.slots} suất
                            {share.voucherCode ? ` | Voucher ${share.voucherCode}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="flex flex-col items-end">
                            <span className="font-mono text-body-bold font-bold tabular-nums text-primary">
                              {formatVnd(getNetShareAmount(share).toString())}
                            </span>
                            {BigInt(share.discountAmount || '0') > BigInt(0) ? (
                              <span className="font-mono text-micro text-secondary line-through tabular-nums">
                                {formatVnd(share.shareAmount)}
                              </span>
                            ) : null}
                          </div>
                          <Badge
                            variant={
                              share.status === 'PAID'
                                ? 'success'
                                : share.status === 'FAILED'
                                  ? 'error'
                                  : 'neutral'
                            }
                          >
                            {PAYMENT_STATUS_LABELS[share.status]}
                          </Badge>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : null}

              {myPendingShare && isHoldActive ? (
                <div className="flex flex-col gap-3 rounded-lg bg-surface-subtle p-4">
                  {!myPendingShare.voucherCode ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        aria-label="Mã voucher cho suất ghép kèo"
                        value={shareVoucherCode}
                        onChange={(e) => setShareVoucherCode(e.target.value.toUpperCase())}
                        placeholder="Nhập mã voucher cho suất của bạn"
                        className="h-11 min-w-0 flex-1 rounded-md border border-outline bg-surface px-3 font-mono text-body uppercase text-primary placeholder:text-secondary"
                      />
                      <Button
                        variant="secondary"
                        disabled={!shareVoucherCode.trim() || voucherMutation.isPending}
                        onClick={() => voucherMutation.mutate()}
                        leftIcon={<Ticket className="h-4 w-4" strokeWidth={1.75} />}
                      >
                        Áp mã
                      </Button>
                    </div>
                  ) : (
                    <p className="text-micro font-bold text-booking">
                      Đã áp dụng voucher {myPendingShare.voucherCode} (-
                      {formatVnd(myPendingShare.discountAmount)})
                    </p>
                  )}

                  <Button
                    variant="booking"
                    size="cta"
                    onClick={() => setPayingShareId(myPendingShare.id)}
                  >
                    Thanh toán suất của tôi ({formatVnd(getNetShareAmount(myPendingShare).toString())})
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {isHost && isHoldActive && pendingSharesTotal > BigInt(0) ? (
                  <Button variant="shop" onClick={() => setCoveringRemaining(true)}>
                    Chủ phòng trả bù phần còn thiếu ({formatVnd(pendingSharesTotal)})
                  </Button>
                ) : null}

                {isHost && isHoldActive ? (
                  <Button
                    variant="secondary"
                    disabled={detachMutation.isPending}
                    onClick={() => setDetachOpen(true)}
                  >
                    Gỡ sân chọn lại
                  </Button>
                ) : null}
              </div>

              {(booking.status === 'CONFIRMED' || booking.status === 'CHECKED_IN') &&
              booking.ticketInfo?.qrToken ? (
                <QrTicket
                  bookingCode={booking.bookingCode}
                  qrToken={booking.ticketInfo.qrToken}
                  venueName={booking.court?.venue.name}
                  courtName={booking.court?.name}
                  bookingDate={booking.bookingDate}
                  startTime={booking.startTime}
                  endTime={booking.endTime}
                />
              ) : null}

              {booking.status !== 'CANCELLED' && booking.ticketInfo?.qrToken ? (
                <SignedDocumentCard
                  docType="BOOKING_TICKET"
                  code={booking.bookingCode}
                  amount={booking.finalAmount}
                  paymentStatus={booking.paymentStatus}
                  accent="booking"
                  title="Vé điện tử PDF có chữ ký số"
                  description="Xuất vé đặt sân định dạng A4 kèm mã QR check-in và chữ ký xác thực HMAC-SHA256."
                  buttonLabel="Tải vé PDF"
                  onDownload={() => downloadBookingTicketPdf(booking.id, booking.bookingCode)}
                />
              ) : null}
            </div>
          )}
        </div>
      </section>

      <AttachMatchBookingModal
        open={attachOpen}
        onClose={() => setAttachOpen(false)}
        match={match}
      />

      {payingShare ? (
        <VietQrPaymentModal
          open={Boolean(payingShare)}
          onClose={() => setPayingShareId(null)}
          title="Thanh toán suất ghép kèo"
          target={{ splitShareId: payingShare.id }}
          amount={getNetShareAmount(payingShare).toString()}
          expiresAt={payingShare.expiresAt}
          onPaid={invalidateMatch}
          onFallbackPoll={async () => {
            try {
              const latest = await getMatchByInviteCode(inviteCode)
              const share = latest.booking?.splitShares?.find((s) => s.id === payingShare.id)
              return share?.status === 'PAID'
            } catch {
              return false
            }
          }}
        />
      ) : null}

      {coveringRemaining && booking ? (
        <VietQrPaymentModal
          open={coveringRemaining}
          onClose={() => setCoveringRemaining(false)}
          title="Chủ phòng trả bù phần còn thiếu"
          target={{ coverRemainingMatchId: match.id }}
          amount={pendingSharesTotal.toString()}
          expiresAt={booking.holdExpiresAt}
          onPaid={invalidateMatch}
          onFallbackPoll={async () => {
            try {
              const latest = await getMatchByInviteCode(inviteCode)
              return (
                latest.booking?.status === 'CONFIRMED' ||
                latest.booking?.paymentStatus === 'PAID'
              )
            } catch {
              return false
            }
          }}
        />
      ) : null}

      <ConfirmDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        onConfirm={() => leaveMutation.mutate()}
        title="Rời phòng ghép kèo"
        message="Bạn có chắc chắn muốn rời khỏi phòng ghép kèo này?"
        confirmText="Rời phòng"
        confirmVariant="danger"
        isSubmitting={leaveMutation.isPending}
      />

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancelMutation.mutate()}
        title="Hủy phòng ghép kèo"
        message="Phòng ghép kèo sẽ bị đóng và không thể khôi phục."
        confirmText="Hủy phòng"
        confirmVariant="danger"
        isSubmitting={cancelMutation.isPending}
      />

      <ConfirmDialog
        open={detachOpen}
        onClose={() => setDetachOpen(false)}
        onConfirm={() => detachMutation.mutate()}
        title="Gỡ sân khỏi phòng kèo"
        message="Lịch giữ sân hiện tại sẽ bị hủy để bạn chọn sân khác."
        confirmText="Gỡ sân"
        confirmVariant="danger"
        isSubmitting={detachMutation.isPending}
      />
    </main>
  )
}
