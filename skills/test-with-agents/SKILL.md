---
name: test-with-agents
description: Run a separate testing agent in a shared workdir for smoke tests, browser verification, and end-to-end checks.
disable-model-invocation: true
tags: testing, browser
---

# Test with agents

`test-with-agents` starts and steers an OpenCode testing agent in a shared workdir.

## Install

```sh
mkdir -p ~/.local/bin
curl -fsSL https://raw.githubusercontent.com/mhmdsami/skills/main/skills/test-with-agents/scripts/test-with-agents -o ~/.local/bin/test-with-agents
chmod +x ~/.local/bin/test-with-agents
```

A repo install also has the script at `scripts/test-with-agents`.

## Start

```sh
~/.local/bin/test-with-agents start --title "smoke-<task>" --prompt-file prompt.md --json
```

Returns `session`, `log`, `workdir`, and `pid`. The prompt can also be passed with `--prompt` or as the last argument. Treat the returned session and process as launched, not test-ready. Before reporting testing in progress, verify that the requested provider responds, the intended execution mode permits the task, and the tester completes a read-only authentication and target preflight. Report quota failures as blocked. Before a replacement takes ownership, record any partial fixtures and stop the previous writer. A provider or cost change still needs the applicable user authorization.

## Status and wait

```sh
~/.local/bin/test-with-agents status <session> --json
~/.local/bin/test-with-agents wait <session> --timeout 900 --json
```

`status` reports whether the agent is still running and its exit code, not whether the tester is ready or exercising the target. `wait` blocks until it finishes and returns the agent’s exit code, or 124 on timeout.

## Send

```sh
~/.local/bin/test-with-agents send <session> "check the cart page" --json
```

## Cleanup

```sh
~/.local/bin/test-with-agents cleanup <session>
```

Removes the OpenCode session and its run directory. Add `--keep-logs` to keep the logs.

## Workdir

Default: `~/.local/state/test-with-agents/workdir`. Override with `--workdir <path>` on `start` or `TESTING_WORKDIR`.

The default is outside the repo. Use absolute paths for code, or pass a checkout path when the agent must run project commands.

## Sandboxes

A harness that sandboxes Bash hands that sandbox to this script's child, so `opencode` and the browser inherit it. Chrome then dies before startup: `Auto-launch failed ... without writing DevToolsActivePort`, a daemon exit with no output, or `bootstrap_check_in ... error code (141)`. `--no-sandbox` does not help, because Chrome's own sandbox is not the one refusing. `--headed` is never the answer.

Claude Code sets `SANDBOX_RUNTIME=1` in a sandboxed shell. Codex sandboxes Bash in `workspace-write` mode. `start` and `send` refuse to run when they see that marker, instead of producing a run that reports BLOCKED.

Run smoke tests from an unsandboxed shell, or ask the harness to run the same command unsandboxed. `hc` and `launchctl submit` are blocked from inside the sandbox as well, so do not try to tunnel out. `TESTING_ALLOW_SANDBOX=1` overrides the refusal deliberately.

## Rules

- Set `AGENT_TESTING_PROVIDER` and `AGENT_TESTING_MODEL`. The script rejects per-run model overrides.
- For requested parallel testing, split independent cases by fixture before dispatch and overlap upstream waits where safe. Give each mutable fixture one writer. A handoff requires confirmation that the old writer has stopped and identifies unstarted cases. Keep the orchestrator available for user decisions when testing is delegated.
- Local and dev only. `--auto` approves every tool call the nested agent makes.
- Smoke tests only. A review or research helper is not a test, so start it in Herdr Core with `hc run --bg` instead.
- State the allowed method in each brief. Use headless mode for CLI browser tests unless the user specifies another supported browser workflow. Honor explicit Browse work-profile and UI-only instructions. If that method is blocked, report it. API checks may supplement UI evidence when authorized, but must be labeled separately and must not be substituted for a required UI interaction.
- Give the tester its own uniquely named browser sessions and close only those. Other agents keep their own sessions on the machine.
- Do not pipe `start` through `tail` or `head`. Redirect its output to a file, then use `status` and `wait`.
- Before re-running against the same fixtures, confirm the old tester is gone: no process has its session id in its args, and its browsers are closed.
- Give each tester bounded cases, owned fixtures and tabs, the deployed pin, observable outcomes, and a cleanup boundary. Apply this allocation to explicitly authorized shared-environment testing without weakening the launcher's local/dev-only restriction.
- Do not call `opencode run --auto` directly.
