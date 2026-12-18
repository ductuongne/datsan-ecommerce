'use client'

import Link from 'next/link'
import { CalendarDays, MapPin, Users } from 'lucide-react'
import { Badge, getButtonClassName } from '@/components/ui'
import { formatDateVi, formatDateTimeVi, formatTimeRange } from '@/lib/format'
import { SPORT_LABELS } from '@/features/booking-o2o/schemas/booking.schema'
import { MATCH_STATUS_LABELS, SKILL_LEVEL_LABELS } from '../schemas/match.schema'
import type { TeamMatchItem } from '@/types/match'

export function MatchCard({ match }: { match: TeamMatchItem }) {
  const remainingSlots = Math.max(0, match.targetSlots - match.currentSlots)
  const progressPct = Math.min(100, Math.round((match.currentSlots / match.targetSlots) * 100))

  return (
    <article className="flex flex-col justify-between gap-4 rounded-lg bg-surface p-5">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="success">{SPORT_LABELS[match.sportType]}</Badge>
          <Badge variant={match.status === 'MATCHED' ? 'success' : 'neutral'}>
            {MATCH_STATUS_LABELS[match.status]}
          </Badge>
        </div>

        <div>
          <h3 className="text-body-bold font-bold text-primary">{match.hostTeamName}</h3>
          <p className="mt-0.5 text-micro text-secondary">
            Trình độ: {SKILL_LEVEL_LABELS[match.skillLevel]}
          </p>
        </div>

        <div className="flex flex-col gap-1.5 text-micro text-secondary">
          <p className="flex items-center gap-1.5">
            <MapPin className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span className="truncate">
              {match.district}, {match.province}
            </span>
          </p>
          <p className="flex items-center gap-1.5 font-mono tabular-nums">
            <CalendarDays className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span>
              {formatDateVi(match.matchDate)} |{' '}
              {formatTimeRange(match.preferredStartTime, match.preferredEndTime)}
            </span>
          </p>
        </div>

        <div className="flex flex-col gap-1.5 rounded-md bg-surface-subtle p-3">
          <div className="flex items-center justify-between text-micro">
            <span className="inline-flex items-center gap-1 font-bold text-primary">
              <Users className="h-4 w-4 text-booking" strokeWidth={1.75} />
              <span>Số suất đã ghép</span>
            </span>
            <span className="font-mono font-bold tabular-nums text-booking">
              {match.currentSlots}/{match.targetSlots}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
            <div className="h-full bg-booking" style={{ width: `${progressPct}%` }} />
          </div>
          <p className="text-micro text-secondary">
            {remainingSlots > 0
              ? `Còn thiếu ${remainingSlots} suất | Hạn ghép: ${formatDateTimeVi(match.matchDeadline)}`
              : 'Đã đủ thành viên'}
          </p>
        </div>
      </div>

      <Link
        href={`/keo/${match.inviteCode}`}
        className={getButtonClassName({ variant: 'booking', className: 'w-full' })}
      >
        Vào phòng kèo
      </Link>
    </article>
  )
}
