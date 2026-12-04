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
        row("Packages", "0 (it's a sandbox)"),
        [],
        palette.map((c) => ["███", c]),
      ];
      return { rich: { logo: "logo.svg", lines } };
    },
  };
  commands.neofetch = commands.fastfetch;

  // Returns { output, clear }. `history` is supplied by the UI.
  function run(line, history = []) {
    line = line.slice(0, 300).trim();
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
    const names = Object.keys(commands).concat(["clear", "history", "echo"]);
    const dirNode = lookup(cwd);
    const files = dirNode ? Object.keys(dirNode.children) : [];
    return names.concat(files).filter((n) => n.startsWith(partial));
  };

  return { run, prompt, complete };
}
