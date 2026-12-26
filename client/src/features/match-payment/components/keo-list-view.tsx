'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Button, EmptyState, Pagination, Skeleton } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/cn'
import { VIETNAM_PROVINCES } from '@/lib/geo'
import { useMe } from '@/features/identity/hooks/use-auth'
import { SPORT_OPTIONS } from '@/features/booking-o2o/schemas/booking.schema'
import { SKILL_LEVEL_OPTIONS } from '../schemas/match.schema'
import { listMyMatches, listPublicMatches } from '../services/match.service'
import { CreateMatchModal } from './create-match-modal'
import { MatchCard } from './match-card'
import type { SportType } from '@/types/booking'
import type { SkillLevel } from '@/types/match'

export function KeoListView() {
  const router = useRouter()
  const { data: me } = useMe()

  const [tab, setTab] = useState<'public' | 'mine'>('public')
  const activeTab: 'public' | 'mine' = tab === 'mine' && !me ? 'public' : tab
  const [sportType, setSportType] = useState<SportType | ''>('')
  const [skillLevel, setSkillLevel] = useState<SkillLevel | ''>('')
  const [province, setProvince] = useState('')
  const [date, setDate] = useState('')
  const [page, setPage] = useState(1)
  const [createOpen, setCreateOpen] = useState(false)

  const publicQuery = useQuery({
    queryKey: ['team-matches', 'public', page, sportType, skillLevel, province, date],
    queryFn: () =>
      listPublicMatches({
        page,
        limit: 9,
        sportType: sportType || undefined,
        skillLevel: skillLevel || undefined,
        province: province || undefined,
        date: date || undefined,
      }),
    enabled: activeTab === 'public',
  })

  const mineQuery = useQuery({
    queryKey: ['team-matches', 'mine', page],
    queryFn: () => listMyMatches(page, 9),
    enabled: activeTab === 'mine' && Boolean(me),
  })

  const activeQuery = activeTab === 'public' ? publicQuery : mineQuery
  const matches = activeQuery.data?.data ?? []
  const meta = activeQuery.data?.meta

  const handleOpenCreate = () => {
    if (!me) {
      router.push('/login?next=/keo')
      return
    }
    setCreateOpen(true)
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-surface p-4 sm:p-6">
        <div>
          <h1 className="text-h2 font-bold text-primary md:text-h1">Ghép kèo & Chia tiền sân</h1>
          <p className="mt-1 text-micro text-secondary">
            Tạo phòng ghép N thành viên, đủ người mới chọn sân và chia tiền tự động từng suất.
          </p>
        </div>

        <Button
          variant="booking"
          size="cta"
          onClick={handleOpenCreate}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} />}
        >
          Tạo phòng ghép kèo
        </Button>
      </section>

      <section className="flex flex-col gap-4 rounded-lg bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setTab('public')
                setPage(1)
              }}
              className={cn(
                'h-11 cursor-pointer rounded-md px-4 text-label font-bold',
                activeTab === 'public'
                  ? 'bg-booking text-on-brand'
                  : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
              )}
            >
              Kèo công khai đang mở
            </button>
            {me ? (
              <button
                type="button"
                onClick={() => {
                  setTab('mine')
                  setPage(1)
                }}
                className={cn(
                  'h-11 cursor-pointer rounded-md px-4 text-label font-bold',
                  activeTab === 'mine'
                    ? 'bg-booking text-on-brand'
                    : 'bg-surface-muted text-primary hover:bg-surface-muted-hover',
                )}
              >
                Kèo của tôi
              </button>
            ) : null}
          </div>
        </div>

        {activeTab === 'public' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              aria-label="Lọc theo bộ môn"
              value={sportType}
              onChange={(e) => {
                setSportType(e.target.value as SportType | '')
                setPage(1)
              }}
              className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
            >
              <option value="">Tất cả bộ môn</option>
              {SPORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo trình độ"
              value={skillLevel}
              onChange={(e) => {
                setSkillLevel(e.target.value as SkillLevel | '')
                setPage(1)
              }}
              className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
            >
              <option value="">Tất cả trình độ</option>
              {SKILL_LEVEL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo tỉnh thành"
              value={province}
              onChange={(e) => {
                setProvince(e.target.value)
                setPage(1)
              }}
              className="h-11 rounded-md border border-outline bg-surface px-3 text-body text-primary"
            >
              <option value="">Tất cả tỉnh, thành</option>
              {VIETNAM_PROVINCES.map((p) => (
                <option key={p.slug} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Lọc theo ngày thi đấu"
              value={date}
              onChange={(e) => {
                setDate(e.target.value)
                setPage(1)
              }}
              className="h-11 rounded-md border border-outline bg-surface px-3 font-mono text-body tabular-nums text-primary"
            />
          </div>
        ) : null}
      </section>

      {activeQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-64 w-full" rounded="lg" />
          ))}
        </div>
      ) : activeQuery.isError ? (
        <EmptyState
          title="Không thể tải danh sách ghép kèo"
          description={
            getApiErrorMessage(activeQuery.error, 'Vui lòng thử lại sau.')
          }
          action={
            <Button variant="booking" onClick={() => void activeQuery.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : matches.length === 0 ? (
        <EmptyState
          title="Chưa có phòng ghép kèo phù hợp"
          description="Bạn có thể tự tạo phòng ghép kèo mới và mời bạn bè tham gia."
          action={
            <Button variant="booking" onClick={handleOpenCreate}>
              Tạo phòng ghép kèo
            </Button>
          }
        />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {matches.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </section>

          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onPageChange={setPage} />
          ) : null}
        </>
      )}

      <CreateMatchModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </main>
  )
}
