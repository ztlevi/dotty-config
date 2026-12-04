/**
 * Auto-title: name the session from the conversation, like Claude Code's auto-summary.
 *
 * After the first agent run, and again every REFRESH_EVERY user messages, ask a small model for a
 * 3-7 word title and set it with pi.setSessionName(). pi then puts it in the terminal title
 * ("π - <name> - <cwd>"), which herdr's Agents panel shows.
 *
 * A name you set yourself (/name, --name) is never overwritten: we only replace names we wrote,
 * remembered via an "auto-title" custom entry so it survives resume.
 */
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const REFRESH_EVERY = 8;
const MAX_CHARS = 6000;

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((c: any) => c?.type === "text" && typeof c.text === "string")
		.map((c: any) => c.text)
		.join("\n");
}

function transcript(ctx: ExtensionContext): { text: string; users: number } {
	const parts: string[] = [];
	let users = 0;
	for (const e of ctx.sessionManager.getBranch() as any[]) {
		if (e.type !== "message") continue;
		const role = e.message?.role;
		if (role !== "user" && role !== "assistant") continue;
		const t = textOf(e.message.content).trim();
		if (!t) continue;
		if (role === "user") users++;
		parts.push(`${role === "user" ? "User" : "Assistant"}: ${t.slice(0, 800)}`);
	}
	let text = parts.join("\n\n");
	if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS / 2) + "\n...\n" + text.slice(-MAX_CHARS / 2);
	return { text, users };
}

export default function (pi: ExtensionAPI) {
	let lastAuto: string | undefined; // the name we last set
	let lastAtUsers = 0;
	let busy = false;

	pi.on("session_start", async (_e, ctx) => {
		lastAuto = undefined;
		lastAtUsers = 0;
		for (const e of ctx.sessionManager.getEntries() as any[]) {
			if (e.type === "custom" && e.customType === "auto-title") {
				lastAuto = e.data?.name;
				lastAtUsers = e.data?.users ?? 0;
			}
		}
	});

	pi.on("agent_end", async (_e, ctx) => {
		if (busy || !ctx.model) return;
		const current = pi.getSessionName();
		// Named by the user (or something else): leave it alone.
		if (current && current !== lastAuto) return;
		const { text, users } = transcript(ctx);
		if (!users) return;
		if (current && users - lastAtUsers < REFRESH_EVERY) return;

		busy = true;
		void (async () => {
			try {
				// Prefer a cheap model; fall back to the active one.
				const cheap = ctx.modelRegistry
					.getAvailable()
					.find((m: any) => /haiku|flash|mini/i.test(m.id) && m.provider === ctx.model!.provider);
				const model = cheap ?? ctx.model!;
				const res = await ctx.modelRegistry.complete(
					model,
					{
						systemPrompt:
							"You write short titles for coding-agent sessions. Reply with ONLY a title of 3-7 words " +
							"describing the user's main task. Sentence case, no quotes, no trailing punctuation, no prefix." +
							(current ? ` The current title is "${current}"; keep it unless the topic clearly changed.` : ""),
						messages: [
							{
								role: "user",
								content: [{ type: "text", text: `<conversation>\n${text}\n</conversation>\n\nTitle:` }],
								timestamp: Date.now(),
							},
						],
					},
					{ cacheRetention: "none" } as any,
				);
				const title = res.content
					.filter((c: any) => c.type === "text")
					.map((c: any) => c.text)
					.join(" ")
					.split("\n")[0]
					.replace(/^["'`#\s-]+|["'`.\s]+$/g, "")
					.slice(0, 60);
				if (!title || title === current) return;
				// The user may have named it while we were thinking.
				const now = pi.getSessionName();
				if (now && now !== lastAuto) return;
				lastAuto = title;
				lastAtUsers = users;
				pi.setSessionName(title);
				pi.appendEntry("auto-title", { name: title, users });
			} catch {
				// Titles are best-effort.
			} finally {
				busy = false;
			}
		})();
	});
}
