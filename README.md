# 🎅 Amigo Invisible

Secret Santa draw that runs entirely in the browser: no server, no database, no accounts. Hosted for free on GitHub Pages.

- Several independent groups (e.g. Family and Friends), each with its own budget, date, participants and exclusions.
- The draw respects exclusions (couples, siblings) and fails with a clear message when they make it impossible.
- Nobody but the giver can see their result, not even the organizer. Opening the invite link makes the participant's phone create a key pair and keep the private key in its own storage; the participant sends the public key back over WhatsApp with one tap. Each result is encrypted (ECDH P-256 + AES-GCM) for its giver's public key, so a result link opens only on that phone and browser. A forwarded link, or one opened by the organizer, shows a lock.
- Links are sent through WhatsApp with `wa.me` (free, no API). Nothing is stored online: the organizer's data lives in their browser's `localStorage`, with JSON export/import as a backup.

Limits: a participant who clears their browser data or changes phone between invite and result has to be invited again, and the group redrawn. Safari can delete site data after 7 days without a visit, so run invites and the draw within the same few days. The organizer's browser computes the draw, so an organizer who edits the code could still cheat; the app only guarantees that the result is never stored or shown in plain text.

## Usage

1. Open the site, pick a group tab, set your WhatsApp number, and add participants (WhatsApp number with country code) and exclusions.
2. Press **Invitar** next to each person. They open the link and send you back a message with their code.
3. Paste those messages into **Códigos recibidos**. When everyone has 🔑, press **Sortear**.
4. Press **Enviar resultado** next to each person.

## Development

No build step. Serve the folder and open it:

```bash
python3 -m http.server 8765   # http://localhost:8765
npm test                      # draw algorithm and link codec
```

Inspired by [Rodaviva29/secret-santa](https://github.com/Rodaviva29/secret-santa).
