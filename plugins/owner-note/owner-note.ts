import { withSelection } from "./src/note-url.ts"

/** Text selected wholly inside the article; anything else is not part of the note. */
function articleSelection(): string {
  const article = document.querySelector("article")
  const selection = window.getSelection()
  if (!article || !selection || selection.rangeCount === 0) return ""
  const container = selection.getRangeAt(0).commonAncestorContainer
  return article.contains(container) ? selection.toString() : ""
}

function setupOwnerNote(link: HTMLAnchorElement): () => void {
  const update = () => {
    link.href = withSelection(link.href, articleSelection())
  }
  // Pressing a pointer on the link clears the selection before `click` fires.
  const onPointerDown = () => update()
  // A click without a pointer (keyboard, assistive technology) has `detail` 0.
  const onClick = (event: MouseEvent) => {
    if (event.detail === 0) update()
  }

  link.addEventListener("pointerdown", onPointerDown)
  link.addEventListener("click", onClick)
  return () => {
    link.removeEventListener("pointerdown", onPointerDown)
    link.removeEventListener("click", onClick)
    link.href = withSelection(link.href, "")
  }
}

let dispose: (() => void) | null = null

function cleanup(): void {
  dispose?.()
  dispose = null
}

function initialize(): void {
  cleanup()
  const link = document.querySelector<HTMLAnchorElement>("a[data-owner-note]")
  if (!link) return
  dispose = setupOwnerNote(link)
  if (typeof window.addCleanup === "function") window.addCleanup(cleanup)
}

document.addEventListener("nav", initialize)
document.addEventListener("render", initialize)
queueMicrotask(initialize)
