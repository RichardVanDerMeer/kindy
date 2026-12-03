# Kindy — security and privacy notes

Status after the review of 27 September 2026. Kindy is an Android app that
keeps personal data about the user's contacts, so the rules below are
requirements, not suggestions. Tests enforce the ones marked (test).

## Google Contacts

**Kindy never deletes a Google contact.** There is no code path to the People
API's delete calls, and a test fails if one appears in the Android plugin or
the gateway (test). Deleting or archiving a person in Kindy never touches
Google. Revoking access only revokes Kindy's token.

**Kindy only changes what the user changed.** Every queued change records the
fields the user edited (`SyncOperation.fields`). A sync writes only those
fields, so a new birthday can never overwrite a name or phone number that was
changed in Google in the meantime (test). Within a changed field:

- phone numbers, email addresses and events that Kindy did not write are kept,
  including their Google labels (test);
- a name update changes only first and last name and keeps middle names,
  prefixes and phonetic names (test);
- fields the user marked "keep in Kindy only" are never written (test).

**Kindy only writes the linked contact, in the linked account.**

- The contact is addressed by the resource name stored when it was linked,
  validated on the Android side (`^people/[A-Za-z0-9_-]+$`).
- Kindy reads the contact first and updates with that exact `etag`, so a
  contact that changed in between is refused instead of overwritten.
- A contact linked under another Google account is never written with the
  current account's access (test).

Residual risk: "Also save in Google Contacts" on a new person can create a
duplicate if that person already exists in Google without being linked.

## Data on the device

- The database is SQLite encrypted with a random key held in the Android
  Keystore; the key never leaves the device.
- Android backup and device transfer are switched off; Kindy's own backup to
  the user's Google Drive is used instead (ADR 0002). That backup is protected
  by the Google account, not by an extra password — a deliberate choice.
- Google tokens live only in memory on the native side, are refreshed silently
  when they expire and are never stored or logged.
- `FLAG_SECURE` keeps Kindy out of screenshots and the recent-apps preview.
- The optional app lock uses biometrics or the device credential.
- No analytics, no crash reporting, no logging of personal data.

## Home-screen widgets and launcher search

- The widgets only read small snapshots the app prepares. "Coming up" gets
  dates, titles and opaque person ids. Favourites, Circles and Person get
  names, initials, circle names, the next date per person and web photo
  addresses. No notes, numbers or addresses.
- "Hide names" replaces titles in "Coming up" with the kind of item and drops
  details and places (test).
- **With the app lock on, no names leave the app.** "Coming up" hides names,
  and the people snapshot is sent empty (test). The other widgets then only say
  "open Kindy", and every person shortcut is removed from the launcher.
  Shortcuts the user pinned are disabled.
- Launcher search: up to about fifteen people (favourites first, then close
  people, never the user or someone who died) are published as app shortcuts.
  The launcher shows these in its search and in the menu of the Kindy icon.
- Photos for widgets and shortcuts are only downloaded from `https` addresses,
  at most 3 MB, and kept in the app's cache. Photos stored inside Kindy are
  not shared.
- Choosing the person for a Person widget happens in a small screen that, like
  Kindy, blocks screenshots.
- Widget and shortcut taps open `kindy://` links. Only `kindy://upcoming`,
  `kindy://people`, `kindy://people/<id>`, `kindy://circles` and
  `kindy://circles/<id>` are accepted (test). The main activity has no public
  `VIEW` intent filter.

## Notifications

- Notifications are local: Kindy schedules them on the phone itself, with no
  server and no push service. They are planned again after every change and
  whenever Kindy comes back to the front, at most 64 over the next 45 days.
- What a notification says is prepared in the app, like the widget snapshot.
  "Hide names" leaves only the type and the day ("Birthday · Today") and
  "Open Kindy for details": no names, memo texts, appointment titles or
  places (test).
- **With the app lock on, notifications never contain names**, whatever the
  user chose, and a tap opens Upcoming instead of a person.
- Each notification is marked private for the lock screen: on a secured
  phone set to hide sensitive content, Android shows only that Kindy has one.
- Kindy asks for the notification permission only when the user turns a type
  on or taps "Allow notifications" in Settings. Dates and memos use inexact
  alarms, which Android may deliver up to an hour late.
- Appointment reminders go off on the minute once the user taps "Allow exact
  timing" (Android's "Alarms & reminders" setting, `SCHEDULE_EXACT_ALARM`).
  Kindy only opens that setting on this tap, and without it schedules
  appointments inexactly too.
- Taps open `kindy://` links, checked like widget links.

## Web content inside the app

- The production build ships a Content Security Policy: only Kindy's own
  scripts, no inline scripts, images only from the app, data URLs and Google's
  photo host.
- No `v-html`; all text is escaped by Vue.
- Links from user input or a restored backup (wish-list links) are limited to
  `http(s)` so `javascript:` or `intent:` links cannot run (test).
- Search terms are reduced to letters and digits before they reach SQLite FTS.

## Permissions

| Permission                   | Why                                | When asked          |
| ---------------------------- | ---------------------------------- | ------------------- |
| Google Contacts (read/write) | Import, write back dates and edits | Connect Google      |
| Google Drive app folder      | Backup and restore                 | Connect Google      |
| Calendar (read/write)        | Link and plan appointments         | Connect calendar    |
| Biometrics                   | App lock                           | Turning the lock on |
| Notifications                | Reminders for dates and memos      | Turning one on      |
| Alarms & reminders           | Appointment reminders on time      | Tapping "Allow"     |

## Known open points

- Google OAuth verification is required before a public release (sensitive
  scopes).
- The Android code has not been compiled or tested on a device yet.
- `pnpm audit` reports one moderate issue in a Capacitor CLI dependency
  (`xcode` → `uuid`); it is a build tool for iOS projects and not part of the
  app.
