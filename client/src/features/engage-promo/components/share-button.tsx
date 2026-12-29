'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Copy, ExternalLink, Share2 } from 'lucide-react'
import { getButtonClassName } from '@/components/ui'
import { useCopyText } from '@/hooks/use-copy-text'
import { SITE_URL } from '@/lib/seo'

export interface ShareButtonProps {
  path: string
  campaign: string
  content?: string
  label?: string
  align?: 'left' | 'right'
}

const MAX_UTM_SOURCE_LEN = 100
const MAX_UTM_MEDIUM_LEN = 100
const MAX_UTM_CAMPAIGN_LEN = 150

function buildUtmShareUrl(
  path: string,
  params: {
    source: string
    medium: string
    campaign: string
    content?: string
  },
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const url = new URL(`${SITE_URL}${normalizedPath}`)
  url.searchParams.set('utm_source', params.source.slice(0, MAX_UTM_SOURCE_LEN))
  url.searchParams.set('utm_medium', params.medium.slice(0, MAX_UTM_MEDIUM_LEN))
  url.searchParams.set('utm_campaign', params.campaign.slice(0, MAX_UTM_CAMPAIGN_LEN))
  if (params.content) {
    url.searchParams.set('utm_content', params.content.slice(0, MAX_UTM_CAMPAIGN_LEN))
  }
  return url.toString()
}

export function ShareButton({
  path,
  campaign,
  content = 'share_button',
  label = 'Chia sẻ',
  align = 'right',
}: ShareButtonProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const copyText = useCopyText()

  useEffect(() => {
    if (!open) return
    const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')
    items?.[0]?.focus()

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const menuItems = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')
      if (!menuItems || menuItems.length === 0) return
      event.preventDefault()
      const currentIdx = Array.from(menuItems).indexOf(document.activeElement as HTMLElement)
      const nextIdx =
        event.key === 'ArrowDown'
          ? (currentIdx + 1) % menuItems.length
          : (currentIdx - 1 + menuItems.length) % menuItems.length
      menuItems[nextIdx]?.focus()
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const copyUrl = buildUtmShareUrl(path, {
    source: 'social',
    medium: 'share',
    campaign,
    content,
  })
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
    buildUtmShareUrl(path, {
      source: 'facebook',
      medium: 'social',
      campaign,
      content,
    }),
  )}`

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={getButtonClassName({ variant: 'secondary' })}
      >
        <Share2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        <span>{label}</span>
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          className={`absolute top-full z-40 mt-2 flex w-60 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-lg bg-surface p-2 shadow-xl ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void copyText(copyUrl, 'liên kết chia sẻ')
              setOpen(false)
            }}
            className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-left text-label font-bold text-primary hover:bg-surface-subtle"
          >
            <Copy className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span>Sao chép link (gắn UTM)</span>
          </button>
          <a
            role="menuitem"
            href={facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex h-11 w-full items-center gap-2 rounded-md px-3 text-left text-label font-bold text-primary hover:bg-surface-subtle"
          >
            <ExternalLink className="h-4 w-4 shrink-0 text-shop" strokeWidth={1.75} />
            <span>Chia sẻ lên Facebook</span>
          </a>
        </div>
      ) : null}
    </div>
  )
}
