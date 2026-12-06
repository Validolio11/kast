/*
 * Блоки медіа, як у Notion: фото чи відео — окремий рядок верхнього рівня редактора
 * (<div data-block="media">), під яким завжди можна писати. Чистий DOM, без React і бази.
 * Контракт розмітки — .konveier/2-spec.md, розділ «Розмітка».
 */
/* eslint-disable @typescript-eslint/no-unused-vars */

export const MIN_WIDTH = 25

export type MediaAlign = 'left' | 'center' | 'right'
export interface MediaBlockOptions {
  /** Ширина у %, 25–100; за замовчуванням 100 */
  width?: number
  /** Текст підпису */
  caption?: string
  align?: MediaAlign
}
export type PendingKind = 'image' | 'video'

export function isMediaBlock(node: Node | null | undefined): node is HTMLElement {
  throw new Error('Не реалізовано: З1')
}

export function makeMediaBlock(box: HTMLElement, opts?: MediaBlockOptions): HTMLElement {
  throw new Error('Не реалізовано: З1')
}

/** Вставити медіа туди, де range: рядок ділиться, курсор — у рядок під останнім медіа */
export function insertMedia(editor: HTMLElement, range: Range, boxes: HTMLElement[]): Range {
  throw new Error('Не реалізовано: З1')
}

export function ensureTrailingLine(editor: HTMLElement): void {
  throw new Error('Не реалізовано: З1')
}

export function setMediaWidth(block: HTMLElement, width: number): number {
  throw new Error('Не реалізовано: З1')
}

export function mediaBefore(line: HTMLElement): HTMLElement | null {
  throw new Error('Не реалізовано: З1')
}

export function backspaceIntoMedia(editor: HTMLElement, line: HTMLElement): HTMLElement | null {
  throw new Error('Не реалізовано: З1')
}

export function lineAfter(editor: HTMLElement, block: HTMLElement): HTMLElement {
  throw new Error('Не реалізовано: З1')
}

export function makePending(kind: PendingKind): HTMLElement {
  throw new Error('Не реалізовано: З1')
}

export function fillPending(editor: HTMLElement, pending: HTMLElement, boxes: HTMLElement[]): Range {
  throw new Error('Не реалізовано: З1')
}

export function toMediaBlock(editor: HTMLElement, legacyBox: HTMLElement): HTMLElement {
  throw new Error('Не реалізовано: З1')
}

export function videoLinkTarget(line: HTMLElement, url: string): 'block' | 'chip' {
  throw new Error('Не реалізовано: З1')
}
