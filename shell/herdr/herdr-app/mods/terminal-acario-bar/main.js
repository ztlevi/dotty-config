// Terminal-acario layout's draggable top bar: space picker, tabs, and window controls.

import { View, div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, machines, shared, setShared, exec, hc, notify, focused, nextCommand, readTextFile, writeTextFile, run, theme, home, openOverlay, layout, window as win } from "herdr";

const C = {
  tray: "#e4e4ed",
  // The shown tab stands out; a hovered one only hints, so the two never look alike.
  tab: "#ffffff",
  tabEdge: "#c9cbd8",
  hover: "#0000000a",
  edge: "#d3d4e0",
  chip: "#ededf4",
  text: "#0F1019",
  dim: "#4d5060",
};


// Each machine gets its own color, kept in shared("machine.colors") so every mod agrees:
// this computer is always green; remote machines take the next color from the palette
// in the order they are first seen (alphabetical when several appear at once), and
// wrap back to the first (blue) when the palette runs out.
const MACHINE_PALETTE = ["#1F55A0", "#6B4FA0", "#B5651D", "#0E7C86", "#A63D40", "#7A6A1F", "#9C3D7A"];
function machineColor(name) {
  if (!name) return "#009B7C";
  const map = shared("machine.colors") ?? {};
  if (map[name] === undefined) {
    const missing = [...new Set([...machines().map((m) => m.name).filter(Boolean), name])].filter((n) => map[n] === undefined).sort();
    const next = { ...map };
    let i = Object.keys(map).length;
    for (const n of missing) next[n] = i++;
    setShared("machine.colors", next);
    return MACHINE_PALETTE[next[name] % MACHINE_PALETTE.length];
  }
  return MACHINE_PALETTE[map[name] % MACHINE_PALETTE.length];
}
// A darker shade of #rrggbb, for hover.
const darker = (hex, k = 0.82) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
function find(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) {
    const f = find(c, id);
    if (f) return f;
  }
  return null;
}

function folder(cwd) {
  if (!cwd) return "";
  const h = home();
  if (cwd === h) return "~";
  // Last path segment only ("/Volumes/dev/work" -> "work").
  return cwd.split("/").filter(Boolean).pop() ?? cwd;
}

// The pane a tab's tab speaks for: the focused one, else its agent, else the first.
function lead(all, id) {
  const mine = all.filter((p) => p.tab === id);
  return mine.find((p) => p.focused) ?? mine.find((p) => p.program?.agent) ?? mine[0];
}

// The program's tile from the app's table: its color, its glyph (or logo) on it.
function tile(t, p) {
  const g = p?.program;
  const dot = p?.status && p.status !== "idle" ? t[p.status] : null;
  return div()
    .relative()
    .flex_none()
    .w(26)
    .h(26)
    .rounded(7)
    .bg("#00000000")
    .flex()
    .items_center()
    .justify_center()
    .when(Boolean(g?.icon), (el) =>
      el.child(g.tint ? svg(g.icon).size(15).text_color(C.text) : image(g.icon).w(15).h(15)),
    )
    .when(Boolean(dot), (el) =>
      el.child(div().absolute().top(-4).right(-4).w(11).h(11).rounded_full().border_2().border_color(C.tray).bg(dot)),
    );
}

// A control in the draggable bar: the press is its own, not the window's
// (a right press there would open the system's window menu).
function own(el) {
  return el.on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_mouse_down("right", (_e, cx) => cx.stop_propagation());
}

function windowButton(id, icon, command) {
  return own(
    div()
      .id(id)
      .flex_none()
      .w(24)
      .h(24)
      .rounded_full()
      .flex()
      .items_center()
      .justify_center()
      .bg(C.chip)
      .text_color(C.dim)
      .cursor_pointer()
      .hover((s) => s.bg(C.edge).text_color(C.text))
      .on_click(() => run(command))
      .child(svg(`mods/terminal-acario-bar/${icon}.svg`).size(14)),
  );
}

function iconButton(id, icon, onClick) {
  return own(div())
    .id(id)
    .flex_none()
    .p(7)
    .rounded(8)
    .text_color(C.dim)
    .cursor_pointer()
    .hover((s) => s.bg(C.chip).text_color(C.text))
    .on_click(onClick)
    .child(svg(`mods/terminal-acario-bar/${icon}.svg`).size(17));
}

