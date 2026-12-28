'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useMutation } from '@tanstack/react-query'
import { MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui'
import { getApiErrorMessage } from '@/lib/api'
import { useMe } from '@/features/identity/hooks/use-auth'
import { useToast } from '@/providers/toast-provider'
import { openChat } from '../services/chat.service'

interface SupportChatButtonProps {
  chatType: 'VENUE_SUPPORT' | 'SHOP_SUPPORT'
  venueId?: number
  shopId?: number
  label?: string
}

export function SupportChatButton({
  chatType,
  venueId,
  shopId,
  label = 'Chat hỗ trợ',
}: SupportChatButtonProps) {
  const router = useRouter()
  const pathname = usePathname()
  const { data: me } = useMe()
  const { showToast } = useToast()

  const openMutation = useMutation({
    mutationFn: () =>
      openChat({
        chatType,
        venueId: venueId ?? null,
        shopId: shopId ?? null,
      }),
    onSuccess: (chat) => {
      router.push(`/tai-khoan/messages?chatId=${chat.id}`)
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Không thể mở hội thoại hỗ trợ')
      showToast(msg, 'error')
    },
  })

  const handleClick = () => {
    if (!me) {
      router.push(`/login?next=${encodeURIComponent(pathname || '/')}`)
      return
    }
    openMutation.mutate()
  }

  return (
    <Button
      variant="secondary"
      disabled={openMutation.isPending}
      onClick={handleClick}
      leftIcon={<MessageSquare className="h-4 w-4" strokeWidth={1.75} />}
    >
      {openMutation.isPending ? 'Đang mở...' : label}
    </Button>
  )
}
