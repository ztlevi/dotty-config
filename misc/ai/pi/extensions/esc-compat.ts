// Terminals that speak the Kitty keyboard protocol (Ghostty, kitty, WezTerm, ...) report a plain
// Esc press as `CSI 27 u` once pi enables the protocol. pi's own key matching accepts that, but
// some extensions compare raw input against "\x1b" and never see it. pi-conductor's focused
// sub-agent overlay (Ctrl+G) is one: Esc is its only close key, so it could not be closed.
//
// Rewrite the Esc *press* back to the legacy byte before any component sees it. Release/repeat
// events (`;1:3u`, `;1:2u`) and Esc with modifiers are left alone.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const KITTY_ESC_PRESS = /^\x1b\[27(?:;1(?::1)?)?u$/;

export default function (pi: ExtensionAPI) {
  let unsubscribe: (() => void) | undefined;

  pi.on("session_start", (_event, ctx) => {
    if (!ctx.hasUI) return;
    unsubscribe?.();
    unsubscribe = ctx.ui.onTerminalInput((data) => (KITTY_ESC_PRESS.test(data) ? { data: "\x1b" } : undefined));
  });

  pi.on("session_shutdown", () => {
    unsubscribe?.();
    unsubscribe = undefined;
  });
}
