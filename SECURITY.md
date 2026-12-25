# Security policy

Solve Out Loud runs on your own computer and starts command-line tools for you, so security reports are
taken seriously.

## Reporting a vulnerability

Please report it privately: on GitHub, open the repository's **Security** tab and choose
**Report a vulnerability**. Don't open a public issue for it. Include what you found, how to reproduce
it, and what someone could do with it. You'll get an answer as soon as a maintainer can look.

## What counts

Examples: a web page that can make the local bridge run a command or code, or read or write files; a way past
the `Host`/`Origin` checks or the home-folder path checks; leaking prompts, audio or files anywhere
other than the user's own AI tool; anything that reads an AI tool's credentials; on macOS, a way for
code in a coding interview to reach the network, read files in the home folder or write outside its
temporary folder; on any system, a way for it to outlive its run. On Linux and Windows that code isn't
walled off from your files or the network, which is [documented](docs/ARCHITECTURE.md#running-your-code)
and not a vulnerability by itself.

## Built-in protections

The bridge listens on `127.0.0.1` only (scorecards on your phone use a separate read-only server, off until
you switch it on and behind a code), checks `Host` and `Origin`, takes the AI command only from the
local config file, runs commands without a shell, and keeps backups and scorecards inside your home
folder. Code from a coding interview runs only for the app itself, with limits and a clean environment,
and on macOS inside the system sandbox. Every push is scanned with CodeQL, dependency audits (npm and pip) and gitleaks. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#safety-rails-in-the-bridge).
