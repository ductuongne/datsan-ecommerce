'use client'
import { BarcodeDetector as BarcodeDetectorPonyfill } from 'barcode-detector/ponyfill'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, Loader2 } from 'lucide-react'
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

interface QrCameraScannerProps {
  onClose: () => void
  onDetected: (token: string) => void
}

function getBarcodeDetectorConstructor(): BarcodeDetectorConstructor | null {
  if (typeof window === 'undefined') return null
  const native = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
  if (typeof native === 'function') return native
  return BarcodeDetectorPonyfill as unknown as BarcodeDetectorConstructor
}

function describeCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return 'Bạn chưa cấp quyền truy cập camera. Hãy bật quyền camera cho trình duyệt rồi thử lại.'
    }
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
      return 'Không tìm thấy camera trên thiết bị này.'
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

    const scanFrame = async () => {
      if (cancelled || detectedRef.current) return
      const video = videoRef.current
      const detector = detectorRef.current
      if (video && detector && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        try {
          const barcodes = await detector.detect(video)
          const token = barcodes.find((item) => item.rawValue.trim())?.rawValue.trim()
          if (token && !cancelled && !detectedRef.current) {
            detectedRef.current = true
            onDetectedRef.current(token)
            return
          }
        } catch {
          // Bỏ qua lỗi một khung hình, tiếp tục quét khung kế tiếp.
        }
      }
      if (!cancelled && !detectedRef.current) {
        timerRef.current = window.setTimeout(scanFrame, 300)
      }
    }

    const startCamera = async () => {
      const BarcodeDetectorCtor = getBarcodeDetectorConstructor()
      if (!BarcodeDetectorCtor) {
        setStatus('unsupported')
        return
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream

        let detector: BarcodeDetectorLike
        try {
          detector = new BarcodeDetectorCtor({ formats: ['qr_code'] })
        } catch {
          detector = new BarcodeDetectorCtor()
        }
        detectorRef.current = detector

        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()

        if (cancelled) return
        setStatus('scanning')
        void scanFrame()
      } catch (error) {
        if (cancelled) return
        setStatus('error')
        setErrorMessage(describeCameraError(error))
      }
    }

    void startCamera()

    return () => {
      cancelled = true
      stopCamera()
    }
  }, [stopCamera])

  return (
    <Modal
      open
      onClose={onClose}
      title="Quét mã QR check-in"
      description="Đưa mã QR trên vé của khách vào giữa khung hình để xác thực."
      maxWidthClassName="max-w-[36rem]"
      footer={
        <Button variant="secondary" size="md" onClick={onClose} leftIcon={<CameraOff className="h-4 w-4" strokeWidth={1.75} />}>
          Đóng camera
        </Button>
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
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-on-brand">
            <Loader2 className="h-8 w-8 animate-spin" strokeWidth={1.75} />
            <p className="text-micro">Đang khởi động camera...</p>
          </div>
        ) : null}

        {status === 'error' || status === 'unsupported' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-on-brand">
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
