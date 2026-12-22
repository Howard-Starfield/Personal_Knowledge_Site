/**
 * Read-only helper for the private Learning Inbox (ADR-0003).
 *
 * Reads notes through the owner's own `gh` login and validates each one into the version 1
 * envelope of docs/contracts/CONTENT_MODEL.md. It never changes labels, comments, or branches.
 * `list` prints no note text; only `show` prints one validated note, for processing.
 *
 * Usage: npm run inbox -- list | show <issue number>
 * Exit codes: 0 = printed, 1 = rejected note or failed lookup, 2 = usage error.
 */
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import YAML from "yaml"

const owner = "Howard-Starfield"
const inboxRepository = `${owner}/learning-inbox`
const siteRepository = `${owner}/Personal_Knowledge_Site`

export const issueLimit = 200
const pullRequestLimit = 1000

/** Field labels of docs/templates/learning-inbox/note.yml, in form order. */
export const formLabels = [
  "Page content ID",
  "Page URL",
  "Kind of note",
  "Your note",
  "Selected text",
] as const

type NoteKind = "question" | "quiz-candidate" | "correction" | "study-note" | "reminder"

export const kindByLabel: ReadonlyMap<string, NoteKind> = new Map<string, NoteKind>([
  ["Question", "question"],
  ["Explain this better", "question"],
  ["Quiz me more", "quiz-candidate"],
  ["Correction", "correction"],
  ["Study note", "study-note"],
  ["Reminder", "reminder"],
])

const processedLabels = ["in-study", "needs-answer", "done", "rejected"]

interface Issue {
  number: number
  state: string
  author: string | undefined
  labels: string[]
  createdAt: string
  body: string
  ownerComments: string[]
}

interface PullRequest {
  number: number
  state: string
  issueNumber: number
}

interface Envelope {
  schemaVersion: 1
  captureId: string
  contentId: string
  currentRoute?: string
  kind: NoteKind
  body: string
  selectedText?: string
  createdAt: string
  state: "ready"
}

type Evaluation =
  | { ok: true; envelope: Envelope; targetPath: string; openPullRequest?: number }
  | { ok: false; reason: string }

export interface InboxContext {
  contentRoot: string
  runGh: (args: readonly string[]) => string
  out: (line: string) => void
  err: (line: string) => void
}

class UsageError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function malformed(what: string): Error {
  return new Error(`gh returned an unexpected ${what}`)
}

function records(value: unknown, what: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw malformed(what)
  return value.map((entry: unknown) => {
    if (!isRecord(entry)) throw malformed(what)
    return entry
  })
}

function login(value: unknown): string | undefined {
  return isRecord(value) && typeof value.login === "string" ? value.login : undefined
}

function runJson(context: InboxContext, args: readonly string[]): unknown {
  const output = context.runGh(args)
  try {
    return JSON.parse(output)
  } catch {
    // The parser's own message quotes its input, which may hold note text.
    throw new Error("gh returned output that is not JSON")
  }
}

function parseIssue(value: unknown): Issue {
  if (!isRecord(value)) throw malformed("issue")
  const { number, state, createdAt, body } = value
  if (
    typeof number !== "number" ||
    !Number.isInteger(number) ||
    typeof state !== "string" ||
    typeof createdAt !== "string" ||
    Number.isNaN(Date.parse(createdAt)) ||
    typeof body !== "string"
  ) {
    throw malformed("issue")
  }
  const labels = records(value.labels, "issue label").map((label) => {
    if (typeof label.name !== "string") throw malformed("issue label")
    return label.name
  })
  // `gh issue list` is not asked for comments; only `show` needs them.
  const ownerComments = records(value.comments ?? [], "issue comment").flatMap((comment) =>
    login(comment.author) === owner && typeof comment.body === "string" ? [comment.body] : [],
  )
  return { number, state, author: login(value.author), labels, createdAt, body, ownerComments }
}