// "2026-11-03 18:45 UTC", or just "18:45 UTC" when the bar is short of room.
function utcNow(compact = false) {
  const iso = new Date().toISOString();
  return compact ? iso.slice(11, 16) + " UTC" : iso.slice(0, 16).replace("T", " ") + " UTC";
}

export default class TerminalsBar extends View {
  init(_props, cx) {
    // Redraw a few times a minute so the clock never lags by more than a tick.
    this.clock = cx.timer.every(10000, (c) => c.notify());
    // Copy feedback: herdr has no copy event, so watch the system clipboard instead.
    this.clip = null;
    this.clipWasActive = false;
    this.clipBusy = false;
    cx.timer.every(1000, () => this.watchClipboard());
    // Key commands from keys.json ("terminal-acario-bar.copymode").
    cx.spawn(async () => {
      for (;;) {
        const cmd = await nextCommand();
        if (cmd === "copymode") this.copyMode();
        else if (cmd === "nextspace" || cmd === "prevspace") this.stepSpace(cmd === "nextspace" ? 1 : -1);
      }
    });
    this.stretch = false; // the lens is mid-glide: a little longer, like a drop of liquid
    this.pressed = false; // a tab is under the pointer: the lens squishes
    // Measured widths (px) of the bar and its fixed-size parts, to size the tabs from.
    this.barW = 0;
    this.hostW = 0;
    this.btnW = 0;
    this.clockWFull = 0;
    this.clockWCompact = 0;
  }

  // cmd-shift-j / cmd-shift-k (keys.json: "terminal-acario-bar.nextspace" / ".prevspace"): the next
  // or previous space, wrapping round, but never the Agents spaces (reach those from the Agents panel).
  stepSpace(dir) {
    const all = spaces();
    const n = all.length;
    if (!n) return;
    const here = all.findIndex((s) => s.active);
    const from = here < 0 ? (dir > 0 ? -1 : 0) : here;
    for (let i = 1; i <= n; i++) {
      const s = all[(((from + dir * i) % n) + n) % n];
      if (s.name === "Agents" || s.active) continue;
      return run("space.select", { id: s.id });
    }
  }

  // "Copy mode": the focused terminal's text (screen + 5000 lines of history) in your editor.
  // It reuses the "copy mode" tab when one is open (reloading the file in the running
  // vim/nvim), otherwise opens one; quitting the editor closes the tab. The editor tab is
  // always local, even for a remote terminal: `hc read` fetches the text from there.
  async copyMode() {
    const COPY_TAB = "copy mode";
    const LINES = 5000;
    const fail = (body) => notify({ title: "Copy mode", body, level: "error", icon: "icons/acario-error.svg", timeout: 5000 });
    try {
      const term = focused()?.terminal;
      if (!term) return fail("No terminal is focused.");
      const r = await hc(["read", term, "--lines", String(LINES)]);
      if (r.code !== 0) return fail((r.stderr || r.stdout || "hc read failed").trim().split("\n")[0]);
      const dir = `${home()}/.cache/herdr-copy-mode`;
      const file = `${dir}/screen.txt`;
      await exec("mkdir", ["-p", dir]);
      const old = await readTextFile(file).catch(() => null);
      await writeTextFile(file, r.stdout, old);

      const ed = (await exec("sh", ["-lc", 'printf %s "${VISUAL:-${EDITOR:-nvim}}"'])).stdout.trim() || "nvim";
      const nvim = /(^|\/)nvim$/.test(ed);
      const sock = `${dir}/nvim.sock`;
      const all = spaces();
      const existing = all.filter((s) => !s.machine).flatMap((s) => s.tabs).find((t) => t.name === COPY_TAB);
      if (existing) {
        // Reuse the open editor: tell nvim to reload the file. Any other editor, or an
        // nvim that has gone, is closed and started again below.
        if (nvim) {
          const rr = await exec(ed, ["--server", sock, "--remote-send", `<C-\\><C-n>:edit! ${file}<CR>G`]).catch(() => ({ code: 1 }));
          if (rr.code === 0) return run("tab.select", { id: existing.id });
        }
        const old2 = panes().find((p) => p.tab === existing.id && p.terminal);
        if (old2) await hc(["kill", old2.terminal]);
      }
      const cur = all.find((s) => s.active);
      const local = cur && !cur.machine ? cur : all.find((s) => !s.machine);
      // Ending the terminal closes its tab; the shell herdr wraps programs in would stay open.
      const listen = nvim ? `--listen '${sock}' ` : "";
      const script = `rm -f '${sock}'; ${ed} ${listen}-c 'normal! G' '${file}'; hc kill "$HC_TERMINAL_ID"`;
      run("tab.new", { name: COPY_TAB, space: local?.id, folder: home(), argv: ["sh", "-c", script] });
    } catch (e) {
      fail(String(e?.message ?? e));
    }
  }

