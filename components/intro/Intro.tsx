import { intro } from '@/lib/intro'
import { IntroPlayer } from './IntroPlayer'

/*
 * Decides, before the first paint, whether this visit plays the intro: only the first time in a browser session, never
 * where data saving is asked for. Where reduced motion is asked for, it marks the still version instead (one held
 * frame, then the brand, with no movement). It marks <html data-intro="play"> or "still" (which shows the intro's
 * overlay and holds the page still); the player takes it from there. Runs inline so returning visitors never see a
 * flash of the overlay. The scrollbar's space is kept while the page is held, so releasing it never shifts the page.
 */
const decide = `(function(){try{
if(sessionStorage.getItem(${JSON.stringify(intro.seenKey)}))return;
var c=navigator.connection;if(c&&c.saveData)return;
var h=document.documentElement;
h.setAttribute('data-intro',matchMedia('(prefers-reduced-motion: reduce)').matches?'still':'play');
h.style.scrollbarGutter='stable';h.style.overflow='hidden';
}catch(e){}})()`

/** The homepage's cinematic desert intro, rendered in real time in the browser. */
export function Intro() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: decide }} />
      <IntroPlayer />
    </>
  )
}
