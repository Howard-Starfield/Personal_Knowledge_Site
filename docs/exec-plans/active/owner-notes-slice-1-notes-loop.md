# Execution Plan: ADR-0003 Slice 1 — Notes Loop

| Field           | Value                                                |
| --------------- | ---------------------------------------------------- |
| Status          | In progress                                          |
| Owner           | Product owner                                        |
| Created         | 2026-12-21                                           |
| Updated         | 2026-12-21                                           |
| Baseline commit | `3c02dfe` (`v5` with slice 0 merged)                 |
| Target branch   | `claude/owner-notes-slice-1`, pull request into `v5` |
| PR              | Not opened                                           |
| PRD phase       | Phase 3 — Owner Learning Inbox and agent compilation |
| Related ADRs    | ADR-0003 (accepted), ADR-0002                        |

## 1. Objective

1. Every published lesson and article shows a "Private note" link that opens the prefilled GitHub issue form in the private inbox repository. It works without JavaScript; with JavaScript it also carries the text selected in the article.
2. `npm run inbox -- list` lists open `ready` notes, says which are valid and why others are not, and never prints note text. `npm run inbox -- show <number>` prints one validated note for processing.
3. `/process-inbox` starts an owner-run batch that follows `docs/runbooks/LEARNING_INBOX_AGENT.md`.
4. The private inbox repository, its labels, the `study` branch and its required `verify` check exist.
5. Three real notes prove the loop: one quiz, one clarification, one `needs-answer`.

## 2. Non-goals

- Preview or production deploy changes and the promotion pull request (slice 2).
- Giscus and any change to `comments` values (slice 3).
- An in-site form, Cloudflare Access, D1, scheduled or event-triggered runs.
- Label changes, comments or merges performed by `scripts/inbox.ts`: it only reads.
- Any change to existing content.

## 3. Acceptance gates copied from the PRD and ADR-0003

- [x] `owner-note`: unit tests for field ids, encoding, the selection cap and the length limit; a no-JavaScript render; keyboard and accessible-name checks; one listener per page after repeated SPA navigation.
- [x] `scripts/inbox.ts`: fixtures for a valid note, a non-owner author, an unknown `content_id`, an unsupported `kind`, an empty note, a duplicate run of the same issue, and a `gh` failure.
- [ ] `/process-inbox`: a dry run on fixture issues, then an end-to-end run with three real notes. Evidence: pull-request links and label transitions.
- [ ] PRD Phase 3: owner-only write authorization; pending captures stay private; no browser-shipped credential.
- [ ] Every VERSION_MATRIX "Required commands" entry passes.

## 4. Instruction sources

| Scope/path         | Instruction file                        | Relevant rules                                                       |
| ------------------ | --------------------------------------- | -------------------------------------------------------------------- |
| Repository         | `AGENTS.md`                             | Plan first; strict TypeScript; lifecycle teardown; no note text logs |
| Content processing | `content/AGENTS.md`                     | Learning Inbox ingestion                                             |
| Agent run          | `docs/runbooks/LEARNING_INBOX_AGENT.md` | Batch procedure, labels, stop conditions                             |

## 5. Version and environment matrix

| Component          | Exact version/commit              | Source of truth      | Notes                                   |
| ------------------ | --------------------------------- | -------------------- | --------------------------------------- |
| Quartz             | `5.0.0`                           | `package.json`       | Not patched                             |
| Quartz plugins     | New local `plugins/owner-note`    | `quartz.config.yaml` | Same shape as `plugins/scroll-progress` |
| Node               | `v24.14.0`                        | `.node-version`      | —                                       |
| npm                | `11.9.0`                          | VERSION_MATRIX       | No dependency added                     |
| Wrangler           | `4.125.0`                         | VERSION_MATRIX       | Dry run only                            |
| Hono, D3/Pixi      | Not touched                       | —                    | —                                       |
| Compatibility date | `2026-08-22`                      | `wrangler.jsonc`     | Not changed                             |
| Test tools         | `node:test` via tsx; yaml `2.9.0` | `package-lock.json`  | —                                       |

## 6. Official source verification