  // A quiet "Copied" toast (no sound) when the clipboard changes while herdr is the active
  // window, e.g. after selecting text with the mouse. It says how much was copied, never
  // what: a copied password must not end up on screen. Changes made while herdr was in the
  // background (copied in another app) only update the baseline.
  async watchClipboard() {
    if (this.clipBusy) return;
    this.clipBusy = true;
    try {
      const active = Boolean(win()?.active);
      const r = await exec("pbpaste", []);
      if (r.code !== 0) return;
      const text = r.stdout;
      const changed = this.clip !== null && this.clip !== text;
      this.clip = text;
      if (changed && active && this.clipWasActive && text.length > 0) {
        const lines = text.split("\n").length;
        notify({
          title: "Copied",
          body: `${text.length} character${text.length === 1 ? "" : "s"}${lines > 1 ? ` · ${lines} lines` : ""}`,
          level: "success",
          icon: "icons/copied.svg",
          timeout: 2000,
        });
      }
      this.clipWasActive = active;
    } catch {
    } finally {
      this.clipBusy = false;
    }
  }

  // An on_size_change handler that remembers the width in this[key], redrawing only on a real change.
  measure(key) {
    return (size, cx) => {
      if (Math.abs((this[key] ?? 0) - size.width) < 1.5) return;
      this[key] = size.width;
      cx.notify();
    };
  }

  // Flash a state flag for `ms`, then let it go.
  flash(cx, key, ms) {
    this[key] = true;
    cx.notify();
    cx.timer.after(ms, (c) => {
      this[key] = false;
      c.notify();
    });
  }

