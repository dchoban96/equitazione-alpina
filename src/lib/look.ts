/* The "Aspetto" options chosen in the control panel for a section, turned
   into classes (see the "look" part of styles/blocks.css), and the buttons
   under a section. A missing option adds nothing, so a section without them
   renders exactly as before. */
import type { Block } from './content';

export type Look = NonNullable<Block['look']>;
export type Action = NonNullable<Block['actions']>[number];
export type Media = NonNullable<Extract<Block, { type: 'facts' }>['media']>;

/** `look-{option}-{value}` for every option that is set ("4:5" becomes "4-5"). */
export function lookClasses(look?: Look): string[] {
  if (!look) return [];
  return Object.entries(look)
    .filter(([, v]) => typeof v === 'string' && v !== '')
    .map(([k, v]) => `look-${k}-${String(v).replace(':', '-')}`);
}

/** Outlined button: as chosen, otherwise every button after the first. */
export const isGhost = (a: Action, i: number) => (a.style ? a.style === 'secondario' : i > 0);

/** True when the media has something to show. */
export const hasMedia = (m?: Media) => Boolean(m && (m.image || m.video || m.gallery));
