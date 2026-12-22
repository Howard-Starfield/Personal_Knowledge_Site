import fs from "node:fs"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"
import { h } from "preact"
import type {
  QuartzComponent,
  QuartzComponentConstructor,
  QuartzComponentProps,
} from "@quartz-community/types"
import { pathForSlug } from "../../chapter-navigation/src/nav.ts"
import { buildNoteUrl } from "../src/note-url.ts"

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const notedTypes: ReadonlySet<unknown> = new Set(["lesson", "article"])

const styles = fs.readFileSync(new URL("../owner-note.css", import.meta.url), "utf8")
const clientBuild = buildSync({
  entryPoints: [fileURLToPath(new URL("../owner-note.ts", import.meta.url))],
  bundle: true,
  format: "iife",
  minify: true,
  platform: "browser",
  target: "es2022",
  write: false,
})
const clientOutput = clientBuild.outputFiles.at(0)
if (!clientOutput) throw new Error("Owner note client bundle produced no output")
const clientScript = clientOutput.text

const OwnerNoteComponent: QuartzComponent = (props?: QuartzComponentProps) => {
  const frontmatter: unknown = props?.fileData.frontmatter
  if (typeof frontmatter !== "object" || frontmatter === null) return null
  const contentId: unknown = Reflect.get(frontmatter, "id")
  if (!notedTypes.has(Reflect.get(frontmatter, "type"))) return null
  if (typeof contentId !== "string" || !uuidV4.test(contentId)) return null

  const slug: unknown = props?.fileData.slug
  const baseUrl: unknown = props?.cfg.baseUrl
  const page =
    typeof slug === "string" && typeof baseUrl === "string"
      ? `https://${baseUrl}${pathForSlug(slug)}`
      : undefined

  return h(
    "a",
    {
      class: "owner-note",
      "data-owner-note": "true",
      href: buildNoteUrl({ contentId, page }),
      target: "_blank",
      rel: "noopener noreferrer",
    },
    "Private note",
    h("span", { class: "owner-note__hint" }, " (opens GitHub in a new tab)"),
  )
}

OwnerNoteComponent.css = styles
OwnerNoteComponent.afterDOMLoaded = clientScript

export const OwnerNote: QuartzComponentConstructor = () => OwnerNoteComponent

export default OwnerNote