/** Pull requests into `study` from this repository's own `inbox/<issue number>-<slug>` branches. */
function readPullRequests(context: InboxContext): PullRequest[] {
  const found = records(
    runJson(context, [
      "pr",
      "list",
      "--repo",
      siteRepository,
      "--base",
      "study",
      "--state",
      "all",
      "--limit",
      String(pullRequestLimit),
      "--json",
      "number,state,headRefName,isCrossRepository",
    ]),
    "pull request",
  )
  if (found.length >= pullRequestLimit) {
    throw new Error(`Reached the limit of ${pullRequestLimit} pull requests; raise it first`)
  }
  return found.flatMap((entry) => {
    const { number, state, headRefName, isCrossRepository } = entry
    if (
      typeof number !== "number" ||
      typeof state !== "string" ||
      typeof headRefName !== "string" ||
      typeof isCrossRepository !== "boolean"
    ) {
      throw malformed("pull request")
    }
    const branch = /^inbox\/([1-9][0-9]*)-/.exec(headRefName)
    if (isCrossRepository || branch === null) return []
    return [{ number, state, issueNumber: Number(branch[1]) }]
  })
}

function collectPublishedPages(contentRoot: string): Map<string, string> {
  const pages = new Map<string, string>()
  const walk = (directory: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name)
      if (entry.isDirectory()) walk(target)
      else if (entry.isFile() && entry.name.endsWith(".md")) readPage(target)
    }
  }
  const readPage = (file: string): void => {
    const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(
      fs.readFileSync(file, "utf8"),
    )
    if (match === null) return
    const data: unknown = YAML.parse(match[1] ?? "")
    if (!isRecord(data) || data.publish !== true || typeof data.id !== "string") return
    const relative = path.relative(contentRoot, file).replaceAll(path.sep, "/")
    if (pages.has(data.id)) throw new Error(`Duplicate content ID in ${relative}`)
    pages.set(data.id, relative)
  }
  walk(contentRoot)
  return pages
}

export type ParsedForm = { ok: true; values: string[] } | { ok: false; reason: string }

/**
 * Split a submitted issue form into its answers. Every heading must appear exactly once and in
 * order, so text inside a note can never stand in for another field.
 */
export function parseForm(body: string): ParsedForm {
  const lines = body.replaceAll("\r\n", "\n").split("\n")
  const headings = lines.flatMap((line, index) => {
    const label = formLabels.find((candidate) => line.trimEnd() === `### ${candidate}`)
    return label === undefined ? [] : [{ label, index }]
  })
  const first = headings[0]
  if (
    first === undefined ||
    headings.length !== formLabels.length ||
    headings.some((heading, position) => heading.label !== formLabels[position]) ||
    lines.slice(0, first.index).some((line) => line.trim() !== "")
  ) {
    return { ok: false, reason: "body does not match the issue form" }
  }
  const values = headings.map((heading, position) => {
    const value = lines
      .slice(heading.index + 1, headings[position + 1]?.index)
      .join("\n")
      .trim()
    return value === "_No response_" ? "" : value
  })
  return { ok: true, values }
}

function evaluate(
  issue: Issue,
  pages: ReadonlyMap<string, string>,
  pullRequests: readonly PullRequest[],
): Evaluation {
  const reject = (reason: string): Evaluation => ({ ok: false, reason })

  if (issue.author !== owner) return reject("author is not the owner")
  if (issue.state !== "OPEN") return reject("issue is not open")
  if (!issue.labels.includes("ready")) return reject("not labelled ready")
  const conflict = issue.labels.find((label) => processedLabels.includes(label))
  if (conflict !== undefined) return reject(`also labelled ${conflict}`)

  const form = parseForm(issue.body)
  if (!form.ok) return reject(form.reason)
  const [contentId = "", page = "", kindLabel = "", note = "", selection = ""] = form.values
  const targetPath = pages.get(contentId)
  if (targetPath === undefined) return reject("content ID is not a published page")
  const kind = kindByLabel.get(kindLabel)
  if (kind === undefined) return reject("unsupported kind")
  if (note === "") return reject("note is empty")

  const related = pullRequests.filter((entry) => entry.issueNumber === issue.number)
  const merged = related.find((entry) => entry.state === "MERGED")
  if (merged !== undefined) {
    return reject(`pull request ${merged.number} is already merged into study`)
  }
  const open = related.find((entry) => entry.state === "OPEN")

  return {
    ok: true,
    envelope: {
      schemaVersion: 1,
      captureId: `learning-inbox#${issue.number}`,
      contentId,
      ...(page === "" ? {} : { currentRoute: page }),
      kind,
      body: note,
      ...(selection === "" ? {} : { selectedText: selection }),
      createdAt: issue.createdAt,
      state: "ready",
    },
    targetPath,
    ...(open === undefined ? {} : { openPullRequest: open.number }),
  }
}