  render() {
    // The layout's muted is a green-gray (it colors the scrollbars); keep this mod's own gray.
    const t = { ...theme(), muted: "#4d5060" };
    const space = spaces().find((p) => p.active);
    if (!space) return div();
    const all = panes();
    const w = win() ?? {};

    // Fixed-width tabs, so the sliding lens knows where each one sits. The width is
    // computed from the room left in the window, never flexed: a narrow window shrinks
    // the tabs (down to MIN_TAB_W), then drops the palette button, then shortens the
    // clock, and only then clips the tabs. The clock is never what gets cut off.
    const n = space.tabs.length;
    const PAD = 3;
    const GAP = 3;
    const TAB_H = 30;
    const MIN_TAB_W = 84;
    const base = n <= 5 ? 180 : n <= 7 ? 150 : 120;
    const trafficPad = w.platform === "macos" && w.titlebar === "none" && !w.fullscreen && (!find(layout(), "sidebar") || Boolean(find(layout(), "sidebar").hidden)) ? 72 : 0;
    const measured = this.barW > 0;
    const fitFor = (palette, compact) => {
      const clockW = compact ? this.clockWCompact || Math.max(0, (this.clockWFull || 205) - 80) : this.clockWFull || 205;
      const count = 5 + (palette ? 1 : 0) + (w.buttons ? 1 : 0); // host, tray, spacer, +, clock, [palette], [window buttons]
      const used = trafficPad + (this.hostW || 160) + (palette ? 31 : 0) + 31 + clockW + (w.buttons ? this.btnW || 98 : 0) + (count - 1) * 8 + 2 * PAD + 4;
      return Math.floor((this.barW - used - (n - 1) * GAP) / n);
    };
    let showPalette = true;
    let compactClock = false;
    let fit = measured ? fitFor(true, false) : base;
    if (measured && fit < MIN_TAB_W) { showPalette = false; fit = fitFor(false, false); }
    if (measured && fit < MIN_TAB_W) { compactClock = true; fit = fitFor(false, true); }
    const clip = measured && fit < MIN_TAB_W;
    const TAB_W = Math.max(MIN_TAB_W, Math.min(base, fit));
    const at = Math.max(0, space.tabs.findIndex((c) => c.active));

    const tab = (c) => {
      const p = lead(all, c.id);
      const where = c.named || TAB_W < 100 ? "" : folder(p?.cwd);
      return own(h_flex())
        .id(`tm-${c.id}`)
        .flex_none()
        .w(TAB_W)
        .min_w(0)
        .h(TAB_H)
        .pl(5)
        .pr(12)
        .gap(9)
        .items_center()
        .rounded_full()
        .cursor_pointer()
        .text_size(13)
        .when(!c.active, (el) => el.hover((s) => s.bg(C.hover)))
        .on_mouse_down("left", (_e, cx) => this.flash(cx, "pressed", 140))
        .on_click((_e, cx) => {
          if (!c.active) this.flash(cx, "stretch", 200);
          run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", () =>
          openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: space.id } } }),
        )
        .child(tile(t, p))
        .child(
          h_flex()
            .min_w(0)
            .gap(6)
            .truncate()
            .child(div().flex_none().text_color(c.active ? C.text : "#2c2f3e").child(c.name))
            .when(Boolean(where), (el) => el.child(div().truncate().text_color(C.dim).child(where))),
        );
    };

    // The lens: one capsule that glides to the shown tab, stretches while
    // it travels and squishes under a press. It sits under the tabs.
    const lens = div()
      .id("tm-lens")
      .absolute()
      .rounded_full()
      .bg(C.tab)
      .border_1()
      .border_color(C.tabEdge)
      .top(PAD + (this.pressed ? 1 : 0))
      .left(PAD + at * (TAB_W + GAP) - (this.stretch ? 6 : 0))
      .w(TAB_W + (this.stretch ? 12 : 0))
      .h(TAB_H - (this.pressed ? 2 : 0))
      .transition("left", { duration: 320, easing: "ease-out" })
      .transition("width", { duration: 320, easing: "ease-out" })
      .transition("top", { duration: 120, easing: "ease-out" })
      .transition("height", { duration: 120, easing: "ease-out" });

    return h_flex()
      .id("tm-root")
      .size_full()
      .gap(8)
      .items_center()
      .on_size_change(this.measure("barW"))
      // With the sidebar hidden the macOS traffic lights sit over the bar: leave room.
      .when(trafficPad > 0, (el) => el.pl(trafficPad))
      .child(
        own(h_flex())
          .id("tm-space")
          .on_size_change(this.measure("hostW"))
          .flex_none()
          .h(30)
          .rounded_full()
          .bg(machineColor(space.machine))
          .min_w(150)
          .pl(10)
          .pr(12)
          .gap(8)
          .items_center()
          .justify_center()
          .cursor_pointer()
          .text_size(13)
          .text_color("#ffffff")
          .on_click(() => openOverlay({ mod: "picker", kind: "popup", at: "top", offset: 40, width: 640, height: 0.8 }))
          .child(svg(`mods/workspace-chrome/${space.machine ? "server" : "monitor"}.svg`).size(15))
          .child(div().max_w(160).truncate().text_color("#ffffff").child(space.machine ?? "This computer")),
      )
      .child(
        h_flex()
          .relative()
          .when(!clip, (el) => el.flex_none())
          .when(clip, (el) => el.flex_shrink(1).min_w(0).overflow_hidden())
          .h(36)
          .p(PAD)
          .gap(GAP)
          .items_center()
          .rounded(16)
          .bg(C.tray)
          .child(lens)
          .children(space.tabs.map(tab)),
      )
      .child(div().flex_1())
      .when(showPalette, (el) => el.child(iconButton("tm-keys", "command", () => run("app.palette"))))
      .child(iconButton("tm-new", "plus", () => run("tab.new", { space: space.id })))
      .child(
        h_flex()
          .id("tm-clock")
          .on_size_change(this.measure(compactClock ? "clockWCompact" : "clockWFull"))
          .flex_none()
          .h(36)
          .rounded(13)
          .bg(C.tray)
          .px(14)
          .gap(8)
          .items_center()
          .text_size(13)
          .text_color(C.text)
          .child(div().flex_none().child("🕒"))
          .child(div().flex_none().child(utcNow(compactClock))),
      )
      .when(Boolean(w.buttons), (el) =>
        el.child(
          h_flex()
            .id("tm-winbtns")
            .on_size_change(this.measure("btnW"))
            .flex_none()
            .pl(6)
            .pr(4)
            .gap(8)
            .child(windowButton("tm-min", "win-min", "window.minimize"))
            .child(windowButton("tm-max", w.maximized ? "win-restore" : "win-max", "window.maximize"))
            .child(windowButton("tm-close", "win-close", "window.close")),
        ),
      );
  }
}
