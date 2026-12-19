'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BarcodeDetector as BarcodeDetectorPonyfill } from 'barcode-detector/ponyfill'
import { Camera, CameraOff, Loader2, RefreshCw } from 'lucide-react'
import { Button, Modal } from '@/components/ui'

interface DetectedBarcode {
  rawValue: string
  format: string
}

interface BarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike
  getSupportedFormats?: () => Promise<string[]>
}

type ScannerStatus = 'starting' | 'scanning' | 'error' | 'unsupported'
type FacingMode = 'environment' | 'user'

interface QrCameraScannerProps {
  onClose: () => void
  onDetected: (token: string) => void
}

const SCAN_INTERVAL_MS = 200

async function createQrDetector(): Promise<BarcodeDetectorLike | null> {
  if (typeof window === 'undefined') return null

  const nativeCtor = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }
  ).BarcodeDetector

  if (typeof nativeCtor === 'function') {
    try {
      const supported =
        typeof nativeCtor.getSupportedFormats === 'function'
          ? await nativeCtor.getSupportedFormats()
          : ['qr_code']
      if (supported.includes('qr_code')) {
        return new nativeCtor({ formats: ['qr_code'] })
      }
    } catch {
      // Fallback sang ponyfill nếu native không hỗ trợ qr_code.
    }
  }

  try {
    const ponyfillCtor =
      BarcodeDetectorPonyfill as unknown as BarcodeDetectorConstructor
    return new ponyfillCtor({ formats: ['qr_code'] })
  } catch {
    return null
  }
}

function describeCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Bạn chưa cấp quyền truy cập camera. Hãy bật quyền camera cho trình duyệt rồi thử lại.'
    }
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return 'Không tìm thấy camera phù hợp trên thiết bị này.'
    }
    if (error.name === 'NotReadableError') {
      return 'Camera đang được ứng dụng khác sử dụng. Hãy đóng ứng dụng đó rồi thử lại.'
    }
  }
  return 'Không thể mở camera. Vui lòng thử lại hoặc nhập mã QR thủ công.'
}

export function QrCameraScanner({ onClose, onDetected }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const detectorRef = useRef<BarcodeDetectorLike | null>(null)
  const detectedRef = useRef(false)
  const onDetectedRef = useRef(onDetected)

  const [facingMode, setFacingMode] = useState<FacingMode>('environment')
  const [status, setStatus] = useState<ScannerStatus>('starting')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    onDetectedRef.current = onDetected
  }, [onDetected])

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    detectorRef.current = null
  }, [])

  useEffect(() => {
    let cancelled = false
    detectedRef.current = false

    const scheduleNextScan = () => {
      if (cancelled || detectedRef.current) return
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
      timerRef.current = window.setTimeout(() => {
        void scanFrame()
      }, SCAN_INTERVAL_MS)
    }

    const scanFrame = async () => {
      if (cancelled || detectedRef.current) return
      if (document.hidden) {
        scheduleNextScan()
        return
      }

      const video = videoRef.current
      const detector = detectorRef.current
      if (
        video &&
        detector &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        try {
          const barcodes = await detector.detect(video)
          const token = barcodes.find((item) => item.rawValue.trim())?.rawValue.trim()
          if (token && !cancelled && !detectedRef.current) {
            detectedRef.current = true
            stopCamera()
            onDetectedRef.current(token)
            return
          }
        } catch {
          // Bỏ qua lỗi một khung hình, tiếp tục quét khung kế tiếp.
        }
      }

      scheduleNextScan()
    }

    const startCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setStatus('error')
          setErrorMessage(
            'Trình duyệt yêu cầu kết nối HTTPS hoặc localhost để truy cập camera. Vui lòng kiểm tra URL hoặc nhập mã QR thủ công.',
          )
        }
        return
      }

      const detector = await createQrDetector()
      if (cancelled) return
      if (!detector) {
        setStatus('unsupported')
        return
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        const video = videoRef.current
        if (!video) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        streamRef.current = stream
        detectorRef.current = detector
        video.srcObject = stream
        await video.play()

        if (cancelled) {
          stopCamera()
          return
        }
        setStatus('scanning')
        setErrorMessage('')
        void scanFrame()
      } catch (error) {
        if (cancelled) return
        stopCamera()
        setStatus('error')
        setErrorMessage(describeCameraError(error))
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current)
          timerRef.current = null
        }
      } else if (!cancelled && !detectedRef.current && streamRef.current) {
        scheduleNextScan()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    void startCamera()

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      stopCamera()
    }
  }, [facingMode, stopCamera])

  const handleSwitchCamera = () => {
    setStatus('starting')
    setErrorMessage('')
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Quét mã QR check-in"
      description="Đưa mã QR trên vé của khách vào giữa khung hình để xác thực."
      maxWidthClassName="max-w-[36rem]"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={handleSwitchCamera}
            leftIcon={<RefreshCw className="h-4 w-4" strokeWidth={1.75} />}
          >
            Đổi camera
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={onClose}
            leftIcon={<CameraOff className="h-4 w-4" strokeWidth={1.75} />}
          >
            Đóng camera
          </Button>
        </div>
      }
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-primary">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          autoPlay
          playsInline
          muted
          aria-label="Khung hình camera quét mã QR"
        />

        {status === 'scanning' ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-3/5 w-3/5 rounded-lg border-4 border-on-brand/80" />
          </div>
        ) : null}

        {status === 'starting' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-primary/90 text-on-brand">
            <Loader2 className="h-8 w-8" strokeWidth={1.75} />
            <p className="text-micro">Đang khởi động camera...</p>
          </div>
        ) : null}

        {status === 'error' || status === 'unsupported' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-primary/95 px-6 text-center text-on-brand">
            <CameraOff className="h-10 w-10" strokeWidth={1.5} />
            <p className="text-micro">
              {status === 'unsupported'
                ? 'Trình duyệt này không hỗ trợ quét QR bằng camera. Vui lòng dùng Chrome/Edge trên Android hoặc nhập mã thủ công.'
                : errorMessage}
            </p>
          </div>
        ) : null}
      </div>

      <p className="mt-3 flex items-center gap-2 text-micro text-secondary">
        <Camera className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        Camera chỉ dùng để đọc mã QR và không gửi hình ảnh lên máy chủ.
      </p>
    </Modal>
  )
}
