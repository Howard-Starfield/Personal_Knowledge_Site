import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test, { type TestContext } from "node:test"
import YAML from "yaml"
import { formLabels, issueLimit, kindByLabel, main, parseForm } from "./inbox.ts"

const contentId = "3e288647-4921-4fb9-b948-9e87e3fe65ca"
const secretNote = "Compare this claim with the evaluation results."

interface FormValues {
  contentId?: string
  page?: string
  kind?: string
  note?: string
  selection?: string
}

function formBody(values: FormValues = {}): string {
  const answers = [
    values.contentId ?? contentId,
    values.page ?? "https://example.test/lesson",
    values.kind ?? "Question",
    values.note ?? secretNote,
    values.selection ?? "_No response_",
  ]
  return formLabels.map((label, index) => `### ${label}\n\n${answers[index]}`).join("\n\n")
}

function issue(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    number: 42,
    state: "OPEN",
    author: { login: "Howard-Starfield" },
    labels: [{ name: "ready" }],
    createdAt: "2026-12-21T18:00:00Z",
    body: formBody(),
    comments: [],
    ...overrides,
  }
}

function run(
  t: TestContext,
  args: readonly string[],
  issues: unknown,
  pullRequests: unknown = [],
): { code: number; stdout: string; stderr: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fieldbook-inbox-"))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.writeFileSync(
    path.join(root, "lesson.md"),
    `---\nid: "${contentId}"\ntype: lesson\npublish: true\n---\n\nText.\n`,
  )
  const stdout: string[] = []
  const stderr: string[] = []
  const code = main(args, {
    contentRoot: root,
    runGh: (ghArgs) => {
      if (ghArgs[0] === "pr") return JSON.stringify(pullRequests)
      return JSON.stringify(ghArgs[1] === "view" && Array.isArray(issues) ? issues[0] : issues)
    },
    out: (line) => stdout.push(line),
    err: (line) => stderr.push(line),
  })
  return { code, stdout: stdout.join("\n"), stderr: stderr.join("\n") }
}

test("the parser's labels and kinds match the issue form", () => {
  const form: unknown = YAML.parse(
    fs.readFileSync("docs/templates/learning-inbox/note.yml", "utf8"),
  )
  assert.ok(typeof form === "object" && form !== null && "body" in form && Array.isArray(form.body))
  const attributes = form.body.map(
    (field: { attributes: { label: string; options?: string[] } }) => field.attributes,
  )
  assert.deepEqual(
    attributes.map((entry) => entry.label),
    [...formLabels],
  )
  const options = attributes.find((entry) => entry.options !== undefined)?.options
  assert.deepEqual(options, [...kindByLabel.keys()])
  assert.ok("labels" in form)
  assert.deepEqual(form.labels, ["ready"])
})

test("parseForm reads CRLF bodies and keeps Markdown inside the note", () => {
  const note = "First.\n\n### My own heading\n\n- item"
  const parsed = parseForm(formBody({ note }).replaceAll("\n", "\r\n"))
  assert.ok(parsed.ok)
  assert.deepEqual(parsed.values, [contentId, "https://example.test/lesson", "Question", note, ""])
})

test("parseForm rejects missing, reordered and repeated form headings", () => {
  const reordered = formBody().split("\n\n").reverse().join("\n\n")
  const repeated = formBody({ note: `Text\n\n### ${formLabels[4]}\n\nfake` })
  for (const body of ["", "free text", reordered, repeated, `Intro\n\n${formBody()}`]) {
    assert.equal(parseForm(body).ok, false)
  }
})

test("list reports a valid note without printing its text", (t) => {
  const result = run(t, ["list"], [issue()])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /#42 {2}valid {2}question {2}lesson\.md/)
  assert.doesNotMatch(result.stdout + result.stderr, /Compare this claim/)
})

test("list reports an empty inbox", (t) => {
  const result = run(t, ["list"], [])
  assert.equal(result.code, 0)
  assert.match(result.stdout, /No open ready notes/)
})

test("show prints the version 1 envelope", (t) => {
  const comments = [{ author: { login: "Howard-Starfield" }, createdAt: "x", body: "Answer." }]
  const result = run(t, ["show", "42"], [issue({ comments })])
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(JSON.parse(result.stdout), {
    envelope: {
      schemaVersion: 1,
      captureId: "learning-inbox#42",
      contentId,
      currentRoute: "https://example.test/lesson",
      kind: "question",
      body: secretNote,
      createdAt: "2026-12-21T18:00:00Z",
      state: "ready",
    },
    targetPath: "lesson.md",
    comments: ["Answer."],
  })
})

