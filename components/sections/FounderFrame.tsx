import Image from 'next/image'
import type { Founder } from '@/lib/founders'
import { FrameTilt } from './FrameTilt'
import styles from './FounderFrame.module.css'
import { GalleryFrame } from './GalleryFrame'

type FounderFrameProps = Founder & {
  role: string
  sizes?: string
}

/** A founder's portrait in the slim bronze gallery frame, with a caption centred beneath it. */
export function FounderFrame({ name, role, photo, sizes }: FounderFrameProps) {
  const focus = `${photo.focusX}% ${photo.focusY}%`
  const zoom = Math.max(photo.zoom, 1)

  return (
    <figure className={styles.figure}>
      <div className={styles.frame} data-sunrise="3">
        <FrameTilt className={styles.object}>
          <GalleryFrame id={`frame-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
            <div className={styles.image}>
              {photo.src ? (
                <Image
                  className={styles.photo}
                  src={photo.src}
                  alt={photo.alt || name}
                  fill
                  // A zoomed photo is drawn larger than its frame, so it needs a file that much larger to stay sharp.
                  sizes={sizes ?? `(min-width: 1024px) ${24 * zoom}vw, ${45 * zoom}vw`}
                  style={{
                    objectPosition: focus,
                    transform: `scale(${zoom})`,
                    transformOrigin: focus,
                  }}
                />
              ) : (
                <div className={styles.placeholder} aria-hidden="true" />
              )}
              <div className={styles.darkness} aria-hidden="true" />
              <div className={styles.light} aria-hidden="true" />
            </div>
          </GalleryFrame>
        </FrameTilt>
      </div>
      <figcaption className={styles.caption} data-sunrise="4">
        <span className={`eyebrow ${styles.name}`}>{name}</span>
        <span className={`eyebrow ${styles.role}`}>{role}</span>
      </figcaption>
    </figure>
  )
}
