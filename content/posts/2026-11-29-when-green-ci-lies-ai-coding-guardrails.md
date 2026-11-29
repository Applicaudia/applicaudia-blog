---
title: "AI Coding Guardrails: 3 Lessons From Passing Checks That Missed Bugs"
date: "2026-11-29"
excerpt: "Passing automated checks missed three real bugs in one week. Here is what they taught me about making AI coding guardrails worth trusting."
tags: ["AI-assisted development", "CI", "guardrails", "engineering process", "testing"]
---

# AI Coding Guardrails: 3 Lessons From Passing Checks That Missed Bugs

![Comic: a robot celebrates a passing check while a developer looks for missing controls](./guardrails-comic/ci-passed-trophy.svg)

While building StroboPro with coding agents, my automated checks, known as CI, passed despite three defects in one week. Each failure taught me a practical way to make AI coding guardrails more useful.

## 1. Test that your guardrails actually fire on a clean setup

Written rules in agent instruction files are easy for a session to ignore. Tool defaults can override them mid-task. So I moved my strict rules into Git hooks, which are automatic checks that run before a commit is saved.

However, an automated check can still fail silently. In my case, the check worked on my laptop, yet a clean setup did not install it. Because the leftover local setup returned success without running the rule, everything looked healthy.

Once I fixed the installation, the new check even blocked my own commit twice. It scanned for banned phrases literally, so documenting the rule tripped the rule itself. Now I test each new guardrail on a clean setup and deliberately give it something it should reject.

## 2. Check the actual screen after automated cleanup

Automated cleanup scripts save time, yet a small mistake in one script can erase real features. Recently, a script meant to remove redundant layout wrappers deleted the controls inside them instead. Whole rows of the interface disappeared in one sweep.

Even so, the automated tests stayed green. No test checked that exact screen, so CI saw nothing wrong. I only caught the missing controls when I opened the app on my phone.

Tests only catch the problems they check for. Whenever automation reshapes a screen, I now review what disappeared in the changes and verify the live app myself.

## 3. Make sure a test exercises the behavior

Performance and rate-limit tests often check only an upper bound. For example, a test might send dozens of rapid updates and verify that work stays below a cap. That feels safe until the test setup quietly skips the work.

In one recent case, a performance test passed because it barely exercised the feature. All the rapid updates collapsed into a single event inside the test block. As a result, the test reported a pass whether the real code worked or not.

Instead of trusting an upper limit alone, pair it with a lower bound. Check that a test does enough real work before trusting its result. Otherwise, a passing score may only mean nothing ran.

## The common thread

In each case, a check passed without catching the defect I expected it to catch. Written rules gave way to defaults, unit tests missed a live screen, and a ceiling check hid missing work. With coding agents moving fast, strong AI coding guardrails need one extra habit: always prove that your passing check can still fail.

**Related reading:** [When the AI Agent Won't Listen](/blog/ai-agent-wont-listen) and [AI Agents Create Tech Debt](/blog/2026-10-07-ai-agent-tech-debt-cleanup).
