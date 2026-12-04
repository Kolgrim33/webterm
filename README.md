# webterm

A terminal that lives in your browser. It has a fake filesystem, a small shell, `fastfetch`, and a pretend `pacman` that "installs" packages. Nothing runs on a real machine and everything resets when you reload.

**Live:** https://web-term.web.app

![webterm demo: fastfetch, then installing cowsay with pacman and running it](docs/demo.gif)

## What you can do

```
fastfetch                 system info with the logo (also: neofetch)
ls  cd  pwd  tree         move around the sandbox filesystem
cat  touch  mkdir  rm     read, create and remove files
echo hello > note.txt     write a file
sudo pacman -S cowsay     "install" a package, which unlocks a command
help                      everything else
```

Tab completes commands and file names, the up and down arrows walk through history, and Ctrl+L clears the screen.

### The pacman simulation

`pacman` prints realistic output but downloads nothing. Installing a package adds a real command to the shell; until you install it, the command says it isn't found.

| Package | Gives you |
| --- | --- |
| `cowsay` | a talking cow |
| `fortune-mod` | `fortune` |
| `sl` | a steam locomotive |
| `htop` | a fake process table |

Supported: `-S`, `-Syu`, `-Ss`, `-Si`, `-Q`, `-R`, and a leading `sudo`. The core packages `base` and `websh` can't be removed, same as on a real system.

## How it is built

The repo holds two things:

- **`public/`** is the site that is deployed. It is plain HTML and ES modules with no build step. `sandbox.js` is the whole shell and filesystem, `index.html` is the page, `analytics.js` is the opt-in analytics.
- **`src/main.rs`** is a small [axum](https://github.com/tokio-rs/axum) server that serves `static/index.html` and answers commands on `POST /api/cmd`. Input is only matched against a fixed command table and is never executed.

The Firebase site does not use the Rust server, because Firebase Hosting only serves static files. So the live terminal is JavaScript, and the Rust server is the self-hosted variant.

Output is added to the page with `textContent` and DOM nodes, never `innerHTML`, so nothing you type can be interpreted as markup.

## Run it

The static site, no tools needed beyond Python:

```sh
python3 -m http.server -d public 8000
# open http://localhost:8000
```

The Rust server:

```sh
cargo run
# listens on 127.0.0.1:3000; set BIND=0.0.0.0:8080 to change it
```

## Deploy

`firebase.json` defines two hosting sites. `web-term` serves `public/`, and `webterm-31793` redirects to it.

```sh
firebase deploy --only hosting --project webterm-31793
```

## Privacy

Analytics is off until you accept the banner or run `analytics on`. When on, it records command names only, never anything typed after them. Nothing is loaded from Google before you agree, and `analytics off` turns it back off.

## License

[MIT](LICENSE)