| Claim/assumption                                                                 | Official URL                                                                                                                                                 | Verified date | Installed source file/symbol                       | Finding                                                                                   |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A form field's `id` is its URL prefill key                                       | https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/syntax-for-githubs-form-schema (Context7 `/github/docs`) | 2026-12-21    | —                                                  | Confirmed                                                                                 |
| `template` works in the URL; no permission gives `404`; an over-long URL `414`   | https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue (Context7 `/github/docs`)                                    | 2026-12-21    | —                                                  | Confirmed; the length limit is not published                                              |
| A submitted form becomes `### <label>`, a blank line, then the value             | —                                                                                                                                                            | 2026-12-21    | `gh issue list --json body` on a public form issue | Confirmed on a real issue. `_No response_` for an empty field is still to prove in Step 5 |
| `gh issue list/view` and `gh pr list` expose the JSON fields used                | `gh issue list --help`, `gh pr list --help`                                                                                                                  | 2026-12-21    | gh CLI                                             | Confirmed                                                                                 |
| The SPA router ignores other-origin links and runs `addCleanup` before each swap | —                                                                                                                                                            | 2026-12-21    | `quartz/components/scripts/spa.inline.ts`          | Confirmed                                                                                 |
| `disable-model-invocation: true` keeps a skill owner-started                     | Claude Code CHANGELOG 2.1.110 (Context7 `/anthropics/claude-code`)                                                                                           | 2026-12-21    | —                                                  | Confirmed; the skill stays callable as `/process-inbox`                                   |

## 7. Repository reconnaissance

### Current behavior reproduced

`Howard-Starfield/learning-inbox` does not exist. The site repository is public, has auto-merge off and has no `study` branch. `v5` has no required checks.

### Relevant code map

| Area             | File/symbol                                           | Current responsibility          | Expected change                         |
| ---------------- | ----------------------------------------------------- | ------------------------------- | --------------------------------------- |
| After-body slot  | `quartz.config.yaml`, `plugins/chapter-navigation`    | Pinned previous/next bar        | `owner-note` renders before it, in flow |
| Client lifecycle | `plugins/scroll-progress/scroll-progress.ts`          | `nav` plus `addCleanup` pattern | Reused                                  |
| Site paths       | `plugins/chapter-navigation/src/nav.ts` `pathForSlug` | Slug to site path               | Imported                                |
| CLI pattern      | `scripts/new-id.ts`                                   | `main` returning exit codes     | Reused                                  |

### Existing tests and fixtures

Nothing covers note links or inbox parsing.

## 8. Contracts and invariants

- [ ] IDs remain immutable; the page's frontmatter `id` is the only identity sent. The URL is display context.
- [ ] The note link is generated UI and never becomes a graph edge.
- [ ] Markdown remains canonical public content. No D1, no Access.
- [ ] No secret or private data enters static output or logs. `list` prints no note text; rejection reasons never quote it.
- [ ] The issue author must be `Howard-Starfield`; everything else fails closed.
- [ ] The form's labels and field ids are pinned to the parser by a test over `docs/templates/learning-inbox/note.yml`, the source for the copy in the inbox repository.

## 9. Proposed design

`plugins/owner-note` renders one anchor at build time from the page's `type` and `id`. The client script rebuilds its URL on `pointerdown`, because pressing a link clears the selection before `click`, and on keyboard activation. Only a selection wholly inside `<article>` is sent. It is capped at 1,500 characters and shortened further while the encoded URL exceeds 7,500 characters.

`scripts/inbox.ts` shells out to `gh` without a shell, narrows every field from `unknown`, and parses the form strictly: each heading exactly once, in order. A note that itself contains one of the headings is ambiguous and is rejected. It also reads `inbox/<number>-*` pull requests into `study` from the site repository, ignoring forks: an open one is reported for reuse, a merged one marks a duplicate run.

### Alternatives considered

| Alternative                                  | Benefit             | Problem                                                         | Decision |
| -------------------------------------------- | ------------------- | --------------------------------------------------------------- | -------- |
| Let the agent read issues with `gh` directly | No code             | Author and ID checks would rest on prose                        | Rejected |
| Have the helper change labels and merge      | Fewer steps         | Puts write authority in a script before the loop is proven      | Rejected |
| Hide the link from visitors                  | Cleaner public page | Needs a login or a client-side flag; ADR-0003 accepts the `404` | Rejected |
| `.claude/commands/process-inbox.md`          | Older format        | A skill can block model invocation, keeping runs owner-started  | Rejected |

