import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import {
  collectExistingIds,
  generateIds,
  main,
  maxCount,
  parseCount,
  UsageError,
  uuidV4,
} from "./new-id.ts"

const existingA = "11111111-1111-4111-8111-111111111111"
const freshB = "22222222-2222-4222-8222-222222222222"
const freshC = "33333333-3333-4333-8333-333333333333"
// Contains hex letters, so upper-casing it really changes the value.
const lettersD = "dddddddd-dddd-4ddd-addd-dddddddddddd"

function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fieldbook-new-id-"))
  for (const [relativePath, source] of Object.entries(files)) {
    const target = path.join(root, relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, source)
  }
  return root
}

function sequence(values: readonly string[]): () => string {
  let index = 0
  return () => {
    if (index >= values.length) throw new Error("sequence exhausted")
    const value = values[index]
    index += 1
    return value
  }
}

test("generates lower-case UUIDv4 values that match the validator pattern", () => {
  const ids = generateIds(25, new Set())
  assert.equal(ids.length, 25)
  assert.equal(new Set(ids).size, 25)
  for (const id of ids) assert.match(id, uuidV4)
})

test("parseCount defaults to one and accepts the documented range", () => {
  assert.equal(parseCount([]), 1)
  assert.equal(parseCount(["1"]), 1)
  assert.equal(parseCount([String(maxCount)]), maxCount)
})

test("parseCount rejects malformed and out-of-range counts", () => {
  const invalid = [["0"], ["51"], ["-1"], ["2.5"], ["abc"], [""], ["07"], ["1", "2"]]
  for (const args of invalid) {
    assert.throws(() => parseCount(args), UsageError, `expected ${JSON.stringify(args)} to fail`)
  }
})

test("skips an ID that already exists in content", () => {
  assert.deepEqual(generateIds(1, new Set([existingA]), sequence([existingA, freshB])), [freshB])
})

test("never returns the same ID twice in one batch", () => {
  assert.deepEqual(generateIds(2, new Set(), sequence([freshB, freshB, freshC])), [freshB, freshC])
})

test("rejects an ID source that returns an upper-case or non-v4 value", () => {
  assert.throws(
    () => generateIds(1, new Set(), () => lettersD.toUpperCase()),
    /not a lower-case UUIDv4/,
  )
  assert.throws(
    () => generateIds(1, new Set(), () => "22222222-2222-1222-8222-222222222222"),
    /not a lower-case UUIDv4/,
  )
})

test("fails instead of looping forever when every candidate collides", () => {
  assert.throws(
    () => generateIds(1, new Set([existingA]), () => existingA),
    /Could not produce 1 unused ID/,
  )
})

test("collects frontmatter, bank, and question IDs from Markdown files only", (t) => {
  const root = fixture({
    "topic/index.md": `---\nid: "${existingA}"\n---\n`,
    "course/question-banks/bank.md": `\`\`\`knowledge-question-bank\nquestions:\n  - id: "${lettersD.toUpperCase()}"\n\`\`\`\n`,
    "notes.txt": freshC,
  })
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  const ids = collectExistingIds(root)

  assert.equal(ids.has(existingA), true)
  assert.equal(ids.has(lettersD), true)
  assert.equal(ids.has(freshC), false)
})

test("fails closed when the content root is missing", () => {
  const missing = path.join(os.tmpdir(), "fieldbook-new-id-missing-root")
  assert.throws(() => collectExistingIds(missing), UsageError)
})

test("main prints one ID per line and returns 0", (t) => {
  const root = fixture({ "page.md": `---\nid: "${existingA}"\n---\n` })
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const log = t.mock.method(console, "log", () => {})

  assert.equal(main(["3"], root), 0)
  assert.equal(log.mock.callCount(), 3)
  for (const call of log.mock.calls) assert.match(String(call.arguments[0]), uuidV4)
})

test("main returns 2 and explains usage for an invalid count", (t) => {
  const root = fixture({ "page.md": `---\nid: "${existingA}"\n---\n` })
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const error = t.mock.method(console, "error", () => {})

  assert.equal(main(["0"], root), 2)
  assert.equal(error.mock.callCount(), 1)
  assert.match(String(error.mock.calls[0]?.arguments[0]), /Usage: npm run new-id \[count\]/)
})
