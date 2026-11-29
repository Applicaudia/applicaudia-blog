---
title: "AI Coding Guardrails: Three Times Green CI Lied to Me"
date: "2026-11-29"
excerpt: "A commit hook blocked itself, a JSX script deleted UI rows past green CI, and React 18 act() hid 39 renders. Three real lessons in AI coding guardrails."
tags: ["AI-assisted development", "CI", "guardrails", "engineering process", "testing"]
---

# AI Coding Guardrails: Three Times Green CI Lied to Me

![Comic: a robot holds up a CI PASSED trophy on a trash can overflowing with deleted UI rows and 39 dropped renders while a developer asks where the instrument row went](./guardrails-comic/ci-passed-trophy.svg)

In one week of shipping cross-platform changes on StroboPro with coding agents, green CI lied to me three times. The checks passed while a git hook died silently, a cleanup script deleted two live UI rows, and a React 18 test collapsed 40 updates into 1. Here is what slipped past and what I changed so each failure actually breaks the build.

## 1. The commit-msg guard that blocked its own commit

I keep a strict ban on AI attribution trailers in `AGENTS.md`. Commits carrying co-authorship trailers and robot emojis kept landing on `master` anyway, because session-level harness defaults overrode the repo instructions.

Moving the rule into a [Lefthook](https://lefthook.dev/) `commit-msg` hook fixed the enforcement gap, right after exposing two silent infrastructure bugs first:

1. **The previous guard had died on an unmerged branch.** An earlier hook lived on `research/violin-fifths-mode` (commit `996ef701`) and never reached `master`. Meanwhile, `master` had deleted its old `lefthook.yml` in commit `e2906fcc`, leaving stale `.git/hooks` shims behind that exited `0` and checked nothing.
2. **The binary lived in `node_modules` without being in `package.json`.** On my laptop, the hook ran because `lefthook` happened to sit in `node_modules`. Any fresh clone got silent no-op shims until commit `2ff4fc2b` pinned `lefthook` in `devDependencies` and wired `lefthook install` into `postinstall`.

Then the new hook blocked me twice. Once commit `0e42721d` went live, I tried to amend the commit message to document which phrases the guard rejects. Because the regex matched the banned phrases literally, any commit message quoting the rule tripped the rule itself.

The takeaway is simple: verify that a guardrail actually fires on a fresh clone, not just on a warm laptop. A stale shim that exits `0` looks identical to a passing check, and a literal grep guard will happily block you from documenting what it blocks.

## 2. The JSX unwrapper that deleted live UI rows past green CI

In PR `#702`, a small refactoring script was supposed to unwrap redundant `<View>` wrappers inside `tuning-view-skeuomorphic.tsx` by deleting the opening and closing lines.

Instead of keeping the lines between opening tag `i` and closing tag `j`, the script skipped appending lines `i+1..j-1` and jumped straight to `i = j + 1`. It threw away the child components and left nothing behind. Both `<InstrumentAndTuning />` and `<NoteLockControlRow />` vanished silently from the fold and unfolded mobile layouts.

Type-checking and unit tests both passed. The branch was committed and pushed, and I only caught the missing controls when I opened the build on a physical Huawei P20 Pro and noticed the instrument row was gone. No test mounted those specific mobile rows, so CI stayed green.

Green unit tests are not render coverage. Whenever a script restructures UI markup, I now check element counts against the base branch before pushing. If `<InstrumentAndTuning` appeared twice before the refactor and zero times after, the branch stops right there regardless of what CI reports.

## 3. The React 18 `act()` test that turned 40 deliveries into 1

While verifying a throttle on the audio state bus in `redux_audio_bus_throttle.test.ts`, the first draft fired 40 synchronous ticks inside a single React `act()` block and counted how many times a hook effect ran.

The test asserted that renders stayed below the cap, and it passed on the first run with a count of `1`. That looked like an extraordinary throttle. In reality, [React 18 automatic batching](https://react.dev/blog/2022/03/29/react-v18#new-feature-automatic-batching) collapsed all 40 synchronous `setState` calls inside `act()` into a single commit. Whether the throttle delivered 1 update or all 40, the effect counter always read `1`.

Fixing the test meant counting at the delivery mechanism itself by attaching a raw probe subscriber directly to `AudioStateHolder`, while keeping `renderHook` strictly for tail-state checks. I also added a lower-bound floor so the test fails if the harness suppresses deliveries down to zero or one.

Any test that checks only a ceiling ("no more than N renders" or "latency under X ms") is blind to under-counting. Pair every ceiling assertion with a floor assertion that proves the system actually ran the work.

## What all three had in common

Each layer failed silently in its own way: written instructions lost to harness defaults until pinned in `package.json`; green unit tests missed deleted UI until I opened a real phone; upper-bound assertions hid React 18 batching until I added a lower-bound floor.

I have written before about [what happens when an AI agent refuses a git workflow](/blog/ai-agent-wont-listen) and [how unreviewed agent patches compound into tech debt](/blog/2026-10-07-ai-agent-tech-debt-cleanup). Good AI coding guardrails do not just turn green when code is healthy; they prove they can turn red when something breaks.
