'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { Download, X } from 'lucide-react'
import { useAccountName } from './AccountNames'
import { stamp, type Account } from './model'

type ImageDetails = { url: string; original: string; account: Account; ts: number; kind: string }

export function ImageViewer({image, close}: {image: ImageDetails; close: () => void}) {
  const accountName = useAccountName()
  const dialog = useRef<HTMLDialogElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLImageElement>(null)
  const before = useRef<{rect: DOMRect; x: number; y: number} | null>(null)
  const [zoomWidth, setZoomWidth] = useState(0)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    const img = picture.current!
    const rect = img.getBoundingClientRect()
    if (!rect.width || !img.naturalWidth) return
    before.current = {rect, x: event.detail ? event.clientX : rect.left + rect.width / 2,
      y: event.detail ? event.clientY : rect.top + rect.height / 2}
    setZoomWidth(zoomWidth ? 0 : Math.max(img.naturalWidth, Math.round(rect.width * 2)))
  }

  useLayoutEffect(() => {
    const from = before.current
    if (!from) return
    before.current = null
    const area = viewport.current!, img = picture.current!
    const bounds = img.getBoundingClientRect()
    if (zoomWidth) {
      area.scrollLeft += bounds.left + (from.x - from.rect.left) * bounds.width / from.rect.width - from.x
      area.scrollTop += bounds.top + (from.y - from.rect.top) * bounds.height / from.rect.height - from.y
    } else {
      area.scrollTo(0, 0)
    }
    const to = img.getBoundingClientRect()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const transform = 'translate(' + (from.rect.left - to.left) + 'px,' + (from.rect.top - to.top) +
        'px) scale(' + from.rect.width / to.width + ')'
      const animation = img.animate([{transform}, {transform:'none'}],
        {duration:210, easing:'cubic-bezier(.2,.75,.25,1)'})
      return () => animation.cancel()
    }
  }, [zoomWidth])

  return <dialog ref={dialog} className="image-viewer" aria-label={image.kind}
    onCancel={close} onClick={e => { if (e.target === dialog.current || e.target === viewport.current) close() }}>
    <div className="viewer-tools">
      <span>{accountName(image.account)} · {stamp(image.ts)}</span>
      <a href={image.url} download={image.original} aria-label="Download image" title="Download image"><Download size={19}/></a>
      <button autoFocus onClick={close} aria-label="Close viewer" title="Close viewer"><X size={21}/></button>
    </div>
    <div ref={viewport} className="viewer-stage">
      <button className="viewer-image" data-zoomed={!!zoomWidth} onClick={toggle}
        aria-label={zoomWidth ? 'Zoom out' : 'Zoom in'} aria-pressed={!!zoomWidth}>
        <img ref={picture} src={image.url} alt={image.kind} draggable={false} style={zoomWidth ? {width:zoomWidth}:undefined}/>
      </button>
    </div>
  </dialog>
}
