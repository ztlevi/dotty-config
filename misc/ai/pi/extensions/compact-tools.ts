// Compact tool display: collapsed = one line per call (plus a count for search tools, plus
// the error text when a call fails). ctrl+o expands to the full built-in-style output.
// Based on pi's examples/extensions/minimal-mode.ts.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  createBashToolDefinition,
  createEditToolDefinition,
  createFindToolDefinition,
  createGrepToolDefinition,
  createLsToolDefinition,
  createReadToolDefinition,
  createWriteToolDefinition,
  formatReadLineRange,
} from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { homedir } from "os";

const short = (p: string) => (p.startsWith(homedir()) ? `~${p.slice(homedir().length)}` : p);

const firstText = (result: { content: Array<{ type: string; text?: string }> }): string =>
  result.content.find((c) => c.type === "text")?.text?.trim() ?? "";

// Collapsed: nothing (or a count). Failed: always show the error. Expanded: full output.
function result(unit?: string) {
  return (res: any, { expanded }: { expanded: boolean }, theme: any, ctx: any) => {
    const text = firstText(res);
    if (ctx?.isError && text) return new Text(`\n${theme.fg("error", text)}`, 0, 0);
    if (!expanded) {
      const n = text ? text.split("\n").filter(Boolean).length : 0;
      return new Text(unit && n > 0 ? theme.fg("muted", ` → ${n} ${unit}`) : "", 0, 0);
    }
    if (!text) return new Text("", 0, 0);
    return new Text(`\n${text.split("\n").map((l) => theme.fg("toolOutput", l)).join("\n")}`, 0, 0);
  };
}

const title = (theme: any, name: string) => theme.fg("toolTitle", theme.bold(name));

export default function (pi: ExtensionAPI) {
  const cwd = process.cwd();

  pi.registerTool({
    ...createReadToolDefinition(cwd),
    renderCall: (args: any, theme: any) =>
      new Text(
        `${title(theme, "read")} ${theme.fg("accent", short(args.path || ""))}` +
          theme.fg("warning", formatReadLineRange(args.offset, args.limit) ?? ""),
        0,
        0,
      ),
    renderResult: result(),
  });

  pi.registerTool({
    ...createBashToolDefinition(cwd),
    renderCall: (args: any, theme: any) =>
      new Text(
        theme.fg("toolTitle", theme.bold(`$ ${args.command || "..."}`)) +
          (args.timeout ? theme.fg("muted", ` (timeout ${args.timeout}s)`) : ""),
        0,
        0,
      ),
    renderResult: result(),
  });

  pi.registerTool({
    ...createEditToolDefinition(cwd),
    renderShell: "default",
    renderCall: (args: any, theme: any) =>
      new Text(`${title(theme, "edit")} ${theme.fg("accent", short(args.path || ""))}`, 0, 0),
    renderResult: result(),
  });

  pi.registerTool({
    ...createWriteToolDefinition(cwd),
    renderCall: (args: any, theme: any) => {
      const n = args.content ? args.content.split("\n").length : 0;
      return new Text(
        `${title(theme, "write")} ${theme.fg("accent", short(args.path || ""))}` +
          (n ? theme.fg("muted", ` (${n} lines)`) : ""),
        0,
        0,
      );
    },
    renderResult: result(),
  });

  pi.registerTool({
    ...createFindToolDefinition(cwd),
    renderCall: (args: any, theme: any) =>
      new Text(
        `${title(theme, "find")} ${theme.fg("accent", args.pattern || "")}${theme.fg("toolOutput", ` in ${short(args.path || ".")}`)}`,
        0,
        0,
      ),
    renderResult: result("files"),
  });

  pi.registerTool({
    ...createGrepToolDefinition(cwd),
    renderCall: (args: any, theme: any) =>
      new Text(
        `${title(theme, "grep")} ${theme.fg("accent", `/${args.pattern || ""}/`)}` +
          theme.fg("toolOutput", ` in ${short(args.path || ".")}${args.glob ? ` (${args.glob})` : ""}`),
        0,
        0,
      ),
    renderResult: result("matches"),
  });

  pi.registerTool({
    ...createLsToolDefinition(cwd),
    renderCall: (args: any, theme: any) =>
      new Text(`${title(theme, "ls")} ${theme.fg("accent", short(args.path || "."))}`, 0, 0),
    renderResult: result("entries"),
  });
}
