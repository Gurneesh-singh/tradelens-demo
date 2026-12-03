# TradeLens Codex Onboarding Prompt Template

Copy the prompt below into a future local or Codex Cloud task and replace every angle-bracket placeholder. Remove placeholder lines that do not apply; do not insert secrets or private broker data.

```text
You are working on TradeLens.

Task I want completed:
<TASK>

Desired outcome:
<DESIRED_OUTCOME>

Relevant feature or folder:
<RELEVANT_FEATURE_OR_FOLDER>

Constraints:
<CONSTRAINTS>

Changes that are allowed:
<ALLOWED_CHANGES>

Changes that are not allowed:
<DISALLOWED_CHANGES>

Required verification:
<REQUIRED_VERIFICATION>

Working mode:
<IMPLEMENT_IMMEDIATELY_OR_FIRST_PROVIDE_A_NO_CODE_PLAN>

Git delivery:
- Commit and push: <YES_OR_NO>
- Target branch or pull-request preference: <TARGET_BRANCH_OR_PR_PREFERENCE>

Before doing material work:

1. Confirm that you are in the correct TradeLens repository. Do not assume a folder with a similar name is current. Report the repository root, current branch, remote, and whether the worktree is clean.
2. Read the root `AGENTS.md` and every applicable nested `AGENTS.md` file completely.
3. Read `PROJECT.md`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md`.
4. Inspect the current Git status before changing anything. Preserve unrelated changes and all user-owned work.
5. Briefly summarize your understanding of the relevant architecture, current behaviour, safety constraints, and the specific files likely involved.
6. Inspect the relevant source, migrations, and tests. Do not implement from assumptions or from documentation alone when the code can be checked.

While working:

7. Follow TradeLens authentication and ownership rules: authenticate private server operations, scope reads/writes through the signed-in user's accounts, and never trust client-supplied owner IDs.
8. Follow financial-correctness rules: use integer paise, keep unknown values unknown, use deterministic broker parsing, preserve legitimate identical lots, and do not invent prices, times, charges, exchanges, P&L, lot sizes, or broker identities.
9. Follow journal rules: keep draft and confirmed evidence distinct, retain explicit skipped answers, require review and explicit confirmation before treating a journal as complete, and never let AI or voice output write directly to the database.
10. Discuss any material schema, financial, security, or workflow change first if the working mode requests a no-code plan or project rules require approval.
11. Implement the smallest coherent change. Use checked-in migrations for persistent schema changes and transactions for multi-row financial or journal writes.
12. Update focused tests and the complete regression suite as required. Update `PROJECT.md`, `docs/project-comprehensive-report.md`, and `docs/engineering-change-log.md` when behaviour, architecture, setup, risks, or verification materially changes. Keep `AGENTS.md` concise and update it only for durable working rules.
13. Do not add secrets, credentials, `.env` files, local databases, backups, logs, personal broker reports, temporary files, dependency folders, or build outputs to Git.

Before committing or handing off:

14. Run the required checks from `apps/web` using the repository's established commands. At minimum for application changes: ESLint, standalone TypeScript checking, relevant focused tests, the full Vitest suite, and a production build. If the known Next.js security reminder stops the first build, retry only as documented; do not perform the framework upgrade unless it is the approved task.
15. Inspect Git status, the complete diff, and the exact staged file list. Confirm that documentation matches the implemented code and that no unexpected concurrent edits appeared.
16. Fetch the latest remote state before pushing. If the remote advanced, integrate it safely and preserve both local and remote work. Do not force-push, reset, or discard changes. Use an isolated worktree if integration would otherwise interfere with active files.
17. Commit and push only if requested above. Use the requested target branch/PR strategy; if that strategy is unsafe, use a separate branch and explain the exact next step.
18. After pushing, verify that the intended commit exists on the remote and that the local branch is synchronized with its upstream.

Final response requirements:

- Summarize the completed result.
- List documentation created or updated.
- Report every verification command and result honestly.
- Report the commit hash, push status, remote branch, and PR status if applicable.
- State remaining limitations, risks, and sensible next steps.
- State whether any local changes remain uncommitted.
- Do not claim completion unless implementation, documentation, verification, commit, and push have actually succeeded to the extent requested.
```
