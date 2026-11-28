# Security Policy

## Reporting a vulnerability

Email **maatram97@gmail.com** with `SECURITY` in the subject. Please do not open a public
issue — the app holds student accounts and school class rosters.

Include what you found, how to reproduce it, and what an attacker could do with it. You'll
get a reply as soon as we can; this is a student project, not a company, so allow a few days.

Please don't test against other people's accounts, other schools' class codes, or the live
study rooms. Use your own account.

## Areas worth looking at

- **Firestore rules.** `firestore.rules` is in the repo. Reads and writes that should be
  scoped to one user or one class are the highest-value target.
- **Class codes.** Six characters. Joining a class you were not invited to is a real bug.
- **Study rooms.** Sync runs over a public MQTT broker, but all room payloads are
  end-to-end encrypted in the browser with AES-256-GCM (PBKDF2-derived key from the room code)
  and published to a SHA-256 hashed topic (`maatram/r/<hash>`). Anyone who is given the room
  code can derive the key and join; anything that leaks room contents without the code is a
  valid finding.
- **The Android accessibility service.** It can read window state and send global actions.
  Anything that lets another app drive it, or that leaks what the user opened, matters.

## Blocking an abusive IP

The three serverless endpoints (`/api/focuz`, `/api/link`, `/api/ratings`) refuse any address listed in the
`BLOCKED_IPS` environment variable (Vercel -> Settings -> Environment Variables; comma separated, exact IPs or
IPv4 ranges like `198.51.100.0/24`, nothing smaller than /8). It is empty by default. Don't ban a school or
mobile-carrier range, since many students share one address. Website bans on accounts are done with
`banned: true` on the user document in the Firebase console. VPN users are not unmasked or blocked as a class:
that cannot be done reliably from a website and would lock out honest students.

## Known and accepted

- The Firebase **web** config is public. That is how Firebase works; the protection is in
  the Firestore rules.
- Screen-time figures are entered by the user and are not verified.
- The parental-controls panel is a settings UI. It does not restrict the device, and the
  page says so.
