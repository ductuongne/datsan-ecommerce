'use client'

import { useCallback } from 'react'
import { useToast } from '@/providers/toast-provider'

export function useCopyText() {
  const { showToast } = useToast()
  return useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text)
        showToast(`Đã sao chép ${label}`, 'success')
      } catch {
        showToast('Không thể sao chép tự động, vui lòng bôi đen để chép', 'neutral')
      }
    },
    [showToast],
  )
}
