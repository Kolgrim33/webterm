// In-browser sandbox: a fake filesystem and shell. Nothing here touches a real
// machine; all state lives in memory and resets on reload.

const dir = (children = {}) => ({ type: "dir", children });
const file = (content = "") => ({ type: "file", content });

export function createSandbox() {
  const root = dir({
    home: dir({
      guest: dir({
        "readme.txt": file(
          "Welcome to the sandbox.\nThis is a simulated environment: nothing you do here is real.\nTry: ls, cat readme.txt, mkdir demo, cd demo, help\n"
        ),
        projects: dir({
          "webterm.md": file("# webterm\nA browser terminal sandbox. Static, fast, safe.\n"),
        }),
      }),
    }),
    etc: dir({ hostname: file("sandbox\n"), motd: file("Sandboxed shell. Be curious.\n") }),
    tmp: dir(),
  });

  const startedAt = Date.now();
  let cwd = ["home", "guest"];
  const env = { USER: "guest", HOME: "/home/guest", HOSTNAME: "sandbox", SHELL: "/bin/websh" };
  const MAX_NODES = 500;
  const MAX_FILE = 10_000;

  const count = (n) => (n.type === "dir" ? 1 + Object.values(n.children).reduce((s, c) => s + count(c), 0) : 1);

  function resolve(path) {
    const parts = path.startsWith("/") ? [] : [...cwd];
    for (const seg of path.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") parts.pop();
      else parts.push(seg);
    }
    return parts;
  }
  function lookup(parts) {
    let node = root;
    for (const p of parts) {
      if (node.type !== "dir" || !Object.hasOwn(node.children, p)) return null;
      node = node.children[p];
    }
    return node;
  }
  const abs = (parts) => "/" + parts.join("/");
  const validName = (n) => /^[\w.\- ]{1,64}$/.test(n) && n !== "." && n !== "..";

  function parent(path) {
    const parts = resolve(path);
    const name = parts.pop();
    const p = lookup(parts);
    return p && p.type === "dir" && name ? { p, name, parts } : null;
  }

  const commands = {
    help: () =>
      [
        "Commands:",
        "  ls [path]      list files        cat FILE      show a file",
        "  cd [path]      change directory  pwd           print directory",
        "  mkdir DIR      make directory    touch FILE    create empty file",
        "  rm [-r] PATH   remove            echo TEXT     print text (supports > FILE)",
        "  tree           show file tree    whoami        current user",
        "  env            environment       fastfetch     logo and info",
        "  history        past commands     clear         clear screen",
        "  pacman -S PKG  install a package (try cowsay, fortune-mod, sl, htop)",
        "                 also: -Syu -Ss -Si -Q -R, and sudo works",
        "  analytics on|off   allow or decline anonymous usage analytics",
      ].join("\n"),
    pwd: () => abs(cwd),
    whoami: () => env.USER,
    env: () => Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n"),
    ls: (args) => {
      const target = args.find((a) => !a.startsWith("-")) ?? ".";
      const node = lookup(resolve(target));
      if (!node) return `ls: cannot access '${target}': No such file or directory`;
      if (node.type === "file") return target;
      return Object.entries(node.children).sort(([a], [b]) => a.localeCompare(b))
        .map(([n, c]) => (c.type === "dir" ? n + "/" : n)).join("  ");
    },
    cd: (args) => {
      const target = args[0] ?? "/home/guest";
      const parts = resolve(target);
      const node = lookup(parts);
      if (!node) return `cd: ${target}: No such file or directory`;
      if (node.type !== "dir") return `cd: ${target}: Not a directory`;
      cwd = parts;
      return "";
    },
    cat: (args) => {
      if (!args.length) return "cat: missing file operand";
      return args.map((a) => {
        const n = lookup(resolve(a));
        if (!n) return `cat: ${a}: No such file or directory`;
        if (n.type === "dir") return `cat: ${a}: Is a directory`;
        return n.content.replace(/\n$/, "");
      }).join("\n");
    },
    mkdir: (args) => {
      if (!args.length) return "mkdir: missing operand";
      const errs = [];
      for (const a of args) {
        const t = parent(a);
        if (!t || !validName(t.name)) errs.push(`mkdir: cannot create directory '${a}'`);
        else if (t.p.children[t.name]) errs.push(`mkdir: cannot create directory '${a}': File exists`);
        else if (count(root) >= MAX_NODES) errs.push("mkdir: sandbox is full");
        else t.p.children[t.name] = dir();
      }
      return errs.join("\n");
    },
    touch: (args) => {
      if (!args.length) return "touch: missing file operand";
      const errs = [];
      for (const a of args) {
        const t = parent(a);
        if (!t || !validName(t.name)) errs.push(`touch: cannot touch '${a}'`);
        else if (!t.p.children[t.name]) {
          if (count(root) >= MAX_NODES) errs.push("touch: sandbox is full");
          else t.p.children[t.name] = file();
        }
      }
      return errs.join("\n");
    },
    rm: (args) => {
      const recursive = args.includes("-r") || args.includes("-rf");
      const targets = args.filter((a) => !a.startsWith("-"));
      if (!targets.length) return "rm: missing operand";
      const errs = [];
      for (const a of targets) {
        const t = parent(a);
        const n = t && t.p.children[t.name];
        if (!n) errs.push(`rm: cannot remove '${a}': No such file or directory`);
        else if (n.type === "dir" && !recursive) errs.push(`rm: cannot remove '${a}': Is a directory`);
        else delete t.p.children[t.name];
      }
      // Don't leave cwd pointing at a deleted directory.
      while (cwd.length && !lookup(cwd)) cwd.pop();
      return errs.join("\n");
    },
    tree: () => {
      const lines = ["."];
      const walk = (node, prefix) => {
        const names = Object.keys(node.children).sort();
        names.forEach((n, i) => {
          const last = i === names.length - 1;
          const c = node.children[n];
          lines.push(prefix + (last ? "└── " : "├── ") + n + (c.type === "dir" ? "/" : ""));
          if (c.type === "dir") walk(c, prefix + (last ? "    " : "│   "));
        });
      };
      walk(lookup(cwd), "");
      return lines.join("\n");
    },
    fastfetch: () => {
      const label = (k) => [k.padEnd(10), "ff-key"];
      const row = (k, v) => [label(k), [v, "ff-val"]];
      const up = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const uptime = up < 60 ? `${up} secs` : `${Math.floor(up / 60)} mins, ${up % 60} secs`;
      const palette = ["#1c1c1c", "#e5484d", "#46a758", "#f5d90a", "#3e63dd", "#ab4aba", "#12a594", "#d6d6d6"];
      const lines = [
        [[env.USER, "ff-user"], ["@", "ff-dim"], [env.HOSTNAME, "ff-user"]],
        [["─".repeat(env.USER.length + env.HOSTNAME.length + 1), "ff-dim"]],
        row("OS", "WebOS 1.0 (simulated)"),
        row("Host", "your browser"),
        row("Kernel", "JavaScript (V8-ish)"),
        row("Uptime", uptime),
        row("Shell", "websh 0.1"),
        row("Terminal", "web-term"),
        row("Language", "Rust (axum) + JS"),
        row("Source", "github.com/Kolgrim33/webterm"),
        row("Packages", `${installed.size} (pacman)`),
        [],
        palette.map((c) => ["███", c]),
      ];
      return { rich: { logo: "logo.svg", lines } };
    },
  };

  // ---- Simulated pacman: "installing" a package unlocks a command. Nothing is downloaded. ----
  const bar = (n = 22) => "[" + "#".repeat(n) + "] 100%";
  const wrapText = (t, w = 38) => {
    const out = []; let cur = "";
    for (const word of t.split(/\s+/).filter(Boolean)) {
      if ((cur + " " + word).trim().length > w) { out.push(cur); cur = word; } else cur = (cur + " " + word).trim();
    }
    if (cur) out.push(cur);
    return out.length ? out : [""];
  };
  const FORTUNES = [
    "A borrow checked is a bug avoided.",
    "There is no place like 127.0.0.1.",
    "rm -rf is forever. Fortunately, this sandbox is not.",
    "The best code is the code you never had to write.",
    "Premature optimization is the root of all evil. -- Knuth",
    "It works on my machine. -- every developer, ever",
  ];
  const PKGS = {
    base: { ver: "3-2", size: 0.01, desc: "Minimal package set to define a basic Arch Linux installation", core: true },
    websh: { ver: "0.1-1", size: 0.05, desc: "The sandbox shell you are typing into", core: true },
    fastfetch: { ver: "2.40.4-1", size: 1.2, desc: "Like neofetch, but much faster because written mostly in C" },
    tree: { ver: "2.2.1-1", size: 0.06, desc: "A directory listing program" },
    cowsay: { ver: "3.8.4-1", size: 0.06, desc: "Configurable talking cow", cmd: (a) => {
      const lines = wrapText(a.join(" ") || "Moo!");
      const w = Math.max(...lines.map((l) => l.length));
      const box = lines.length === 1 ? [`< ${lines[0].padEnd(w)} >`]
        : lines.map((l, i) => (i === 0 ? "/" : i === lines.length - 1 ? "\\" : "|") + " " + l.padEnd(w) + " " + (i === 0 ? "\\" : i === lines.length - 1 ? "/" : "|"));
      return [" " + "_".repeat(w + 2), ...box, " " + "-".repeat(w + 2),
        "        \\   ^__^", "         \\  (oo)\\_______", "            (__)\\       )\\/\\",
        "                ||----w |", "                ||     ||"].join("\n");
    } },
    "fortune-mod": { ver: "3.24.0-1", size: 1.8, desc: "The Fortune Cookie Program from BSD games", cmd: () => FORTUNES[Math.floor(Math.random() * FORTUNES.length)], bin: "fortune" },
    sl: { ver: "5.05-1", size: 0.03, desc: "Steam locomotive: punishment for mistyping ls", cmd: () => [
      "      ====        ________                ___________",
      "  _D _|  |_______/        \\__I_I_____===__|_________|",
      "   |(_)---  |   H\\________/ |   |        =|___ ___|",
      "   /     |  |   H  |  |     |   |         ||_| |_||",
      "  |      |  |   H  |__--------------------| [___] |",
      "  | ________|___H__/__|_____/[][]~\\_______|       |",
      "  |/ |   |-----------I_____I [][] []  D   |=======|__",
    ].join("\n") },
    htop: { ver: "3.4.1-1", size: 0.4, desc: "Interactive process viewer", cmd: () => [
      "  PID USER      PRI  NI  VIRT   RES  CPU% MEM%  COMMAND",
      "    1 root       20   0  12.4M  3.1M  0.0  0.1  /sbin/init",
      "   42 guest      20   0  88.0M 41.2M  1.3  1.0  websh",
      "   77 guest      20   0  30.1M 12.5M  0.4  0.3  rustc --edition 2024",
      "  101 guest      20   0   4.2M  1.0M  0.0  0.0  htop",
      "(simulated: these processes are not real)",
    ].join("\n") },
  };
  const installed = new Set(["base", "websh", "fastfetch", "tree"]);
  const pkgOf = (cmd) => Object.keys(PKGS).find((k) => (PKGS[k].bin ?? k) === cmd && PKGS[k].cmd);

  function pacman(args) {
    const flags = args.filter((a) => a.startsWith("-")).join("").replace(/-/g, "");
    const targets = args.filter((a) => !a.startsWith("-"));
    const label = (n) => `${n}-${PKGS[n].ver}`;
    const mib = (n) => n.toFixed(2).padStart(6) + " MiB";
    if (flags.includes("Q")) return [...installed].sort().map((n) => `${n} ${PKGS[n].ver}`).join("\n");
    if (flags.includes("Ss") || (flags.includes("S") && flags.includes("s") && !flags.includes("y") )) {
      const q = (targets[0] ?? "").toLowerCase();
      const hits = Object.keys(PKGS).filter((n) => n.includes(q) || PKGS[n].desc.toLowerCase().includes(q));
      if (!hits.length) return "";
      return hits.map((n) => `extra/${n} ${PKGS[n].ver}${installed.has(n) ? " [installed]" : ""}\n    ${PKGS[n].desc}`).join("\n");
    }
    if (flags.includes("Si") || flags.includes("i")) {
      const n = targets[0];
      if (!n || !PKGS[n]) return `error: package '${n ?? ""}' was not found`;
      return [`Repository      : extra`, `Name            : ${n}`, `Version         : ${PKGS[n].ver}`,
        `Description     : ${PKGS[n].desc}`, `Installed Size  : ${PKGS[n].size.toFixed(2)} MiB`].join("\n");
    }
    if (flags.includes("R")) {
      if (!targets.length) return "error: no targets specified (use -h for help)";
      const bad = targets.find((t) => !installed.has(t));
      if (bad) return `error: target not found: ${bad}`;
      const core = targets.find((t) => PKGS[t].core);
      if (core) return `error: failed to prepare transaction (could not satisfy dependencies)\n:: removing ${core} breaks dependency 'websh'`;
      targets.forEach((t) => installed.delete(t));
      return ["checking dependencies...", "", `Packages (${targets.length}) ${targets.map(label).join("  ")}`, "",
        ...targets.map((t, i) => `(${i + 1}/${targets.length}) removing ${t.padEnd(24)} ${bar()}`)].join("\n");
    }
    if (flags.includes("S")) {
      const sync = flags.includes("y") ? [":: Synchronizing package databases...", " core is up to date", " extra is up to date"] : [];
      if (flags.includes("u") && !targets.length)
        return [...sync, ":: Starting full system upgrade...", " there is nothing to do"].join("\n");
      if (!targets.length) return sync.length ? sync.join("\n") : "error: no targets specified (use -h for help)";
      const missing = targets.find((t) => !PKGS[t]);
      if (missing) return `error: target not found: ${missing}`;
      const total = targets.reduce((s, t) => s + PKGS[t].size, 0);
      const lines = [...sync, "resolving dependencies...", "looking for conflicting packages...", "",
        `Packages (${targets.length}) ${targets.map(label).join("  ")}`, "",
        `Total Download Size:   ${total.toFixed(2)} MiB`, `Total Installed Size:  ${(total * 2.5).toFixed(2)} MiB`, "",
        ":: Proceed with installation? [Y/n] y", ":: Retrieving packages..."];
      targets.forEach((t) => lines.push(` ${label(t)}-x86_64`.padEnd(36) + `${mib(PKGS[t].size)}  ${bar()}`));
      lines.push(`(${targets.length}/${targets.length}) checking keys in keyring`.padEnd(46) + bar(),
        `(${targets.length}/${targets.length}) checking package integrity`.padEnd(46) + bar());
      targets.forEach((t, i) => {
        lines.push(`(${i + 1}/${targets.length}) ${installed.has(t) ? "reinstalling" : "installing"} ${t}`.padEnd(46) + bar());
        installed.add(t);
      });
      lines.push(":: Running post-transaction hooks...", "(1/1) Arming ConditionNeedsUpdate...");
      return lines.join("\n");
    }
    return "usage:  pacman <operation> [...]\noperations:\n    pacman -S  <pkg>   install\n    pacman -Syu        upgrade system\n    pacman -Ss <text>  search\n    pacman -Si <pkg>   info\n    pacman -Q          list installed\n    pacman -R  <pkg>   remove";
  }
  commands.pacman = pacman;
  commands.neofetch = commands.fastfetch;

  // Returns { output, clear }. `history` is supplied by the UI.
  function run(line, history = []) {
    line = line.slice(0, 300).trim().replace(/^sudo\s+/, "");
    if (!line) return { output: "", clear: false };

    // Minimal `echo text > file` support.
    const redirect = line.match(/^echo\s+(.*?)\s*>\s*(\S+)$/);
    if (redirect) {
      const t = parent(redirect[2]);
      if (!t || !validName(t.name)) return { output: `websh: cannot write to '${redirect[2]}'`, clear: false };
      if (!t.p.children[t.name] && count(root) >= MAX_NODES) return { output: "websh: sandbox is full", clear: false };
      t.p.children[t.name] = file(redirect[1].slice(0, MAX_FILE) + "\n");
      return { output: "", clear: false };
    }

    const [cmd, ...args] = line.split(/\s+/);
    if (cmd === "clear") return { output: "", clear: true };
    if (cmd === "history") return { output: history.map((h, i) => `${String(i + 1).padStart(3)}  ${h}`).join("\n"), clear: false };
    if (cmd === "echo") return { output: args.join(" "), clear: false };
    const pk = pkgOf(cmd);
    if (pk) return installed.has(pk)
      ? { output: PKGS[pk].cmd(args), clear: false }
      : { output: `websh: ${cmd}: command not found. Install it with: pacman -S ${pk}`, clear: false };
    const gate = { fastfetch: "fastfetch", neofetch: "fastfetch", tree: "tree" }[cmd];
    if (gate && !installed.has(gate)) return { output: `websh: ${cmd}: command not found. Install it with: pacman -S ${gate}`, clear: false };
    if (Object.hasOwn(commands, cmd)) {
      const r = commands[cmd](args);
      return typeof r === "object" ? { output: "", rich: r.rich, clear: false } : { output: r, clear: false };
    }
    return { output: `websh: ${cmd}: command not found. Type 'help'.`, clear: false };
  }

  const prompt = () => {
    const p = abs(cwd);
    return `guest@sandbox:${p === "/home/guest" ? "~" : p.replace(/^\/home\/guest/, "~")}$`;
  };
  const complete = (partial) => {
    const names = Object.keys(commands).concat(["clear", "history", "echo", "sudo"],
      Object.keys(PKGS).filter((k) => installed.has(k) && PKGS[k].cmd).map((k) => PKGS[k].bin ?? k));
    const dirNode = lookup(cwd);
    const files = dirNode ? Object.keys(dirNode.children) : [];
    return names.concat(files).filter((n) => n.startsWith(partial));
  };

  return { run, prompt, complete };
}
