'use client'

import { createContext, useCallback, useContext, useState } from 'react'
import { X } from 'lucide-react'

export type ToastVariant = 'success' | 'neutral' | 'error'

interface ToastItem {
  id: string
  variant: ToastVariant
  message: string
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const VARIANT_CLASSES: Record<ToastVariant, string> = {
  success: 'bg-booking-soft text-booking',
  neutral: 'bg-surface-muted text-primary',
  error: 'bg-error-soft text-error',
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const showToast = useCallback(
    (message: string, variant: ToastVariant = 'neutral') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev, { id, variant, message }])
      window.setTimeout(() => {
        dismissToast(id)
      }, 6000)
    },
    [dismissToast],
  )

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-20 right-4 left-4 z-[1300] flex flex-col gap-2 sm:left-auto sm:w-full sm:max-w-[24rem]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className={`flex items-center justify-between gap-3 rounded-md px-4 py-3 text-sm font-bold shadow-lg ${VARIANT_CLASSES[toast.variant]}`}
            >
              <span className="min-w-0 break-words whitespace-pre-line">{toast.message}</span>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismissToast(toast.id)}
                className="-mr-2 flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-surface-muted-hover"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return context
}