No new ADR is required.

## 10. Data and schema changes

- Static output: one link per published lesson and article. Envelope version 1 is unchanged.
- D1, API and media: not applicable.

## 11. File touch plan

| Order | File/path                                   | Change                      | Reason             | Risk                           |
| ----: | ------------------------------------------- | --------------------------- | ------------------ | ------------------------------ |
|     1 | `plugins/owner-note/**`                     | Create                      | Note link          | Low                            |
|     2 | `quartz.config.yaml`                        | Enable the plugin           | Note link          | Link is dead until Step 4 runs |
|     3 | `scripts/inbox.ts`, `scripts/inbox.test.ts` | Create                      | Note validation    | Low                            |
|     4 | `package.json`                              | Add `inbox` script          | `npm run inbox`    | Low                            |
|     5 | `docs/templates/learning-inbox/note.yml`    | Create                      | Issue form source  | Low                            |
|     6 | `.claude/skills/process-inbox/SKILL.md`     | Create                      | Owner entry point  | Low                            |
|     7 | `docs/runbooks/LEARNING_INBOX_AGENT.md`     | Cite the helper and command | Keep rules in sync | Low                            |

## 12. Incremental implementation steps

### Step 1 — Note link (test-first)

- Change: files 1 and 2. Verification: unit tests, real build, browser check. Rollback: disable the plugin.

### Step 2 — Inbox helper (test-first)

- Change: files 3 to 5. Verification: fixture tests. Rollback: remove the script.

### Step 3 — Owner command and runbook

- Change: files 6 and 7. Verification: Prettier; the runbook and skill agree.

### Step 4 — GitHub setup (needs the owner's go-ahead)

- Create the private repository `Howard-Starfield/learning-inbox` with the form at `.github/ISSUE_TEMPLATE/note.yml`.
- Create the labels `ready`, `in-study`, `needs-answer`, `done` and `rejected`. The form's default label applies only if the label exists.
- Create `study` from `v5` and require the `verify` check on it.
- Do this **before** merging the pull request, so the public link never points at a missing form.

### Step 5 — End-to-end proof (needs three real owner notes)

- Pick a pilot course whose question banks pass `npm run check:questions`.
- Run `/process-inbox` on the three notes and record the pull requests and label transitions here.

## 13. Test plan

| Area         | Covered cases                                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Note URL     | Field ids match the form; encoding; empty selection; 1,500 cap; URL limit with non-Latin text; no split surrogate pairs; re-applying replaces the value  |
| Note link    | Renders for lesson and article; absent for other types and for a missing or malformed ID; accessible name; plain `href` without JavaScript               |
| Inbox helper | Every fixture in section 3; CRLF bodies; conflicting labels; closed issue; repeated heading; malformed `gh` output; result limit; no note text in `list` |
| Build        | VERSION_MATRIX "Required commands"                                                                                                                       |
| Browser      | Link visible beside the pinned bar on desktop and mobile; keyboard focus; selection carried; one listener after repeated navigation                      |
| Security     | Built pages contain no token; visitors get GitHub's `404`                                                                                                |

Performance: the helper reads each content file once per run, never during a build or navigation.

## 14. Migration and compatibility

No content or data migration, and no ID changes. Deployment order: Step 4, then merge. Visitors see one extra link that leads to a GitHub `404`, as ADR-0003 accepts.

## 15. Deployment plan

No new secret, binding or deploy step. Production approval is the owner's merge into `v5`.

## 16. Rollback and recovery

- Link: disable `owner-note` in `quartz.config.yaml`.
- Loop: stop running `/process-inbox`; open notes stay `ready`.
- Nothing here deletes notes, branches or history.

## 17. Risks, unknowns, and stop conditions

