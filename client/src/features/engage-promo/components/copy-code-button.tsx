'use client'

import { Copy } from 'lucide-react'
import { Button } from '@/components/ui'
import { useCopyText } from '@/hooks/use-copy-text'

export function CopyCodeButton({
  code,
  label = 'Sao chép',
}: {
  code: string
  label?: string
}) {
  const copyText = useCopyText()
  return (
    <Button
      type="button"
      variant="secondary"
      onClick={() => void copyText(code, `mã ${code}`)}
      leftIcon={<Copy className="h-4 w-4" strokeWidth={1.75} />}
    >
      {label}
    </Button>
  )
}
