# 🎅 Amigo Invisible

Secret Santa draw that runs entirely in the browser: no server, no database, no accounts. Hosted for free on GitHub Pages.

- Several independent groups (e.g. Family and Friends), each with its own budget, date, participants and exclusions.
- The draw respects exclusions (couples, siblings) and fails with a clear message when they make it impossible.
- Each participant gets a private link, sent with one click through WhatsApp (`wa.me`, free, no API). The link carries its own result, so nothing is stored online.
- The organiser's data lives in their browser's `localStorage`, with JSON export/import as a backup.

The result inside a link is masked so it is not readable in a chat preview, but it is not encrypted: whoever has a link can see that result.

## Usage

1. Open the site, pick a group tab, add participants (WhatsApp number with country code) and exclusions.
2. Press **Sortear**.
3. Press **WhatsApp** next to each person: WhatsApp opens with the message and their link ready to send.

## Development

No build step. Serve the folder and open it:

```bash
python3 -m http.server 8765   # http://localhost:8765
npm test                      # draw algorithm and link codec
```

Inspired by [Rodaviva29/secret-santa](https://github.com/Rodaviva29/secret-santa).