const issueFields = "number,state,author,labels,createdAt,body"

function list(context: InboxContext): number {
  const issues = records(
    runJson(context, [
      "issue",
      "list",
      "--repo",
      inboxRepository,
      "--state",
      "open",
      "--label",
      "ready",
      "--limit",
      String(issueLimit),
      "--json",
      issueFields,
    ]),
    "issue list",
  ).map(parseIssue)
  if (issues.length >= issueLimit) {
    throw new Error(`Reached the limit of ${issueLimit} notes; process or relabel some first`)
  }
  if (issues.length === 0) {
    context.out("No open ready notes.")
    return 0
  }

  const pages = collectPublishedPages(context.contentRoot)
  const pullRequests = readPullRequests(context)
  for (const issue of issues.sort((left, right) => left.number - right.number)) {
    const result = evaluate(issue, pages, pullRequests)
    const columns = result.ok
      ? [
          "valid",
          result.envelope.kind,
          result.targetPath,
          ...(result.openPullRequest === undefined
            ? []
            : [`open pull request ${result.openPullRequest}`]),
        ]
      : ["rejected", result.reason]
    context.out([`#${issue.number}`, ...columns].join("  "))
  }
  return 0
}

function show(context: InboxContext, issueNumber: number): number {
  const issue = parseIssue(
    runJson(context, [
      "issue",
      "view",
      String(issueNumber),
      "--repo",
      inboxRepository,
      "--json",
      `${issueFields},comments`,
    ]),
  )
  const result = evaluate(
    issue,
    collectPublishedPages(context.contentRoot),
    readPullRequests(context),
  )
  if (!result.ok) {
    context.err(`#${issue.number} rejected: ${result.reason}`)
    return 1
  }
  const { ok: _ok, ...note } = result
  context.out(JSON.stringify({ ...note, comments: issue.ownerComments }, null, 2))
  return 0
}

function runGh(args: readonly string[]): string {
  return execFileSync("gh", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  })
}

const defaultContext: InboxContext = {
  contentRoot: path.resolve("content"),
  runGh,
  out: (line) => console.log(line),
  err: (line) => console.error(line),
}

export function main(args: readonly string[], context: InboxContext = defaultContext): number {
  try {
    const [command, argument] = args
    if (command === "list" && args.length === 1) return list(context)
    if (command === "show" && args.length === 2 && /^[1-9][0-9]{0,8}$/.test(argument ?? "")) {
      return show(context, Number(argument))
    }
    throw new UsageError("Expected `list` or `show <issue number>`")
  } catch (error) {
    if (!(error instanceof Error)) throw error
    if (error instanceof UsageError) {
      context.err(`${error.message}\nUsage: npm run inbox -- list | show <issue number>`)
      return 2
    }
    context.err(error.message)
    return 1
  }
}

function isEntryPoint(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  const self = path.resolve(fileURLToPath(import.meta.url))
  const invoked = path.resolve(entry)
  return process.platform === "win32"
    ? self.toLowerCase() === invoked.toLowerCase()
    : self === invoked
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2))
