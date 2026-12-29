'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, MapPin, Search, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { resolveVietnamProvinceName, VIETNAM_PROVINCES } from '@/lib/geo'
import type { DistrictDensityItem } from '@/types/analytics'

export interface LocationFilterDropdownProps {
  value: string
  onChange: (district: string) => void
  districts: readonly DistrictDensityItem[]
  ariaLabel?: string
  isLoading?: boolean
  error?: string | null
  onRetry?: () => void
  align?: 'left' | 'right'
  className?: string
}

interface ProvinceGroup {
  key: string
  name: string
  districts: string[]
  isConstantProvince: boolean
}

function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .replace(/\./g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

function matchesSearch(target: string, query: string): boolean {
  if (!query) return true
  const normTarget = normalizeSearchText(target)
  if (normTarget.includes(query)) return true
  if (/\b(hcm|tphcm|sg|sai gon)\b/.test(query)) {
    return normTarget.includes('ho chi minh')
  }
  if (/\bhn\b/.test(query)) {
    return normTarget.includes('ha noi')
  }
  if (/\bdn\b/.test(query)) {
    return normTarget.includes('da nang')
  }
  return false
}

export function LocationFilterDropdown({
  value,
  onChange,
  districts,
  ariaLabel = 'Lọc theo khu vực',
  isLoading = false,
  error = null,
  onRetry,
  align = 'left',
  className,
}: LocationFilterDropdownProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set())
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const panelId = useId()

  const groups = useMemo<ProvinceGroup[]>(() => {
    const byProvince = new Map<string, { name: string; set: Map<string, string>; isConstant: boolean }>()

    for (const p of VIETNAM_PROVINCES) {
      byProvince.set(p.name, { name: p.name, set: new Map(), isConstant: true })
    }

    for (const item of districts) {
      const distName = item.district?.trim()
      if (!distName) continue
      const rawProv = item.province?.trim() ?? ''
      const canonical = rawProv ? (resolveVietnamProvinceName(rawProv) ?? rawProv) : 'Không xác định'
      let bucket = byProvince.get(canonical)
      if (!bucket) {
        bucket = { name: canonical, set: new Map(), isConstant: false }
        byProvince.set(canonical, bucket)
      }
      const distKey = distName.toLowerCase()
      if (!bucket.set.has(distKey)) {
        bucket.set.set(distKey, distName)
      }
    }

    const result: ProvinceGroup[] = []
    for (const [key, entry] of byProvince.entries()) {
      const sortedDistricts = Array.from(entry.set.values()).sort((a, b) =>
        a.localeCompare(b, 'vi'),
      )
      result.push({
        key,
        name: entry.name,
        districts: sortedDistricts,
        isConstantProvince: entry.isConstant,
      })
    }

    return result
  }, [districts])

  const selectedProvinceKey = useMemo(() => {
    if (!value) return null
    const lower = value.toLowerCase()
    const match = groups.find((g) =>
      g.districts.some((d) => d.toLowerCase() === lower),
    )
    return match?.key ?? null
  }, [groups, value])

  const normalizedQuery = normalizeSearchText(search)

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return groups
    return groups
      .map((group) => {
        const provinceMatches = matchesSearch(group.name, normalizedQuery)
        if (provinceMatches) {
          return group
        }
        const matchedDistricts = group.districts.filter((d) =>
          matchesSearch(d, normalizedQuery),
        )
        if (matchedDistricts.length > 0) {
          return { ...group, districts: matchedDistricts }
        }
        return null
      })
      .filter((item): item is ProvinceGroup => item !== null)
  }, [groups, normalizedQuery])

  useEffect(() => {
    if (!open) return
    searchInputRef.current?.focus()

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
        setSearch('')
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setSearch('')
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleToggleOpen = () => {
    setOpen((prev) => {
      const next = !prev
      if (next && selectedProvinceKey) {
        setExpandedKeys((curr) => {
          const copy = new Set(curr)
          copy.add(selectedProvinceKey)
          return copy
        })
      }
      if (!next) {
        setSearch('')
      }
      return next
    })
  }

  const toggleProvince = (key: string) => {
    setExpandedKeys((prev) => {
      const copy = new Set(prev)
      if (copy.has(key)) {
        copy.delete(key)
      } else {
        copy.add(key)
      }
      return copy
    })
  }

  const handleSelectDistrict = (districtName: string) => {
    onChange(districtName)
    setOpen(false)
    setSearch('')
    triggerRef.current?.focus()
  }

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        onClick={handleToggleOpen}
        className={cn(
          'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-outline bg-surface px-3 text-left text-body text-primary',
          open ? 'ring-2 ring-booking' : '',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-secondary" strokeWidth={1.75} />
          <span className="truncate">{value || 'Tất cả khu vực'}</span>
        </span>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-secondary', open ? 'rotate-180' : '')}
          strokeWidth={1.75}
        />
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Chọn tỉnh/thành phố và quận/huyện"
          className={cn(
            'absolute top-full z-40 mt-2 flex w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg bg-surface shadow-xl',
            align === 'right' ? 'left-0 md:left-auto md:right-0' : 'left-0',
          )}
        >
          <div className="p-2">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-secondary"
                strokeWidth={1.75}
              />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tỉnh/TP hoặc quận/huyện..."
                aria-label="Tìm tỉnh/thành phố hoặc quận/huyện"
                className="h-11 w-full rounded-md border border-outline bg-surface pl-9 pr-11 text-body text-primary placeholder:text-secondary"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setSearch('')
                    searchInputRef.current?.focus()
                  }}
                  className="absolute right-0 flex h-11 w-11 cursor-pointer items-center justify-center rounded-md text-secondary hover:bg-surface-muted hover:text-primary"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto px-2 pb-2">
            <button
              type="button"
              aria-pressed={!value}
              onClick={() => handleSelectDistrict('')}
              className={cn(
                'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-left text-label font-bold',
                !value
                  ? 'bg-booking-soft text-booking'
                  : 'text-primary hover:bg-surface-subtle',
              )}
            >
              <span>Tất cả khu vực</span>
              {!value ? <Check className="h-4 w-4 shrink-0" strokeWidth={1.75} /> : null}
            </button>

            {isLoading ? (
              <p
                aria-live="polite"
                className="px-3 py-4 text-center text-micro text-secondary"
              >
                Đang tải dữ liệu khu vực...
              </p>
            ) : error ? (
              <div
                aria-live="polite"
                className="flex flex-col items-center gap-2 px-3 py-4 text-center"
              >
                <p className="text-micro font-bold text-error">{error}</p>
                {onRetry ? (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex h-11 cursor-pointer items-center rounded-md bg-surface-muted px-4 text-label font-bold text-primary hover:bg-surface-muted-hover"
                  >
                    Thử lại
                  </button>
                ) : null}
              </div>
            ) : filteredGroups.length === 0 ? (
              <p
                aria-live="polite"
                className="px-3 py-4 text-center text-micro text-secondary"
              >
                Không tìm thấy tỉnh/TP hoặc quận/huyện phù hợp.
              </p>
            ) : (
              <div className="mt-1 flex flex-col gap-0.5">
                {filteredGroups.map((group) => {
                  const isExpanded = Boolean(normalizedQuery) || expandedKeys.has(group.key)
                  const hasSelectedChild = selectedProvinceKey === group.key
                  return (
                    <div key={group.key} className="flex flex-col">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleProvince(group.key)}
                        className={cn(
                          'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 text-left text-label font-bold',
                          hasSelectedChild
                            ? 'bg-shop-soft text-shop'
                            : group.districts.length > 0
                              ? 'text-primary hover:bg-surface-subtle'
                              : 'text-secondary hover:bg-surface-subtle',
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                          ) : (
                            <ChevronRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                          )}
                          <span className="truncate">{group.name}</span>
                        </span>
                        <span className="shrink-0 rounded bg-surface-muted px-1.5 py-0.5 font-mono text-micro font-bold tabular-nums text-secondary">
                          {group.districts.length}
                        </span>
                      </button>

                      {isExpanded ? (
                        <div className="ml-5 flex flex-col gap-0.5 pl-2">
                          {group.districts.length === 0 ? (
                            <p className="px-2.5 py-2 text-micro text-secondary">
                              Chưa có quận/huyện phát sinh dữ liệu
                            </p>
                          ) : (
                            group.districts.map((distName) => {
                              const isSelected =
                                value.toLowerCase() === distName.toLowerCase()
                              return (
                                <button
                                  key={`${group.key}-${distName}`}
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={() => handleSelectDistrict(distName)}
                                  className={cn(
                                    'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 text-left text-micro font-bold',
                                    isSelected
                                      ? 'bg-booking-soft text-booking'
                                      : 'text-primary hover:bg-surface-subtle',
                                  )}
                                >
                                  <span className="truncate">{distName}</span>
                                  {isSelected ? (
                                    <Check
                                      className="h-4 w-4 shrink-0"
                                      strokeWidth={1.75}
                                    />
                                  ) : null}
                                </button>
                              )
                            })
                          )}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
