# PLMS – User manual

Personal Library Management System, version 1.0 · Coastline Software

PLMS helps you keep track of your home collection of books and DVDs. You can lend copies to friends and family, take
reservations and fines, keep lists, and follow your own reading and viewing progress. This manual follows the
librarian, Ayşe, through a normal week. Each screen is shown as it looks on a computer; the phone version is in the same
folder (`manual/NN-…-phone.png`).

**Contents**

1. [Getting PLMS](#1-getting-plms)
2. [Logging in](#2-logging-in)
3. [The dashboard](#3-the-dashboard)
4. [The catalog](#4-the-catalog)
5. [Lending and returning](#5-lending-and-returning)
6. [Reservations and fines](#6-reservations-and-fines)
7. [Patrons](#7-patrons)
8. [Reading and viewing progress](#8-reading-and-viewing-progress)
9. [Lists](#9-lists)
10. [Reports](#10-reports)
11. [Settings](#11-settings)
12. [The patron's own account](#12-the-patrons-own-account)
13. [Working offline and on several devices](#13-working-offline-and-on-several-devices)
14. [Questions and problems](#14-questions-and-problems)

---

## 1. Getting PLMS

PLMS runs in any modern browser at the address of your PLMS server. There are three ways to use it:

| Way | How |
|---|---|
| **In the browser** | Open the address, e.g. `https://plms.example.com`, in Chrome, Edge, Firefox or Safari. |
| **Installed app (PWA)** | On the dashboard, the card *Install PLMS* shows an **Install app** button where the browser supports it (Chrome, Edge, Android). On an iPhone: *Share → Add to Home Screen*. The app then opens in its own window and works offline. |
| **Windows desktop app** | Run `PLMS Setup 1.0.0.exe`. The app connects to `http://localhost:8080` by default; if it cannot reach a server, it asks for the **Server address**. You can change the address at any time in the menu *PLMS → Server address…*. |

## 2. Logging in

![Login](manual/01-login-desktop.png)

- **New library:** *Create an account*, enter your name, e-mail address and a password (at least 8 characters). PLMS
  sends you an e-mail; click the link in it to confirm the address. Your library is ready with the default rules.
- **Log in:** e-mail address and password. After three wrong passwords, logging in is blocked for 60 seconds.
- **Forgot password?** PLMS e-mails a link that is valid for 30 minutes and can be used once.

## 3. The dashboard

![Dashboard](manual/02-dashboard-desktop.png)

The first page after logging in shows the whole library at a glance:

- **Counts:** books, DVDs, copies on loan, overdue loans, reservations and open fines. Each count opens the list
  behind it.
- **Search, Add item, Lend, Return:** the most frequent actions.
- **Due soon:** loans that end in the coming days.
- **Notifications:** the newest notifications; all of them are under the bell 🔔 at the top.
- **Currently reading / watching:** your books and DVDs in progress.
- **System status:** whether the server and the database can be reached.

On a phone, the menu is at the bottom: **Home, Catalog**, the **scan** button in the middle, **Lists** and **More**.

## 4. The catalog

![Catalog](manual/03-catalog-desktop.png)

**Catalog** lists all books and DVDs. Search by title, author or director, ISBN, genre or tag; upper and lower case
and Turkish letters (ı, İ, ş…) do not matter. The filters narrow the list: type, genre, availability, condition, list,
progress.

### Adding a book or DVD

![Add item](manual/04-add-item-desktop.png)

1. **Add item**, choose *Book* or *DVD*.
2. Enter the ISBN – type it, use a USB barcode scanner, or tap the camera icon to scan it with the phone camera.
3. **Find online details** fetches the details from Google Books (books) or OMDb (DVDs). You see the found values next to
   yours and choose which ones to take over. If there is no answer within 5 seconds, simply enter the details yourself.
4. Enter the first copy: shelf, condition, acquisition date. **Save**.

If the ISBN is already in the catalog, PLMS says so and offers to add **another copy** instead of a second book.

*OMDb needs a free API key: Settings → Online details.*

### The item page

![Item](manual/05-item-desktop.png)

The item page shows the details, your rating (stars), your progress, the lists the item is in, its **copies** with
their status (*Available, On loan, Held, Lost…*) and the loan history. **Edit**, **Refresh info** (online details again)
and **Remove** are at the top. An item with a copy on loan cannot be removed; PLMS tells you why.

## 5. Lending and returning

![Lend](manual/06-lend-desktop.png)

**Lend** (on a copy, on the dashboard or by scanning): choose the patron. PLMS checks before you confirm:

- the patron is active and not blocked,
- the patron has not reached the loan limit,
- the copy is available (or held for exactly this patron).

The due date follows the loan period of your rules. **Lend copy** confirms.

![Loans](manual/07-loans-desktop.png)

**Loans** lists the active, overdue and returned loans.

- **Return:** choose the condition of the copy; if it is late, PLMS shows the fine (late days × daily rate, after the
  grace period) and adds it to the patron. If someone has reserved the item, the copy is **held** for them.
- **Renew:** the due date moves on by one loan period; not possible when the renewal limit is reached, when another
  patron is waiting for the item (reservation) or when the patron is blocked.
- **Lost:** marks the copy lost and can add a replacement fine.

## 6. Reservations and fines

![Reservations](manual/08-reservations-desktop.png)

When all copies of an item are on loan, a patron can **reserve** it and waits in the queue. When a copy comes back,
it is **held** for the first patron in the queue for the number of days in your rules; PLMS notifies you (and the
patron by e-mail, if turned on). A hold that is not collected expires and passes to the next patron.

![Fines](manual/09-fines-desktop.png)

**Fines** shows the open and settled fines. **Pay** records a payment (also a partial one); **Waive** cancels a fine. A
patron whose unpaid fines exceed the threshold of your rules is **Blocked** and cannot borrow until the fines are paid.

## 7. Patrons

![Patron](manual/10-patron-desktop.png)

**Patrons** are the people who borrow from you. A patron needs a name and an e-mail address or a phone number. The
patron page shows the active loans and how many more are allowed, reservations, fines and the history.

- **Deactivate:** only when the patron has no active loans and no unpaid fines; PLMS lists what is still open.
  **Reactivate** brings the patron back.
- **Delete personal data** (KVKK), for a deactivated patron: removes the name, e-mail address and phone number on all
  devices; the loan history stays without the name.
- **Self-service login:** see [section 12](#12-the-patrons-own-account).

## 8. Reading and viewing progress

![Progress](manual/11-progress-desktop.png)

On every item page, the **Progress** card follows your own reading (pages) or viewing (minutes).

![Log session](manual/12-log-session-desktop.png)

**Log session:** how many pages you read (or minutes you watched) and for how long. PLMS shows the percentage, the
estimated time left at your pace and notifies you at the milestones 25 %, 50 % and 75 %. At 100 % the item is
*Completed* and PLMS asks for your rating and review. **History** lists the sessions; **Restart** begins a new round.

Optional **reading reminders** (Settings) remind you of a book or DVD you have not continued for a while.

## 9. Lists

![List](manual/13-list-desktop.png)

**Lists** are your own collections, e.g. *Sci-Fi Weekend*. Add items from the item page (**Add to list**) or from the
list (**Add items**). Sort by title, creator, date added, your rating or your own order (move items up and down). **Suggestions** proposes
items of the same genres and creators that are not yet in the list.

## 10. Reports

![Reports](manual/14-reports-desktop.png)

**Reports**: inventory, overdue loans, outstanding fines, most borrowed items, patron history and reading statistics,
each for a period you choose. **Print** gives a clean page (or a PDF with the browser's *Save as PDF*).

## 11. Settings

![Settings](manual/15-settings-desktop.png)

| Card | What you can do |
|---|---|
| **Account** | Your details, log out, delete the account. |
| **Change password** | A new password; your other devices are logged out. |
| **Library policy** | Loan period, loan limit, renewals, grace period, daily fine, block threshold, hold days, reading reminder interval. A change applies to new loans; existing loans keep their rules. |
| **Notifications** | Notifications of this device (also when PLMS is closed), e-mail reminders to patrons, reading reminders. |
| **Patron self-service** | Let patrons log in to their own account. |
| **Online details** | OMDb key, optional Google Books key. |
| **Synchronisation** | Last synchronisation, changes waiting, **Synchronise now**. |
| **Devices** | All devices you are logged in on; **Sign out** a device you lost. |
| **Data** | **Back up** to a file, **Restore from a file**, automatic daily backups (the last 7), CSV export (catalog, patrons, loans) and catalog import. |
| **Developer tools** | Only on a system started for trying or testing (`docker compose up`, `pnpm start`, `pnpm dev`): move the date of the library (**+1 day**, **+7 days**, **Set date**, **Back to today**) to see due dates, overdue loans, fines, holds and reminders without waiting. |

## 12. The patron's own account

![Patron account](manual/16-patron-account-desktop.png)

When *Patron self-service* is on, open a patron's page → **Self-service login** → **Invite**. The patron receives an
e-mail, chooses a password and logs in at the same address as you. The patron sees only:

- **My account:** own loans with due dates (**Renew** where the rules allow it), reservations and the place in the
  queue, unpaid fines;
- **Catalog:** which items are available, and **Reserve** for items that are all on loan.

The patron never sees other patrons, your notes or ratings. **Remove login** takes the login away again; turning
self-service off logs out all patrons.

## 13. Working offline and on several devices

- Every device keeps a copy of your library. Without internet, PLMS keeps working: the badge at the bottom of the menu
  shows **OFFLINE**, and an orange band tells how many changes are waiting. When the connection returns, the changes
  are sent and the badge shows **ONLINE**.
- Changes reach your other devices within a few seconds.
- Not available offline: creating an account, password reset, online details, e-mails.
- **Conflicts:** if two devices changed the same thing while offline (e.g. both lent the last copy), PLMS shows a
  orange band; **Resolve** shows both versions and you choose the one to keep.
- **Logging out** removes the library from the device. If there are changes that were not sent yet, PLMS warns you
  first.

## 14. Questions and problems

| Problem | What to do |
|---|---|
| *"The desktop app says PLMS cannot reach its server."* | Check the internet connection and the **Server address**; **Open** tries again. |
| The confirmation or invitation e-mail does not arrive. | Look in the spam folder; on the login page, **Send the confirmation e-mail again**. Invitations: **Send again** on the patron page. |
| Online details find nothing. | Check the ISBN; for DVDs enter the OMDb key in Settings. You can always enter the details yourself. |
| A patron cannot borrow. | The lend window lists the reason: inactive, blocked by fines, or loan limit reached. |
| Something was deleted by mistake. | Settings → Data → **Restore from a file** or an automatic backup (before restoring, PLMS saves the current state). |

Every error message in PLMS says what went wrong and what to do next.
