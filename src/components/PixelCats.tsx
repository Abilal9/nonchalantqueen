import { useEffect, useRef } from 'react'
import { PixelCatsEngine } from './pixelCatsEngine'
import './PixelCats.css'

type PixelCatsProps = {
  active?: boolean
}

export default function PixelCats({ active = true }: PixelCatsProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (!canvas) return

    const engine = new PixelCatsEngine(canvas)
    let cancelled = false

    engine.start().catch((error) => {
      if (!cancelled) console.error('Pixel cats failed to start', error)
    })

    return () => {
      cancelled = true
      engine.dispose()
    }
  }, [active])

  if (!active) return null

  return (
    <div className="pixel-cats" aria-hidden="true">
      <canvas ref={canvasRef} className="pixel-cats__canvas" />
    </div>
  )
}
