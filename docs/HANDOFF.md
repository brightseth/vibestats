# PARKED: 31 December 2026

The site stays up. Nothing was deleted or switched off, and nobody is working on it. Agents: do not
take goals from `AUTONOMOUS-BACKLOG.md` until Seth says to pick this up again.

**Why:** few people used it. It also promised a year, but `/insights` reads the chats Claude Code
still has, which is about 30 days by default. Peter Yang's /wrapped (https://github.com/petergyang/wrapped)
covers the full year and more tools.

**Last change:** the homepage says "your last month" and links to /wrapped. Public listing and
matching are now opt-in, in the page and on the server.

**To pick it up:**
- Work from `feat/wave-1-identity`, not `main`. `main` is far behind.
- Deploys are manual: `vercel --prod --yes` for the Vercel project `vibestats`. Use a clean checkout;
  `.vercelignore` does not cover the gitignored folders.
- Ask first whether anyone wants matching. It needs more than one person to be useful.

**Way back from the last change:** the version before it is commit `6207f50`, deployment
`dpl_JADuDHuTin3mh7s9KrXdk9oZEZas`. To restore it:
`vercel rollback vibestats-5co0ijskn-lets-vibe.vercel.app`

---

# Session Handoff → Fable 5

Read this first. Written by an Opus 4.8 session (2026-06-08/09) for the next session
(ideally Fable 5 / Mythos-class). Everything below is committed; nothing depends on the
prior session's chat memory.

## Where things stand
- **Branch:** `feat/wave-1-identity` (NOT merged to main; prod deploys from this branch via
  manual `vercel --prod`, not git-auto). All work committed + pushed. Live on vibestats.io.
- **The arc this session:** flywheel diagnosis → keystone (compare-intent landing renders
  real card + instant in-browser pairing) → killed the fake "top X%" percentile → depth
  layer ("How you build", counts-only facet signals, allowlist privacy boundary, codex-
  hardened) → shareable pairing artifact → funnel instrumentation → autonomous /loop that
  shipped G1–G3.
- **Key docs:** `FLYWHEEL-REVIEW.md` (diagnosis), `IMPLEMENTATION-PLAN-TOP3.md`,
  `AUTONOMOUS-BACKLOG.md` (goals + log + Deferred), `LAUNCH-BATCH.md` (outreach), this file.

## Done & live
- G1 — primary-share leak fixed (logged-in reveals share `?compareTo=<handle>`; anon unchanged). `96226d0`
- G2 — "How you build" leads with a one-line receipt. `a3d0090`
- G3 — owner-only funnel page at **/scoreboard** (gate: `requireUser` + `VIBESTATS_OWNER_HANDLES`, default `brightseth`). `58d3931`
- Funnel instrumentation: `/api/event` → `funnel_events`; `npm run traffic:launch` prints the compare-intent funnel.

## Deferred — CLOSED 2026-06-09 by the Fable session (rubric + independent grader)
Both items were deferred only because the prior session self-judged with no independent
verifier. Closed using the verifier pattern (rubric → implement → independent grader
sub-agent re-executes evidence in a fresh context → VERDICT: SATISFIED):
- **G2a** ✅ — facet_signals now survive CLI→browser→server; browser-claimed profiles keep
  "How you build." Harness: `scripts/verify-g2a-roundtrip.mjs` (real CLI encoder, real
  headless claim click, network intercept, real server sanitize; negative + legacy cases).
- **G3 owner-view** ✅ — machine-verified with a real signed session token against the real
  handler + live DB: owner 200 with live funnel, non-owner 404, anon 401. Harness:
  `scripts/verify-g3-owner.mjs`. Rubric: `docs/rubrics/G2A-G3-RUBRIC.md`. Commit 0a6e200.

## Pending HUMAN actions (only Seth can do — not lost)
1. **Funnel smoke test:** open `https://vibestats.io/?compareTo=brightseth&compareArchetype=deepdiver`,
   pick a type, confirm the counter ticks (`traffic:launch` → landed/saw +1). As of handoff the
   funnel had only 1 event (a test beacon) — **no real conversion data yet.**
2. **Re-run CLI sync** (`curl -fsSL https://vibestats.io/cli.sh | sh -s --`) so `/u/brightseth`
   shows the new "How you build" depth (currently absent — saved before the feature shipped).
3. ~~/scoreboard eyeball~~ — machine-verified 2026-06-09 (owner 200 with live funnel data via real session token).
4. **X post decision:** HOLD until the scoreboard shows people *sharing* (proof the loop
   converts). Don't spend the X audience on an unproven loop. Copy ready in `LAUNCH-BATCH.md`.

## The Fable upgrade plan (why the next session should run on Fable 5)
1. **Rebuild the autonomous loop around `/goal` + an Outcomes grader sub-agent** instead of a
   self-judged "Definition of Done." Each goal passes an independent verifier before check-off.
2. **Verifier-everywhere** for outward actions (deploys, campaigns, comms) — independent grader,
   not self-critique (per Anthropic's Fable post + our codex-review experience).
3. **MEMORY.md → distilled rules**, not a logbook (fail→investigate→verify→distill→consult).
4. **Long-horizon always-on agents on Claude Managed Agents (CMA) + Outcomes** (FRED/COLTRANE/
   LEVI/GRACE) for self-correcting multi-hour goals.
5. **Better facet judging** with a Fable-class on-device judge → deeper, truer "How you build"
   (still derived-only; respects GOAL.md "no AI coaching").

## First actions for the Fable 5 session
1. Run the **`/claude-api`** skill to pull exact specs for `/goal`, **Outcomes**, and **CMA
   memory** (the Fable post says Claude Code can do this). Design from facts, not this summary.
2. Read `AUTONOMOUS-BACKLOG.md` + this file.
3. **Re-attempt G2a and G3-owner-view using a real verifier/harness** — that's the highest-
   leverage proof-of-upgrade: close the exact work Opus had to defer.
4. Keep the standing guardrails: derived-only privacy moat, no Do-Not-Drift violations
   (GOAL.md), STOP-and-verify before shipping outward, never send DMs/post for Seth.
