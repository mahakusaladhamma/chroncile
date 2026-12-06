# ChronicleDesk research

The desktop Storyteller can propose one lookup for the current turn. Verify the exact query before choosing **Approve lookup**. Public search sends that query to the engines configured in SearXNG; it does not transmit the chat, character sheet, journal or rule excerpts. The response is shown under **Research sources**, separate from the journal, with the turn still open. Search snippets are leads, not verified evidence. No search runs automatically, no links are fetched automatically, and no search changes rules or chronicle state.

## Local rules

For the structured V20 Core corpus, run `./research/Install-V20Corpus.ps1 -SourceDirectory <VTM20_LLM folder>`. The installer copies only the validated JSONL index into local application data. ChronicleDesk ranks sections and cites book/PDF pages, using in-text page breaks and unique matches against the chapter files, where available. It prefers this source to raw extracted text, never sends it to SearXNG, and neither Git nor the packaged app contains the book. In the V20 Rules dialog, use **Search full local V20 book** to look up passages without asking the model. In local solo play, a plain V20 rules question (for example about a named Discipline power, Generation, blood points or Willpower) offers this lookup directly before the Storyteller is asked. Nothing is searched until you choose **Approve lookup**. The answer is saved as an out-of-character journal entry with its book and PDF page; the scene, clock and resources stay unchanged.

As a fallback, place only approved UTF-8 text sources in `%LOCALAPPDATA%\ChronicleDesk\Rules`. The bridge only searches top-level `.txt` files there. It ignores links and files outside the folder. For PDFs you own, use `pdftotext -layout -enc UTF-8 input.pdf output.txt` locally. Keep page breaks if you want PDF page references (these are PDF page indexes, not necessarily printed page numbers). Never add private source text to Git, or send excerpts to a public search engine. Rule excerpts are passed only to the local ChronicleDesk model. If using the OpenCode MCP, use a local model for the same privacy.

## SearXNG

### Podman on Windows

With Podman and WSL 2 installed, run from the repository root in PowerShell:

    podman machine init --cpus 2 --memory 2048 --disk-size 12 chronicledesk-search
    .\research\Start-SearxNG-Podman.ps1

Run the script again after a reboot to start the machine and container. It uses a dedicated rootless Podman connection and publishes only 127.0.0.1. To stop the dedicated machine: `podman machine stop chronicledesk-search`.

### Docker-compatible Compose alternative

Install and start a Docker-compatible runtime first. From the repository root in PowerShell:

    $env:SEARXNG_SECRET = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    docker compose -f research/compose.yaml up -d
    curl.exe -fsS http://127.0.0.1:8888/healthz

Create and keep a separate local secret for any persistent deployment. The instance is bound to the PC, not the LAN; paired ChronicleDesk clients use the authenticated desktop bridge. The app expects the fixed loopback port 8888. If an engine rate-limits or fails, SearXNG may return no usable results.

## OpenCode

Run OpenCode from the repository root with `$env:OPENCODE_CONFIG = (Resolve-Path research/opencode.json).Path` for the supplied standalone config. If you already have a project config, merge just the MCP entry and the two ask-permissions rather than replacing it. The bridge must already be running. If ChronicleDesk picked a port other than 4173, set `$env:CHRONICLE_DESK_PORT` to the port shown by its tray. The MCP exposes two search tools, no filesystem paths, writes, shell, or URL fetch. Keep both permission prompts enabled. ChronicleDesk itself uses the same bridge directly, so it does not need OpenCode installed.

References: [SearXNG container](https://docs.searxng.org/admin/installation-docker), [search API](https://docs.searxng.org/dev/search_api.html), [OpenCode MCP](https://opencode.ai/docs/mcp-servers), [OpenCode permissions](https://opencode.ai/docs/permissions).