| Risk/unknown                               | Impact                         | How it will be resolved                                                  | Stop condition?  |
| ------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------ | ---------------- |
| Merged before Step 4                       | The owner's link gives a `404` | Step 4 first                                                             | Yes, for merging |
| GitHub's URL limit is unpublished          | `414` on a long selection      | Conservative 7,500 limit; prove with a long note in Step 5               | No               |
| `_No response_` differs for an empty field | A placeholder kept as text     | Prove in Step 5                                                          | No               |
| The agent and owner share one GitHub login | Issue comments look the same   | The helper returns comments as untrusted context, never as authorization | No               |
| `study` cannot require `verify`            | Self-merge is not gated        | The runbook stops the whole run                                          | Yes, for Step 5  |

## 18. Adversarial review

1. Generated navigation as a graph edge? No; the link is component output, not Markdown.
2. Could a move break notes? No; notes carry the immutable ID.
3. Unpublished content exposed? No.
4. Cross-principal access? The inbox repository is private; other authors are rejected.
5. Client identity trusted? No; the author comes from GitHub.
6. Unverified API? Two behaviours are left to Step 5 and listed in section 17.
7. Does failure break reading? No; without the script it is a plain link.
8. D1? None.
9. Rollback preserves data? Yes.
10. Link, tag and folder semantics unchanged? Yes.

## 19. Completion evidence

Steps 1–4 are complete. Step 5 is not started: it needs this change on `v5` and `study`, and three real notes.

Step 4, approved by the owner in chat on 2026-12-21:

- `Howard-Starfield/learning-inbox` is private with issues enabled. A signed-out request to its form returns `404`.
- Its form is byte-identical to `docs/templates/learning-inbox/note.yml` (blob `c444f69`), and the five labels exist beside GitHub's defaults.
- `study` was created from `v5` at `3c02dfe`. It requires `verify`, also for administrators because the agent uses the owner's login, and refuses force-pushes and deletion. `v5` was not changed.
- `npm run inbox -- list` against the real repository prints "No open ready notes."

| Check                           | Result                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| New tests before implementation | Failed: both modules were missing                                                                                          |
| `npm test`                      | 314 pass, 0 fail (30 new)                                                                                                  |
| `tsc --noEmit`, Prettier        | Clean                                                                                                                      |
| `npm run validate:content`      | 447 entities, 447 unique IDs                                                                                               |
| `npx quartz build`              | 1183 files emitted                                                                                                         |
| `npm run validate:graph`        | 447 pages, 394 tags, 2546 relationships: unchanged from slice 0, so the link added no edge                                 |
| `npx wrangler deploy --dry-run` | Passed                                                                                                                     |
| `check-held-courses`            | Clean                                                                                                                      |
| `npm run inbox -- list`         | Exits 1 with GitHub's "could not resolve" message while the repository does not exist                                      |
| No JavaScript                   | The complete `href` is in the built HTML                                                                                   |
| Browser: selection              | Carried on pointer and keyboard activation, capped at 1,500, ignored outside the article, cleared when nothing is selected |
| Browser: SPA navigation         | Six navigations: six listeners added, six removed, one active; the link always names the current page                      |
| Browser: keyboard               | Reached with Tab, visible focus ring, accessible name "Private note (opens GitHub in a new tab)"                           |
| Browser: layout                 | Clear of the pinned bar on desktop and at 375 px, light and dark; no console errors                                        |

Selection and SPA checks used scripted events in a real browser. A real phone's text selection is not tested.

### Deviations from plan

None.

## 20. Final acceptance checklist

- [ ] Objective achieved.
- [ ] Non-goals not implemented accidentally.
- [ ] All acceptance gates pass.
- [ ] Contracts/docs updated.
- [ ] Tests/evidence attached.
- [ ] Security/privacy review complete.
- [ ] Rollback documented.
- [ ] Known limitations documented.
- [ ] Plan completion log updated.

## 21. Completion log

| Date       | Commit      | Work completed          | Evidence      | Remaining     |
| ---------- | ----------- | ----------------------- | ------------- | ------------- |
| 2026-12-21 | This branch | Plan written; Steps 1–3 | Sections 6–19 | Steps 4 and 5 |
| 2026-12-21 | This branch | Step 4                  | Section 19    | Step 5        |
