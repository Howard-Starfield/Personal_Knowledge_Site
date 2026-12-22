import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import YAML from "yaml"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function readWorkflow(): Record<string, unknown> {
  const parsed: unknown = YAML.parse(fs.readFileSync(".github/workflows/ci.yaml", "utf8"))
  assert.ok(isRecord(parsed), "ci.yaml must be a mapping")
  return parsed
}

function readTriggers(): Record<string, unknown> {
  const triggers: unknown = readWorkflow().on
  assert.ok(isRecord(triggers), "ci.yaml must declare triggers under on:")
  return triggers
}

test("verify runs on pull requests into every branch, including study", () => {
  const triggers = readTriggers()
  assert.equal("pull_request" in triggers, true, "a pull_request trigger is required")
  const pullRequest: unknown = triggers.pull_request
  // null means no filter, so GitHub runs the workflow for pull requests into any base branch.
  if (pullRequest !== null) {
    assert.ok(isRecord(pullRequest), "pull_request must be empty or a mapping")
    assert.equal("branches" in pullRequest, false, "a branches filter could skip PRs into study")
    assert.equal(
      "branches-ignore" in pullRequest,
      false,
      "branches-ignore could skip PRs into study",
    )
  }
})

test("verify runs on pushes to v5 and study", () => {
  const push: unknown = readTriggers().push
  assert.ok(isRecord(push), "a push trigger mapping is required")
  assert.deepEqual(push.branches, ["v5", "study"])
})

test("the required status check job is named verify", () => {
  const jobs: unknown = readWorkflow().jobs
  assert.ok(isRecord(jobs), "jobs must be a mapping")
  const verify: unknown = jobs.verify
  assert.ok(isRecord(verify), "jobs.verify is required")
  assert.equal(verify.name, "verify")
})
