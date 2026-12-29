'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Copy, ExternalLink, Share2 } from 'lucide-react'
import { getButtonClassName } from '@/components/ui'
import { useCopyText } from '@/hooks/use-copy-text'
import { SITE_URL } from '@/lib/seo'

export interface ShareButtonProps {
  path: string
  campaign?: string
  content?: string
  label?: string
  align?: 'left' | 'right'
}

function buildCleanShareUrl(path: string, origin?: string): string {
  const base = (origin || SITE_URL).replace(/\/$/, '')
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return new URL(`${base}${normalizedPath}`).toString()
}

export function ShareButton({
  path,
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

  const getActiveShareUrl = () =>
    buildCleanShareUrl(
      path,
      typeof window !== 'undefined' ? window.location.origin : undefined,
    )

  const menuFacebookUrl = open
    ? `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(getActiveShareUrl())}`
    : `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(buildCleanShareUrl(path))}`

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
            align === 'left' ? 'left-0' : 'left-0 sm:left-auto sm:right-0'
          }`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              void copyText(getActiveShareUrl(), 'liên kết chia sẻ')
              setOpen(false)
              triggerRef.current?.focus()
            }}
            className="flex h-11 w-full cursor-pointer items-center gap-2 rounded-md px-3 text-left text-label font-bold text-primary hover:bg-surface-subtle"
          >
            <Copy className="h-4 w-4 shrink-0 text-booking" strokeWidth={1.75} />
            <span>Sao chép link</span>
          </button>
          <a
            role="menuitem"
            href={menuFacebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              setOpen(false)
              triggerRef.current?.focus()
            }}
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
