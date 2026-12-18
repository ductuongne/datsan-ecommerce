import { notFound } from 'next/navigation'
import { UiPreviewClient } from './ui-preview-client'

export default function UiPreviewPage() {
  if (process.env.NODE_ENV !== 'development') {
    notFound()
  }

  return <UiPreviewClient />
}
