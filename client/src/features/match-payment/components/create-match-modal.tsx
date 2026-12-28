'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Input, Modal, Select } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { getVietnamTodayIso } from '@/lib/format'
import { VIETNAM_PROVINCES } from '@/lib/geo'
import { SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { useToast } from '@/providers/toast-provider'
import { createTeamMatchSchema, SKILL_LEVEL_OPTIONS } from '../schemas/match.schema'
import { createTeamMatch } from '../services/match.service'
import type { SportType } from '@/types/booking'
import type { SkillLevel } from '@/types/match'

function getDefaultDate(): string {
  return getVietnamTodayIso(new Date(Date.now() + 24 * 60 * 60 * 1000))
}

function toVietnamIso(datetimeLocal: string): string {
  const trimmed = datetimeLocal.trim()
  if (/[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)) return new Date(trimmed).toISOString()
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)
    ? `${trimmed}:00`
    : trimmed
  return new Date(`${normalized}+07:00`).toISOString()
}

function getDefaultDeadline(matchDate: string): string {
  return `${matchDate}T16:00`
}

export function CreateMatchModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  const defaultDate = getDefaultDate()
  const [hostTeamName, setHostTeamName] = useState('')
  const [sportType, setSportType] = useState<SportType>('FOOTBALL')
  const [skillLevel, setSkillLevel] = useState<SkillLevel>('ALL_LEVELS')
  const [province, setProvince] = useState('TP. Hồ Chí Minh')
  const [district, setDistrict] = useState('')
  const [matchDate, setMatchDate] = useState(defaultDate)
  const [preferredStartTime, setPreferredStartTime] = useState('18:00')
  const [preferredEndTime, setPreferredEndTime] = useState('19:00')
  const [hostSlots, setHostSlots] = useState('2')
  const [targetSlots, setTargetSlots] = useState('4')
  const [matchDeadline, setMatchDeadline] = useState(() => getDefaultDeadline(defaultDate))
  const [isPublic, setIsPublic] = useState(true)
  const [formError, setFormError] = useState<string | null>(null)

  const createMutation = useMutation({
    mutationFn: createTeamMatch,
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['team-matches'] })
      showToast('Đã tạo phòng ghép kèo thành công', 'success')
      onClose()
      router.push(`/keo/${created.inviteCode}`)
    },
    onError: (err) => {
      setFormError(getApiErrorMessage(err, 'Không thể tạo phòng ghép kèo'))
    },
  })

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    setFormError(null)

    const parsed = createTeamMatchSchema.safeParse({
      hostTeamName,
      sportType,
      skillLevel,
      province,
      district,
      matchDate,
      preferredStartTime,
      preferredEndTime,
      hostSlots: Number(hostSlots),
      targetSlots: Number(targetSlots),
      isPublic,
      matchDeadline,
    })

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ')
      return
    }

    createMutation.mutate({
      ...parsed.data,
      matchDeadline: toVietnamIso(parsed.data.matchDeadline),
    })
  }

  return (
    <Modal open={open} onClose={onClose} title="Tạo phòng ghép kèo mới" maxWidthClassName="max-w-2xl">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          label="Tên đội / Kèo"
          value={hostTeamName}
          onChange={(e) => setHostTeamName(e.target.value)}
          placeholder="Ví dụ: Kèo cầu lông Quận 7 tối thứ 6"
          required
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Bộ môn"
            value={sportType}
            onChange={(e) => setSportType(e.target.value as SportType)}
            options={SPORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
          <Select
            label="Trình độ"
            value={skillLevel}
            onChange={(e) => setSkillLevel(e.target.value as SkillLevel)}
            options={SKILL_LEVEL_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Tỉnh / Thành phố"
            value={province}
            onChange={(e) => setProvince(e.target.value)}
            options={VIETNAM_PROVINCES.map((p) => ({ value: p.name, label: p.name }))}
          />
          <Input
            label="Quận / Huyện"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            placeholder="Ví dụ: Quận 7"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            label="Ngày thi đấu"
            type="date"
            min={getVietnamTodayIso()}
            value={matchDate}
            onChange={(e) => {
              const nextDate = e.target.value
              setMatchDate(nextDate)
              if (nextDate) {
                const timePart = matchDeadline.includes('T')
                  ? matchDeadline.split('T')[1].slice(0, 5)
                  : '16:00'
                setMatchDeadline(`${nextDate}T${timePart}`)
              }
            }}
            required
          />
          <Input
            label="Giờ bắt đầu"
            type="time"
            value={preferredStartTime}
            onChange={(e) => setPreferredStartTime(e.target.value)}
            required
          />
          <Input
            label="Giờ kết thúc"
            type="time"
            value={preferredEndTime}
            onChange={(e) => setPreferredEndTime(e.target.value)}
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            label="Suất của bạn"
            type="number"
            min={1}
            max={29}
            value={hostSlots}
            onChange={(e) => setHostSlots(e.target.value)}
            required
          />
          <Input
            label="Tổng suất phòng"
            type="number"
            min={2}
            max={30}
            value={targetSlots}
            onChange={(e) => setTargetSlots(e.target.value)}
            required
          />
          <Input
            label="Hạn chót ghép"
            type="datetime-local"
            value={matchDeadline}
            onChange={(e) => setMatchDeadline(e.target.value)}
            required
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-micro text-primary">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="h-4 w-4"
          />
          <span>Hiển thị công khai trên bảng ghép kèo</span>
        </label>

        {formError ? <p className="text-micro font-bold text-error">{formError}</p> : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" variant="booking" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Đang tạo...' : 'Tạo phòng kèo'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
