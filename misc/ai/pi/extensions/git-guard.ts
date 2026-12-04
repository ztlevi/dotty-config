// Pi has no permission system, so this carries over the git rules from the Claude Code setup:
//   - `git push` (incl. force) needs an explicit confirmation from the user every time
//   - `git remote add|remove|update` is blocked
// `!git push` typed by the user runs as a user command and is not intercepted.
//
// No runtime imports on purpose: the parser below can be tested with plain node.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

// git global options that take a separate argument
const OPTS_WITH_ARG = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"]);

export type GitCall = { sub: string; args: string[] };

// Find every `git <sub> ...` in a shell command line (split on ; & | and newlines).
export function gitCalls(command: string): GitCall[] {
  const calls: GitCall[] = [];
  for (const segment of command.split(/[;&|\n]+/)) {
    const words = segment.trim().split(/\s+/).filter(Boolean);
    let i = 0;
    while (i < words.length && /^\w+=/.test(words[i])) i++; // leading VAR=value
    if (words[i] !== "git") continue;
    i++;
    while (i < words.length && words[i].startsWith("-")) i += OPTS_WITH_ARG.has(words[i]) ? 2 : 1;
    if (i < words.length) calls.push({ sub: words[i], args: words.slice(i + 1) });
  }
  return calls;
}

export function isForcePush(args: string[]): boolean {
  return args.some((a) => a === "-f" || a.startsWith("--force") || a.startsWith("+"));
}

export default function (pi: ExtensionAPI) {
  pi.on("tool_call", async (event, ctx) => {
    if (event.toolName !== "bash") return;
    const command = String((event.input as { command?: string }).command ?? "");

    for (const { sub, args } of gitCalls(command)) {
      if (sub === "remote" && ["add", "remove", "rm", "update"].includes(args[0])) {
        return { block: true, reason: "git remote add/remove/update is blocked by git-guard. Ask the user." };
      }
      if (sub === "push") {
        if (!ctx.hasUI) return { block: true, reason: "git push needs interactive confirmation; none available." };
        const force = isForcePush(args) ? "FORCE PUSH — " : "";
        const ok = await ctx.ui.confirm(`${force}Allow git push?`, command);
        if (!ok) return { block: true, reason: "git push declined by the user. Don't retry; ask them to push." };
      }
    }
  });
}
