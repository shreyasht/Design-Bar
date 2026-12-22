# Security policy

Design Bar runs on your own computer and starts command-line tools for you, so security reports are
taken seriously.

## Reporting a vulnerability

Please report it privately: on GitHub, open the repository's **Security** tab and choose
**Report a vulnerability**. Don't open a public issue for it. Include what you found, how to reproduce
it, and what someone could do with it. You'll get an answer as soon as a maintainer can look.

## What counts

Examples: a web page that can make the local bridge run a command or read or write files; a way past
the `Host`/`Origin` checks or the home-folder path checks; leaking prompts, audio or files anywhere
other than the user's own AI tool; anything that reads an AI tool's credentials.

## Built-in protections

The bridge listens on `127.0.0.1` only, checks `Host` and `Origin`, takes the AI command only from the
local config file, runs commands without a shell, and keeps backups and scorecards inside your home
folder. Every push is scanned with CodeQL, dependency audits (npm and pip) and gitleaks. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#safety-rails-in-the-bridge).
