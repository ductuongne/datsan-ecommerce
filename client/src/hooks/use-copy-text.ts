'use client'

import { useCallback } from 'react'
import { useToast } from '@/providers/toast-provider'

function fallbackCopyText(text: string): boolean {
  if (typeof document === 'undefined') return false
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '-9999px'
  textarea.style.left = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  const selection = document.getSelection()
  const originalRange =
    selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  textarea.select()
  textarea.setSelectionRange(0, text.length)
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  document.body.removeChild(textarea)
  if (selection && originalRange) {
    selection.removeAllRanges()
    selection.addRange(originalRange)
  }
  return copied
}

export function useCopyText() {
  const { showToast } = useToast()
  return useCallback(
    async (text: string, label: string) => {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text)
          showToast(`Đã sao chép ${label}`, 'success')
          return
        }
      } catch {
        // Fallback below for non-HTTPS origins or restricted WebViews
      }

      if (fallbackCopyText(text)) {
        showToast(`Đã sao chép ${label}`, 'success')
        return
      }
      showToast('Không thể sao chép tự động, vui lòng bôi đen để chép', 'neutral')
    },
    [showToast],
  )
}
