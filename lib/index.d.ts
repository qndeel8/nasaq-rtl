export type Direction = 'rtl' | 'ltr';

export interface DetectOptions {
  /**
   * Share of Arabic words, from 0 to 1, at which text that opens in English
   * counts as Arabic. Default 0.2.
   */
  threshold?: number;
}

export interface DirectionOptions extends DetectOptions {
  /**
   * Selectors for containers that hold a paragraph of text but are not p, li,
   * h1-h6, blockquote, td, th, dt or dd.
   */
  blocks?: string[];
  /** Selector for areas to leave alone, added to the built-in ones. */
  skip?: string;
  /**
   * Judge every span and div that owns a line of text, in both directions.
   * For markup with no usable tags. Default false: such elements are only
   * turned RTL, and only when they hold Arabic text of their own.
   */
  leafBlocks?: boolean;
}

export interface ObserveOptions extends DirectionOptions {
  /** Checked before every pass. Return false to do nothing. */
  isActive?: () => boolean;
  /** Called after every full pass. */
  onPass?: () => void;
}

export interface DirectionObserver {
  /** Runs a full pass now. */
  refresh(): void;
  /** Stops watching. Directions already set are kept. */
  disconnect(): void;
}

/** The direction a text should have, or null when it has no letters. */
export function detectDirection(text: string, options?: DetectOptions): Direction | null;

/** Fixes everything inside root once. */
export function applyDirection(root?: HTMLElement, options?: DirectionOptions): void;

/** Fixes everything inside root and keeps fixing it as content changes. */
export function observeDirection(root?: HTMLElement, options?: ObserveOptions): DirectionObserver;
