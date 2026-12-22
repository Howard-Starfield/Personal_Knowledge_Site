/**
 * Sanctioned creation helper for immutable content, question-bank, quiz, and question IDs.
 *
 * Prints fresh lower-case UUIDv4 values, one per line, that appear nowhere in the content tree.
 * It never edits files: the author pastes each ID exactly once into new frontmatter or a new
 * question definition. See ADR-0003 and docs/contracts/CONTENT_MODEL.md.
 *
 * Usage: npm run new-id [count]   (count: whole number from 1 to 50; default 1)
 * Exit codes: 0 = printed, 1 = could not produce IDs, 2 = usage error.
 */
import { randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

/** Same pattern as `uuidV4` in scripts/validate-content.mjs and the quiz schema. */
export const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const uuidV4Anywhere = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi

export const maxCount = 50

/** A problem with the invocation or its inputs; `main` maps it to exit code 2. */
export class UsageError extends Error {}

export type IdSource = () => string

export function parseCount(args: readonly string[]): number {
  if (args.length === 0) return 1
  if (args.length > 1) {
    throw new UsageError(`Expected at most one argument, received ${args.length}`)
  }
  const raw = args[0]
  if (raw === undefined || !/^[1-9][0-9]*$/.test(raw) || Number(raw) > maxCount) {
    throw new UsageError(`Count must be a whole number from 1 to ${maxCount}; received "${raw}"`)
  }
  return Number(raw)
}

function collectMarkdownFiles(directory: string, files: string[]): void {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) collectMarkdownFiles(target, files)
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push(target)
  }
}

/** Every UUIDv4-shaped token in Markdown: frontmatter IDs plus bank, quiz, and question IDs. */
export function collectExistingIds(contentRoot: string): Set<string> {
  if (!fs.existsSync(contentRoot) || !fs.statSync(contentRoot).isDirectory()) {
    throw new UsageError(`Content root does not exist or is not a directory: ${contentRoot}`)
  }
  const files: string[] = []
  collectMarkdownFiles(contentRoot, files)
  const ids = new Set<string>()
  for (const file of files) {
    for (const match of fs.readFileSync(file, "utf8").matchAll(uuidV4Anywhere)) {
      ids.add(match[0].toLowerCase())
    }
  }
  return ids
}

export function generateIds(
  count: number,
  existing: ReadonlySet<string>,
  source: IdSource = randomUUID,
): string[] {
  const taken = new Set(existing)
  const fresh: string[] = []
  const maxAttempts = count * 20
  for (let attempt = 0; fresh.length < count; attempt++) {
    if (attempt >= maxAttempts) {
      throw new Error(`Could not produce ${count} unused ID(s) in ${maxAttempts} attempts`)
    }
    const candidate = source()
    if (!uuidV4.test(candidate)) {
      throw new Error(`ID source returned a value that is not a lower-case UUIDv4: "${candidate}"`)
    }
    if (taken.has(candidate)) continue
    taken.add(candidate)
    fresh.push(candidate)
  }
  return fresh
}

export function main(
  args: readonly string[],
  contentRoot: string = path.resolve("content"),
): number {
  try {
    const count = parseCount(args)
    const existing = collectExistingIds(contentRoot)
    for (const id of generateIds(count, existing)) console.log(id)
    return 0
  } catch (error) {
    if (error instanceof UsageError) {
      console.error(`${error.message}\nUsage: npm run new-id [count]`)
      return 2
    }
    if (error instanceof Error) {
      console.error(error.message)
      return 1
    }
    throw error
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