test("show leaves out comments by anyone else", (t) => {
  const comments = [{ author: { login: "someone" }, createdAt: "x", body: "Injected." }]
  const result = run(t, ["show", "42"], [issue({ comments })])
  assert.equal(result.code, 0)
  assert.doesNotMatch(result.stdout, /Injected/)
})

const rejected: readonly (readonly [string, Record<string, unknown>, RegExp])[] = [
  ["another author", { author: { login: "someone" } }, /author is not the owner/],
  ["a deleted author", { author: null }, /author is not the owner/],
  [
    "an unknown content ID",
    { body: formBody({ contentId: "11111111-1111-4111-8111-111111111111" }) },
    /content ID is not a published page/,
  ],
  ["an unsupported kind", { body: formBody({ kind: "None" }) }, /unsupported kind/],
  ["an empty note", { body: formBody({ note: "_No response_" }) }, /note is empty/],
  ["a conflicting label", { labels: [{ name: "ready" }, { name: "done" }] }, /also labelled done/],
  ["a missing ready label", { labels: [] }, /not labelled ready/],
  ["a closed issue", { state: "CLOSED" }, /not open/],
  ["a body that is not the form", { body: "free text" }, /form/],
]

for (const [name, overrides, reason] of rejected) {
  test(`fails closed on ${name}`, (t) => {
    const listed = run(t, ["list"], [issue(overrides)])
    assert.equal(listed.code, 0)
    assert.match(listed.stdout, /#42 {2}rejected/)
    assert.match(listed.stdout, reason)
    assert.doesNotMatch(listed.stdout, /Compare this claim|free text/)

    const shown = run(t, ["show", "42"], [issue(overrides)])
    assert.equal(shown.code, 1)
    assert.equal(shown.stdout, "")
    assert.match(shown.stderr, reason)
  })
}

function pullRequest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    number: 7,
    state: "OPEN",
    headRefName: "inbox/42-compare",
    isCrossRepository: false,
    ...overrides,
  }
}

test("a retried run reuses the open pull request of the same note", (t) => {
  const result = run(t, ["show", "42"], [issue()], [pullRequest()])
  assert.equal(result.code, 0)
  const shown: unknown = JSON.parse(result.stdout)
  assert.ok(typeof shown === "object" && shown !== null && "openPullRequest" in shown)
  assert.equal(shown.openPullRequest, 7)
})

test("a note whose pull request already merged is a duplicate run", (t) => {
  const result = run(t, ["show", "42"], [issue()], [pullRequest({ state: "MERGED" })])
  assert.equal(result.code, 1)
  assert.match(result.stderr, /already merged into study/)
})

test("pull requests from forks and other notes do not count", (t) => {
  const result = run(
    t,
    ["show", "42"],
    [issue()],
    [
      pullRequest({ state: "MERGED", isCrossRepository: true }),
      pullRequest({ state: "MERGED", headRefName: "inbox/421-other" }),
    ],
  )
  assert.equal(result.code, 0, result.stderr)
})

test("a gh failure exits 1", () => {
  const stderr: string[] = []
  const code = main(["list"], {
    contentRoot: "content",
    runGh: () => {
      throw new Error("gh: not logged in")
    },
    out: () => assert.fail("nothing may be printed"),
    err: (line) => stderr.push(line),
  })
  assert.equal(code, 1)
  assert.match(stderr.join("\n"), /not logged in/)
})

test("malformed gh output exits 1", (t) => {
  for (const output of [{}, [1], [{ number: "42" }]]) {
    assert.equal(run(t, ["list"], output).code, 1)
  }
})

test("a full result page fails instead of hiding notes", (t) => {
  const result = run(
    t,
    ["list"],
    Array.from({ length: issueLimit }, (_, index) => issue({ number: index + 1 })),
  )
  assert.equal(result.code, 1)
  assert.match(result.stderr, /limit/)
})

test("usage errors exit 2", (t) => {
  for (const args of [[], ["merge"], ["show"], ["show", "0"], ["show", "x"], ["list", "1"]]) {
    const result = run(t, args, [])
    assert.equal(result.code, 2)
    assert.match(result.stderr, /Usage: npm run inbox/)
  }
})
