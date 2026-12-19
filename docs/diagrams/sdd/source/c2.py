def build(D):
    D.h1('Proposed software architecture')
    D.p('This section documents the system design model of PLMS, from a bird’s-eye view of the architecture to the '
        'boundary conditions.')

    # ------------------------------------------------------------------------------------------------ 3.1
    D.h2('Overview')
    D.p('PLMS combines three architectural styles (Figure 3.1):')
    D.bullets([
        '**Client/server with a local-first client.** The PLMS Client is a single-page progressive web application. '
        'It keeps a complete copy of the library of the logged-in account in the IndexedDB database of the browser, '
        'shows all data from this copy and applies every change to it at once. The PLMS Server holds the authoritative '
        'copy of every library in PostgreSQL. Client and server communicate only over HTTPS through a REST interface '
        'that exchanges JSON (NFR-32) and through a stream of live update events.',
        '**Layered server.** The server consists of four layers that correspond to the object '
        'kinds of the analysis model: the *web* layer contains the boundary objects (REST controllers), the '
        '*application* layer the control objects (one per use case or group of use cases), the *domain* layer the '
        'entity objects and the business rules, and the *infrastructure* layer the JDBC repositories and the gateways '
        'to external systems. Dependencies only point downwards: the web layer calls the control objects, '
        'and the control objects use the domain objects and the repositories. The gateways to external systems are '
        'inverted: the application layer declares their interfaces and the infrastructure implements them. The domain '
        'layer depends on no other layer.',
        '**Command-based synchronisation (repository style).** Devices do not write rows of the central database. '
        'Every change is a command, such as LendCopy or LogSession, that is applied on the device, stored in an '
        'outbox and sent to the server, which checks it again with the same rules and applies it in one transaction. '
        'Each change of the central data receives a library-wide version number; devices fetch everything newer than '
        'the version they have.',
    ])
    D.p('Table 3.1 assigns the functionality of the RAD to ten subsystems. A subsystem is a vertical slice with '
        'packages in several layers of the server and a feature module in the client (Section 3.2).')
    D.table(['Subsystem', 'Responsibility', 'Use cases'], [
        ['ACC – Accounts and Access', 'Registration, login and login blocking, sessions per device, passwords, device '
         'list and remote sign-out, patron self-service logins.', 'UC-1, UC-20 – UC-22, UC-24'],
        ['CAT – Catalog', 'Media items (books, DVDs), copies and their history, search and filters, duplicate detection, '
         'barcode input, lost and found copies.', 'UC-3, UC-5, UC-6'],
        ['META – Online Metadata', 'Lookup of book and DVD details at Google Books and OMDb, API keys, review of the found values.', 'UC-4'],
        ['CIRC – Circulation', 'Patrons, lending, returning and renewing, reservations and holds, fines, payments, '
         'waivers and the blocked standing of patrons.', 'UC-2, UC-7 – UC-12'],
        ['NOTIF – Notifications', 'Hourly checks, notifications (Observer pattern), device push notifications and e-mail reminders.', 'UC-16'],
        ['PERS – Personal Collection', 'Custom lists, suggestions, ratings, reading and viewing progress, milestones and reading reminders.', 'UC-14, UC-15'],
        ['REP – Reports and Inventory', 'Inventory view, dashboard figures and the five reports, computed on the device.', 'UC-13, UC-17'],
        ['DATA – Policy and Data', 'Library policy, developer clock, backup and restore, automatic backups, CSV export and import.', 'UC-18, UC-19'],
        ['SYNC – Synchronisation', 'Local store, outbox, command processing, change feed, live updates, conflicts and rejected changes.', 'UC-23'],
        ['PLAT – Platform Services', 'Application shell, HTTP client, error format, security filters, configuration, scheduling, system status.', '(all)'],
    ], [4.4, 8.6, 3.0], title='Table 3.1 – Subsystems of PLMS', first_bold=True, size=8)
    D.fig_page('3.01-architecture-overview', 'Figure 3.1: Architecture overview – client and server subsystems, layers and external systems (UML component diagram)')
    D.portrait_again()

    # ------------------------------------------------------------------------------------------------ 3.2
    D.h2('Subsystem decomposition')
    D.p('The decomposition follows two principles. Horizontally, the server is divided into the four layers '
        'described above (Figure 3.2) and the client into screens, feature modules and core services (Figure 3.3). '
        'Vertically, each layer is divided into packages that correspond to the subsystems of Table 3.1, so that a '
        'change of one functional area stays inside one package per layer. The Java package root is '
        'com.coastline.plms; the client code is in client/src.')
    D.p('**Coupling.** Subsystems depend on each other only in the directions shown in Table 3.2. The '
        'following interfaces are declared by the subsystem that needs a service and implemented by the subsystem that '
        'provides it; they keep the subsystems independent of each other:')
    D.bullets([
        '**CommandHandler, ChangeSource and LibraryCheck** (package sync): every functional package registers a '
        'handler for its commands, a source for its changes and, if needed, a periodic check. SyncControl knows only '
        'these interfaces, so the synchronisation protocol does not change when a module is added.',
        '**ObligationSource** (package patron): the open loans and the unpaid fines of a patron are reported by '
        'LoanObligations and FineObligations; PatronControl does not depend on lending and fines.',
        '**NotificationObserver** (package notification): push and e-mail delivery are observers of the '
        'NotificationCenter (Observer pattern, NFR-16).',
        '**MailGateway, BookMetadataGateway, FilmMetadataGateway, PushGateway**: interfaces of the application layer '
        'that are implemented in the infrastructure layer (Adapter pattern); the tests replace them with fakes.',
    ])
    D.table(['Subsystem', 'Uses (and through which interface or class)'], [
        ['ACC', 'PLAT (security filters, configuration); NOTIF/mail (MailGateway via AccountMails); CIRC (Patron, for invitations); SYNC (CurrentUser in every CommandContext)'],
        ['CAT', 'SYNC (CommandHandler, ChangeSource); NOTIF (NotificationCenter – low stock); CIRC (HoldFinder – a found copy may be held); PERS (ListControl.removeEverywhere)'],
        ['META', 'PLAT (JsonHttp); DATA (API keys stored with the library)'],
        ['CIRC', 'SYNC; CAT (CatalogControl.changeForLoan, changeStatus); NOTIF (NotificationCenter); DATA (LibraryPolicy, LibraryClock)'],
        ['NOTIF', 'SYNC (LibraryCheck, ChangeSource); PLAT (scheduling, Web Push and SMTP gateways)'],
        ['PERS', 'SYNC; CAT (MediaItem: page count, runtime, rating); NOTIF (milestones, reading reminders)'],
        ['REP', 'SYNC (local store only) – no server component'],
        ['DATA', 'SYNC (SyncControl.change for restore and import); CAT (CatalogControl for imported items)'],
        ['SYNC', 'PLAT (persistence, live updates); the functional subsystems only through CommandHandler, ChangeSource and LibraryCheck'],
        ['PLAT', '– (lowest level)'],
    ], [2.2, 13.8], title='Table 3.2 – Dependencies between subsystems', first_bold=True)
    D.p('Two pairs of subsystems know each other in both directions. CAT and CIRC: lending changes the status of a '
        'copy, and a found copy may be held for a waiting patron; the second direction is reduced to the interface '
        'HoldFinder, which CAT declares. CAT and PERS: lists and progress refer to media items, and an item that is '
        'removed from the catalog must disappear from all lists; this is a single call '
        '(ListControl.removeEverywhere) in the same transaction, which was accepted for the sake of consistency.')
    D.p('**Cohesion.** Inside a subsystem, the classes are grouped by their kind: one or more control objects that '
        'carry out the use cases and own the transaction logic, entity objects that are immutable Java records '
        '(a change creates a new record, for example Loan.renewed), rule classes with static methods that have no side '
        'effects and signal violations with a DomainException (NFR-17), and views (…View records) that are the data '
        'transfer objects of the REST interface and of the change feed.')
    D.fig_page('3.02-server-packages', 'Figure 3.2: Layers and packages of the PLMS Server (UML package diagram)')
    D.fig_page('3.03-client-packages', 'Figure 3.3: Layers and packages of the PLMS Client (UML package diagram)')
    D.portrait_again()

    # --- ACC
    D.h3('ACC – Accounts and Access')
    D.p('The subsystem implements UC-1 Log In, UC-21 Register Account, UC-22 Reset Password, UC-24 Manage Devices and '
        'the login part of UC-20 (Figure 3.4). RegistrationControl creates a UserAccount, an empty Library with the '
        'default LibraryPolicy and a verification AccountToken, and sends the confirmation e-mail through AccountMails. '
        'LoginControl checks the password with BCrypt, counts failed attempts and blocks the login for 60 seconds after '
        'the third failure (UserAccount.withFailedLogin, FR-2), and opens a UserSession for the device. A session is '
        'identified by a random token that is sent to the browser in an HttpOnly cookie; the server stores only its '
        'SHA-256 hash (SecretTokens). On every request SessionAuthenticationFilter turns the cookie into a CurrentUser '
        'with the library and the role (LIBRARIAN or PATRON) of the session.')
    D.p('PasswordResetControl issues single-use tokens that expire after 30 minutes (TokenPurpose.RESET_PASSWORD, '
        'FR-71). DeviceControl lists the open sessions of the account with their last synchronisation and revokes '
        'the session of another device (FR-82); the revoked device receives 401 SIGNED_OUT at its next request and '
        'removes its local data. SelfServiceControl turns patron logins on and off and invites a patron by e-mail; '
        'the invited patron gets a UserAccount and a library membership with the role PATRON that is linked to the '
        'Patron record (Section 3.5).')
    D.fig_page('3.04-accounts', 'Figure 3.4: Class diagram – ACC Accounts and Access')
    D.portrait_again()

    # --- CAT + META
    D.h3('CAT – Catalog and META – Online Metadata')
    D.p('CatalogControl carries out UC-3 Add Media Item and UC-5 Update or Remove Media Item on the server (Figure '
        '3.5). Its operations are called by the CommandHandlers of the eight catalog commands, which the '
        'configuration class CatalogCommands creates with CommandHandler.of (one handler per command type). A '
        'MediaItem holds its descriptive data in the value object MediaItemData, whose field kind (MediaKind BOOK or '
        'DVD) selects the type-specific fields; lending, reservations and fines refer only to copies, so a new kind '
        'of media item needs a new MediaKind value and its fields but no change to circulation (NFR-13). Each Copy has '
        'a CopyStatus that only the circulation control objects change, and a history of CopyEvents (FR-34, FR-35). '
        'CopyRules refuses to remove an item or a copy with an active loan or an open reservation (FR-17).')
    D.p('Search, filters and duplicate detection (UC-6, FR-13, FR-14, FR-18, FR-19) run on the device, on the local '
        'copy (Figure 3.13); this is what makes them fast and available offline (DG-1, DG-4). Barcodes are read by a '
        'USB scanner, which types like a keyboard, or by the CameraScanner component, which decodes the camera image '
        'with the ZXing library (NFR-21).')
    D.p('MetadataLookupControl implements UC-4. It reads the API keys of the library, calls the BookMetadataGateway '
        '(GoogleBooksGateway) or the FilmMetadataGateway (OmdbGateway) with a deadline 4.5 seconds after the request, '
        'and returns MetadataResult records. The device shows the found values next to the entered ones and keeps the '
        'librarian’s value by default (FR-23, FR-24); only the accepted fields are stored, together with the source '
        'in OnlineMetadata (FR-26, NFR-28). The lookups go through the server so that the API keys never leave it.')
    D.fig_page('3.05-catalog', 'Figure 3.5: Class diagram – CAT Catalog and META Online Metadata')
    D.portrait_again()

    # --- CIRC
    D.h3('CIRC – Circulation')
    D.p('The circulation subsystem contains one control object per use case of the RAD: PatronControl (UC-2), '
        'LendCopyControl (UC-7), ReturnCopyControl (UC-8, UC-9), RenewLoanControl (UC-10), ReservationControl (UC-11) '
        'and FineControl (UC-9, UC-12). Figure 3.6 shows the patrons and loans, Figure 3.7 the reservations and fines.')
    D.p('**Lending.** LendCopyControl computes the PatronStanding of the patron (active and overdue loans, unpaid '
        'fines, blocking threshold) and asks LoanRules.checkCanLend; a violation raises a DomainException with the '
        'reason and a hint (FR-28, NFR-17). A new Loan stores a copy of the current policy values as LoanTerms, so a '
        'later change of the policy applies only to new loans (FR-65). ReturnCopyControl closes the loan, lets '
        'FineControl assess a late fine (FR-41) and asks ReservationControl to hold the copy for the first waiting '
        'patron (FR-31, FR-38). The status Blocked is not stored: PatronStanding.blocked() derives it from overdue '
        'loans and unpaid fines whenever it is needed (FR-44).')
    D.p('**Reservations and fines.** The queue position of a reservation is not stored but derived from the request '
        'times of the waiting reservations, so a cancellation moves the following patrons up without updates (FR-40). '
        'HoldExpiryCheck, a LibraryCheck, expires holds whose date has passed and passes the copy to the next patron '
        '(FR-39). Fines and payments are kept as amounts in Turkish lira with two decimals (Money); a payment reduces '
        'the outstanding amount, a waiver keeps the waived amount visible (FR-42, FR-43).')
    D.fig_page('3.06-lending', 'Figure 3.6: Class diagram – CIRC Circulation, part 1: patrons and loans')
    D.fig_page('3.07-reservations-fines', 'Figure 3.7: Class diagram – CIRC Circulation, part 2: reservations and fines')
    D.portrait_again()

    # --- NOTIF
    D.h3('NOTIF – Notifications')
    D.p('The notification function is designed with the Observer pattern (NFR-16, Figure 3.8). NotificationCenter is '
        'the subject: control objects and checks call issue(…) with a NotificationType, a message and a deduplication '
        'key. The notification is stored once per key (for example once per loan and due date), and after the '
        'transaction commits it is passed to every NotificationObserver: PushObserver sends it to the subscribed '
        'devices through the PushGateway (Web Push, FR-53) and MailReminderObserver sends due-soon, overdue and '
        'reservation-ready reminders to patrons when the library has e-mail reminders enabled (FR-54). The devices '
        'receive notifications as synchronised rows and show them in the NotificationBell.')
    D.p('The time-driven checks implement LibraryCheck: LoanMonitor (due soon, overdue; FR-50, FR-51), '
        'HoldExpiryCheck (FR-39, FR-52) and ReadingReminderCheck (FR-74). SyncControl.runChecks runs the checks that '
        'are due for a library before every synchronisation, and the scheduled task HourlyChecks runs them for all '
        'libraries every hour, also when no device is open (FR-49).')
    D.fig_page('3.08-notifications', 'Figure 3.8: Class diagram – NOTIF Notifications (Observer pattern)')
    D.portrait_again()

    # --- PERS
    D.h3('PERS – Personal Collection')
    D.p('ListControl implements UC-14 (FR-55 – FR-58): a CustomList has a name that is unique within the library '
        '(compared with ListRules.nameKey, ignoring case and spaces), a sort order and an ordered list of entries. '
        'ProgressControl implements UC-15 (FR-59 – FR-63, FR-76): there is one Progress per media item; each logged '
        'Session adds pages or minutes, ProgressRules.log caps the position at the total and detects the 25 %, 50 % '
        'and 75 % milestones and completion (FR-62, FR-75). Figure 3.9 shows both parts. Suggestions for a list '
        '(FR-73) and the sort orders by title, creator, date added and rating are computed on the device (Figure 3.13).')
    D.fig_page('3.09-lists-progress', 'Figure 3.9: Class diagram – PERS Personal Collection (custom lists and progress)')
    D.portrait_again()

    # --- DATA
    D.h3('DATA – Library Policy and Data Management')
    D.p('LibraryControl changes the LibraryPolicy through the UpdatePolicy command after PolicyRules has checked the '
        'ten values (FR-65, NFR-11, UC-18). LibraryClock gives the current time of a library; in development and '
        'review installations DevClockControl can move this time by days so that due dates, fines and reminders can be '
        'tried without waiting (developer tools, off in real use).')
    D.p('BackupControl writes the complete data of a library as a JSON file with a SHA-256 checksum (FR-67) and '
        'restores such a file in one transaction (FR-68); before a restore it saves the current data as an automatic '
        'backup. The scheduled task DailyBackups makes a backup of every library once a day and keeps the seven newest '
        '(NFR-7). ExportControl writes the catalog, the patrons and the loans as UTF-8 CSV files in a ZIP archive '
        '(FR-69, NFR-22); ImportControl reads a catalog CSV and reports the rows it could not import (FR-77). Restore '
        'and import change the library through SyncControl.change, so the devices are informed like after a command '
        '(Figure 3.10).')
    D.fig_page('3.10-library-data', 'Figure 3.10: Class diagram – DATA Library Policy and Data Management')
    D.portrait_again()

    # --- SYNC
    D.h3('SYNC – Synchronisation')
    D.p('**Server side (Figure 3.11).** SyncController offers four resources: push (send commands), pull (fetch '
        'changes), stream (server-sent events) and wait (long polling). SyncControl.push applies the commands of a '
        'request in their order; for each command it opens a transaction, locks the library row, looks the command id '
        'up in processed_command (a command that arrives twice gets the stored result again), selects the '
        'CommandHandler by the command type and records the result APPLIED, REJECTED (with code, message and hint) '
        'or CONFLICT (with both versions, FR-81). Every changed row receives the next value of a global sequence as its '
        'version, and the library version is set to the highest one. After the commit SyncControl publishes a '
        'LibraryChanged event, and LiveUpdateHub notifies all open streams and waiting requests of that library.')
    D.p('SyncControl.pull asks every ChangeSource for the rows of the library whose version is greater than the '
        'version the device already has, merges them in version order and returns at most 1000 changes per page '
        'together with the latest version and the data epoch of the library; the epoch grows when the library is '
        'restored from a backup, which tells the devices to download everything again.')
    D.p('**Device side (Figure 3.12).** SyncEngine is the device-side control object of UC-23. For every kind of '
        'synchronised row, PlmsDatabase has two tables: the *server rows* as last received and the *shown rows* that '
        'the screens read. enqueue(type, payload) stores a command in the outbox and recomputes the affected shown '
        'rows as server row plus all queued commands (the reducers of the commands module). The engine sends the '
        'outbox in its order, downloads the changes, keeps rejected changes and conflicts for the librarian, and '
        'listens to the live stream or, when no event arrives within 5 seconds, falls back to long polling.')
    D.fig_page('3.11-sync-server', 'Figure 3.11: Class diagram – SYNC Synchronisation, server side')
    D.fig_page('3.12-sync-device', 'Figure 3.12: Class diagram – SYNC Synchronisation, device side')
    D.portrait_again()

    # --- REP + UI
    D.h3('REP – Reports and Inventory, and the device-side control objects')
    D.p('Several control objects of the analysis model run entirely on the device, because they only read data and '
        'must work offline and instantly (Figure 3.13). The module reports contains the InventoryControl and '
        'ReportControl of the RAD: inventory, overdue loans, outstanding fines, most borrowed items, patron history and '
        'reading statistics are computed from the local copy (FR-46, FR-48, FR-64); printing uses the browser. '
        'listRules.suggestions is the SuggestionControl (FR-73). The modules search and duplicates implement the '
        'catalog search and the duplicate warning. The screens read the local store through module hooks such as '
        'useLoans, which re-render the screen whenever the data changes (live queries). Every change, however, goes '
        'through SyncEngine.enqueue as a command, so that the server remains the owner of the rules.')
    D.fig_page('3.13-device-control', 'Figure 3.13: Class diagram – device-side control objects of the PLMS Client (REP and the feature modules)')
    D.portrait_again()

    D.h3('PLAT – Platform Services')
    D.p('Platform services are used by all subsystems and contain no business rules. On the server: '
        'ApiExceptionHandler turns every DomainException and validation error into one JSON error format (code, '
        'message, hint, details; NFR-2), SecurityConfig and the filters of web.security implement access control '
        '(Section 3.5), ClientFiles serves the built client and returns index.html for the paths of the single-page '
        'application, SystemController reports the health of the server and the database, and the config package '
        'contains the scheduled tasks. On the client: AppLayout with the navigation (side menu on wide screens, bottom '
        'bar on phones, NFR-3, NFR-30), the routes, the HTTP helper api that adds the X-PLMS-Client header and turns '
        'error answers into ApiError objects, the formatting of dates and amounts (NFR-4) and the service worker '
        'generated by Workbox.')
