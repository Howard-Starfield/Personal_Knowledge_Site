import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import type { FullSlug, QuartzComponentProps } from "@quartz-community/types"
import { render } from "preact-render-to-string"
import YAML from "yaml"
import { OwnerNote } from "./components/index.ts"
import { buildNoteUrl, selectionLimit, urlLimit, withSelection } from "./src/note-url.ts"

const contentId = "3e288647-4921-4fb9-b948-9e87e3fe65ca"
const page = "https://example.test/courses/a/lessons/01-one"

function renderFor(frontmatter: Record<string, unknown>): string {
  const Component = OwnerNote()
  const props: QuartzComponentProps = {
    ctx: {},
    externalResources: { css: [], js: [], additionalHead: [] },
    fileData: {
      slug: "courses/a/lessons/01-one" as FullSlug,
      frontmatter: { title: "One", ...frontmatter },
    },
    cfg: { baseUrl: "example.test" },
    children: [],
    tree: { type: "root", children: [] },
    allFiles: [],
  }
  const vnode = Component(props)
  return vnode === null ? "" : render(vnode as Parameters<typeof render>[0])
}

test("the note URL targets the private form and prefills the page", () => {
  const url = new URL(buildNoteUrl({ contentId, page }))
  assert.equal(
    `${url.origin}${url.pathname}`,
    "https://github.com/Howard-Starfield/learning-inbox/issues/new",
  )
  assert.deepEqual(
    [...url.searchParams],
    [
      ["template", "note.yml"],
      ["content_id", contentId],
      ["page", page],
    ],
  )
})

test("every prefilled parameter is a field id of the issue form", () => {
  const form: unknown = YAML.parse(
    fs.readFileSync("docs/templates/learning-inbox/note.yml", "utf8"),
  )
  assert.ok(typeof form === "object" && form !== null && "body" in form && Array.isArray(form.body))
  const ids = form.body.map((field: unknown) =>
    typeof field === "object" && field !== null && "id" in field ? field.id : undefined,
  )
  const url = new URL(withSelection(buildNoteUrl({ contentId, page }), "text"))
  for (const key of url.searchParams.keys()) {
    if (key !== "template") assert.ok(ids.includes(key), `${key} is not a form field`)
  }
})

test("a selection is trimmed, encoded and replaced on the next use", () => {
  const base = buildNoteUrl({ contentId, page })
  const first = withSelection(base, "  a & b = c?\nnext #1  ")
  assert.equal(new URL(first).searchParams.get("selection"), "a & b = c?\nnext #1")
  const second = withSelection(first, "other")
  assert.deepEqual(new URL(second).searchParams.getAll("selection"), ["other"])
  assert.equal(withSelection(second, " \n "), base)
})

test("a long selection is capped", () => {
  const url = new URL(withSelection(buildNoteUrl({ contentId, page }), "x".repeat(5000)))
  assert.equal(url.searchParams.get("selection")?.length, selectionLimit)
})

test("text that encodes to many bytes stays below the URL limit without broken characters", () => {
  for (const character of ["検", "🧠"]) {
    const href = withSelection(buildNoteUrl({ contentId, page }), character.repeat(selectionLimit))
    assert.ok(href.length <= urlLimit, `${href.length} characters`)
    const selection = new URL(href).searchParams.get("selection") ?? ""
    assert.ok(selection.length > 0)
    assert.equal(selection.replaceAll(character, ""), "")
  }
})

test("lessons and articles get a plain link that works without JavaScript", () => {
  for (const type of ["lesson", "article"]) {
    const html = renderFor({ type, id: contentId })
    assert.match(html, /^<a /)
    assert.match(
      html,
      /href="https:\/\/github\.com\/Howard-Starfield\/learning-inbox\/issues\/new\?/,
    )
    assert.ok(html.includes(`content_id=${contentId}`))
    assert.ok(html.includes(encodeURIComponent(page)))
    assert.match(html, /rel="noopener noreferrer"/)
    assert.match(html, /Private note/)
    assert.match(html, /opens GitHub in a new tab/)
  }
})

test("other pages and pages without a valid ID get no link", () => {
  for (const type of ["page", "category", "course", "question-bank", "learning-note", undefined]) {
    assert.equal(renderFor({ type, id: contentId }), "")
  }
  assert.equal(renderFor({ type: "lesson" }), "")
  assert.equal(renderFor({ type: "lesson", id: "not-an-id" }), "")
})
