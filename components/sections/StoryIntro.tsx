import { founders } from '@/lib/founders'
import { FounderFrame } from './FounderFrame'
import styles from './StoryIntro.module.css'
import { SunriseReveal } from './SunriseReveal'

/**
 * The founders' introduction, in their own words. One headline in two statements: how it began, then the
 * decision. Line breaks are set by hand so the headline reads the same at every width.
 */
export function StoryIntro() {
  return (
    <SunriseReveal className={styles.section} aria-labelledby="story-title">
      <div className={`container ${styles.grid}`}>
        <div className={styles.copy}>
          <p className={`eyebrow ${styles.kicker}`} data-sunrise="1">
            About us
          </p>
          <h2 id="story-title" className={`display ${styles.title}`}>
            <span className={styles.began} data-sunrise="2">
              It began with
              <br />
              an idea.
            </span>{' '}
            {/* The site's heading fire, one gradient per line, exactly as in the Five Disciplines heading. */}
            <span className={styles.decided} data-sunrise="2">
              <span className={styles.line}>
                <span className="fire-text">We decided</span>
              </span>
              <span className={styles.line}>
                <span className="fire-text">to build it.</span>
              </span>
            </span>
          </h2>
          <p className={styles.paragraph} data-sunrise="5">
            We&rsquo;re Laxman and Mathivel. We had ideas, plenty of conversations, and a feeling that it was time to
            build something of our own. So we took the first step. This is where ONE&nbsp;SUN ONE&nbsp;MOON begins.
          </p>
        </div>

        <div className={styles.frames}>
          {founders.map((founder) => (
            <FounderFrame key={founder.name} role="Co-Founder" {...founder} />
          ))}
        </div>
      </div>
    </SunriseReveal>
  )
}
