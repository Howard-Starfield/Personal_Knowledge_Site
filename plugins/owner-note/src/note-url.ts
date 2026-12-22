/**
 * The prefilled GitHub issue form behind the "Private note" link (ADR-0003).
 *
 * Parameter names are the field ids in docs/templates/learning-inbox/note.yml.
 */
const formUrl = "https://github.com/Howard-Starfield/learning-inbox/issues/new"

/** Longest selection sent, in UTF-16 code units. */
export const selectionLimit = 1500

/** GitHub answers 414 to an over-long URL but publishes no limit; stay well below 8 KiB. */
export const urlLimit = 7500

export interface NotePage {
  contentId: string
  page?: string
}

export function buildNoteUrl({ contentId, page }: NotePage): string {
  const url = new URL(formUrl)
  url.searchParams.set("template", "note.yml")
  url.searchParams.set("content_id", contentId)
  if (page !== undefined) url.searchParams.set("page", page)
  return url.href
}

/** The note URL carrying this selection instead of any earlier one, cut to fit both limits. */
export function withSelection(href: string, selection: string): string {
  const url = new URL(href)
  url.searchParams.delete("selection")

  let kept = ""
  let encodedLength = url.href.length + "&selection=".length
  // Iterating by code point never splits a surrogate pair.
  for (const character of selection.trim()) {
    encodedLength += new URLSearchParams([["", character]]).toString().length - 1
    if (kept.length + character.length > selectionLimit || encodedLength > urlLimit) break
    kept += character
  }

  if (kept !== "") url.searchParams.set("selection", kept)
  return url.href
}
