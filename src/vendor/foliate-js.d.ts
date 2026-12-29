declare module '@/vendor/foliate-js/view.js' {
  export interface FoliateTocItem {
    label: string
    href: string
    subitems?: FoliateTocItem[]
  }

  export interface FoliateBook {
    metadata?: {
      title?: string | Record<string, string>
      author?:
        | string
        | { name?: string | Record<string, string> }
        | Array<string | { name?: string | Record<string, string> }>
      description?: string | Record<string, string>
      language?: string | string[]
    }
    dir?: 'ltr' | 'rtl'
    toc?: FoliateTocItem[]
    sections: Array<{
      id: string
      cfi?: string
      linear?: string
      createDocument?: () => Promise<Document>
    }>
    getCover?: () => Promise<Blob | null>
    destroy?: () => void
    transformTarget?: EventTarget
  }

  export interface FoliateViewElement extends HTMLElement {
    book: FoliateBook
    isFixedLayout: boolean
    lastLocation: {
      fraction?: number
      cfi?: string
      tocItem?: { label?: string; href?: string }
      section?: { current?: number; total?: number }
      location?: { current?: number; total?: number }
      range?: Range
    } | null
    renderer: HTMLElement & {
      setStyles?: (css: string) => void
      goTo: (target: unknown) => Promise<void>
      prev: (distance?: number) => Promise<void>
      next: (distance?: number) => Promise<void>
      getContents: () => Array<{ index: number; doc: Document; overlayer?: unknown }>
      destroy?: () => void
    }
    open: (book: File | Blob | FoliateBook | string) => Promise<void>
    init: (opts: { lastLocation?: string; showTextStart?: boolean }) => Promise<void>
    close: () => void
    goTo: (target: unknown) => Promise<unknown>
    goToFraction: (fraction: number) => Promise<void>
    prev: (distance?: number) => Promise<void>
    next: (distance?: number) => Promise<void>
    goLeft: () => Promise<void>
    goRight: () => Promise<void>
    getCFI: (index: number, range?: Range) => string
    addAnnotation: (
      annotation: { value: string; color?: string; note?: string },
      remove?: boolean
    ) => Promise<{ index: number; label: string } | undefined>
    deleteAnnotation: (annotation: { value: string }) => Promise<unknown>
    search: (opts: {
      query: string
      index?: number
      draw?: unknown
      drawOptions?: unknown
    }) => AsyncGenerator<
      | 'done'
      | { progress: number }
      | { label: string; subitems: Array<{ cfi: string; excerpt: { pre: string; match: string; post: string } }> }
    >
    clearSearch: () => void
    deselect: () => void
  }

  export function makeBook(file: File | Blob | string): Promise<FoliateBook>
  export class View extends HTMLElement {}
}

declare module '@/vendor/foliate-js/overlayer.js' {
  export class Overlayer {
    static highlight: (rects: DOMRect[], opts?: { color?: string }) => SVGElement
    static underline: (rects: DOMRect[], opts?: { color?: string }) => SVGElement
    static outline: (rects: DOMRect[], opts?: { color?: string }) => SVGElement
  }
}
