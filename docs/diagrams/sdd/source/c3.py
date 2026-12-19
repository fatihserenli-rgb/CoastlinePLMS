def build(D):
    # ------------------------------------------------------------------------------------------------ 3.3
    D.h2('Hardware/software mapping')
    D.p('Figure 3.14 shows the deployment of PLMS. There are two kinds of nodes: the **devices** of the users and '
        'the **server host**.')
    D.bullets([
        '**Devices.** The PLMS Client runs in the browser of a desktop computer, smartphone or tablet, or as an '
        'installed PWA in its own window. The service worker caches the application files, so the client starts '
        'without a network. The local copy of the library is the IndexedDB database plms of the browser profile. The '
        'Windows desktop application is an Electron shell that opens the client from the server address; it therefore '
        'runs the same code and keeps the same local copy as a browser, and it is updated together with the server '
        '(NFR-24, NFR-31). A patron’s device only needs a browser; the patron view (/my) works online and keeps no '
        'local copy.',
        '**Server host.** The PLMS Server is one Java 17 process (Spring Boot with embedded Tomcat on port 8080) that '
        'serves the REST interface, the live updates and the built client files from one address. It runs in the '
        'container image coastline-plms:1.0.0, next to a PostgreSQL 16 container whose data is kept in a Docker volume. '
        'In production a TLS reverse proxy in front of the server terminates HTTPS (NFR-32) and passes '
        'X-Forwarded-Proto, so that the session cookie is marked Secure and HSTS is sent. Mailpit, a fake SMTP server, '
        'is part of the development and review installation only (docker compose up).',
        '**External nodes.** Google Books and OMDb are called by the server over HTTPS with JSON (NFR-19, NFR-20); '
        'e-mail is sent through an SMTP server (NFR-23); device notifications are delivered by the Web Push service of '
        'the browser vendor, which forwards the encrypted message to the device (RFC 8030/8291).',
    ])
    D.p('Table 3.3 lists the off-the-shelf components on which the subsystems are mapped. All of them are free and '
        'have licences that allow their use in the project (NFR-29); the complete list with versions and licences is '
        'generated from the build (docs/LICENSES.md in [15]).')
    D.table(['Node', 'Component (version)', 'Role in PLMS', 'Subsystems'], [
        ['Device', 'Web browser: Chrome, Edge, Firefox, Safari (current)', 'Runs the client; IndexedDB, service worker, Push API, camera', 'all client parts'],
        ['Device', 'React 19, React Router 8, Mantine 9', 'User interface library, routing, UI components', 'PLAT, all screens'],
        ['Device', 'Dexie 4', 'Access to IndexedDB, live queries', 'SYNC, REP'],
        ['Device', 'Workbox 7 (vite-plugin-pwa 2)', 'Service worker: app shell cache, install, update', 'PLAT, NOTIF'],
        ['Device', 'ZXing (@zxing/browser)', 'Barcode decoding from the camera', 'CAT'],
        ['Device', 'Electron 39', 'Windows desktop shell (installer built by electron-builder)', 'PLAT'],
        ['Server', 'Java 17 (Eclipse Temurin JRE)', 'Runtime of the server', 'all server parts'],
        ['Server', 'Spring Boot 4.1 (Web MVC, Security, JDBC, Validation, Mail, Actuator)', 'Application framework, embedded Tomcat, security filters, transactions, scheduling', 'PLAT, ACC, SYNC'],
        ['Server', 'Flyway', 'Creates and migrates the schema at start-up (V1 – V15)', 'PLAT'],
        ['Server', 'PostgreSQL 16 and its JDBC driver', 'Central database of all libraries', 'all'],
        ['Server', 'Docker Engine, docker compose', 'Containers for the server, the database and (review) Mailpit', 'PLAT'],
        ['External', 'Google Books API, OMDb API', 'Online metadata', 'META'],
        ['External', 'SMTP server', 'Account e-mails and reminders', 'ACC, NOTIF'],
        ['External', 'Web Push services of the browsers', 'Delivery of device notifications', 'NOTIF'],
    ], [1.7, 5.2, 6.3, 2.8], title='Table 3.3 – Off-the-shelf components')
    D.p('**Issues introduced by several nodes.**')
    D.bullets([
        '**Communication.** All traffic between client and server is HTTP: JSON requests for the REST interface, a '
        'long-lived text/event-stream response for live updates, and HTTPS outside the local host. Requests that '
        'change data must carry the header X-PLMS-Client (protection against cross-site request forgery). The server '
        'sends a heartbeat on each stream every 20 seconds so that proxies keep the connection open.',
        '**Unreliable connections.** A device may be offline for days. The outbox is persistent, push requests are '
        'idempotent (the command id is the key), and every network error simply leaves the queue for the next attempt '
        '(Section 3.6).',
        '**Different clocks.** The loan date of a loan made offline is the time at which the librarian made it, not '
        'the time it reached the server (FR-27, FR-79). The device therefore sends createdAt with every command; the '
        'server accepts it when it is not in the future and not more than 30 days old, and uses its own time otherwise '
        '(SyncControl.businessTime).',
        '**Reuse of the client.** Because the server serves the built client from its own address, there is only one '
        'origin: the browser’s same-origin rules, the cookie and the Content Security Policy need no exceptions, and '
        'the desktop application needs no separate update mechanism.',
        '**Capacity.** One server instance with one database is sufficient for the expected load (personal libraries, '
        'a few devices per account). The application keeps no state between requests except the open live streams; '
        'more instances behind the proxy would only need a shared channel for the LibraryChanged events.',
    ])
    D.fig_page('3.14-deployment', 'Figure 3.14: Hardware/software mapping of PLMS (UML deployment diagram)')
    D.portrait_again()

    # ------------------------------------------------------------------------------------------------ 3.4
    D.h2('Persistent data management')
    D.p('**Persistent objects.** All entity objects of the analysis model are persistent: user accounts, sessions, '
        'libraries and their policies, media items, copies and copy events, patrons, loans, reservations, fines and '
        'payments, notifications and push subscriptions, custom lists, progress and progress sessions. In addition '
        'the design keeps technical data: the processed commands (for idempotency and conflict answers), automatic '
        'backups, one-time account tokens and application settings such as the VAPID key pair.')
    D.p('**Storage strategy.** PLMS stores its data in two places with different roles:')
    D.bullets([
        '**Central database (PostgreSQL 16).** The authoritative copy of every library (FR-66, NFR-15). A relational '
        'database was chosen over a document store because the data is strongly related (copies, loans, patrons, '
        'fines), because the business rules need transactions that span several tables (a return closes a loan, '
        'changes a copy, creates a fine and a hold at once; NFR-5), and because constraints and partial unique indexes '
        'can guard rules even against programming errors.',
        '**Local store on each device (IndexedDB).** A complete copy of one library, used to show data at once and '
        'to work offline (FR-66, FR-79). IndexedDB is the only transactional storage that all target browsers offer '
        'for this amount of data; it is accessed through Dexie.',
    ])
    D.p('**Database schema.** Figure 3.15 shows the tables of the central database (the technical tables app_meta '
        'and flyway_schema_history are omitted). The mapping of the object model to tables follows these rules:')
    D.bullets([
        'One table per entity class; value objects are stored in the columns of their owner (MediaItemData and '
        'OnlineMetadata in media_item, LoanTerms in loan, PatronData in patron); composed parts that can be many are '
        'separate tables (payment, progress_session, custom_list_entry).',
        'Primary keys are UUIDs. They are created on the devices, so that an object made offline already has its '
        'final identity and later commands can refer to it.',
        'Every table that belongs to a library has the column library_id with ON DELETE CASCADE; deleting an account '
        'deletes its library in one statement (NFR-26).',
        'Every synchronised table has the column version (the value of the global sequence change_seq at the last '
        'change) and an index on (library_id, version). Rows that are removed from the catalog or from lists keep a '
        'deleted_at time (tombstone) so that the devices learn about the removal.',
        'Partial unique indexes enforce rules in the database: at most one active loan per copy, at most one open '
        'reservation per patron and media item, at most one fine of each kind per loan, unique list names and patron '
        'e-mail addresses within a library, one notification per deduplication key.',
        'Multi-valued attributes without own identity (authors, tags) are PostgreSQL arrays; amounts are '
        'NUMERIC(10,2); points in time are TIMESTAMPTZ and calendar dates DATE.',
        'The schema is created and changed only by the versioned Flyway scripts V1 – V15, which run when the server '
        'starts (Section 3.7).',
    ])
    D.p('**Encapsulation.** Only the repositories of infrastructure.persistence access the database. Each repository '
        'is responsible for the tables of one entity (for example LoanRepository for loan), maps rows to the immutable '
        'domain records and back, and offers the queries that the control objects need, including changedSince for the '
        'change feed. All repositories use named-parameter SQL through Spring’s JdbcClient; transactions are opened by '
        'the control objects (SyncControl, BackupControl, account controls), never by the repositories.')
    D.p('**Local store.** Table 3.4 lists the IndexedDB tables of the client (class PlmsDatabase). For every kind of '
        'synchronised object there is a pair of tables: the server rows and the shown rows (Section 3.2, SYNC). The '
        'schema of the local store is versioned by Dexie (versions 1 – 10) and upgraded automatically when a new client '
        'is loaded. The client asks the browser for persistent storage (navigator.storage.persist()), so that the local '
        'copy is not evicted when the device is short of space. When a user logs out or the device is signed out '
        'remotely, the local copy is removed (FR-72).')
    D.table(['Tables', 'Content'], [
        ['items / serverItems, copies / serverCopies', 'Media items and copies (shown rows / server rows)'],
        ['patrons, loans, reservations, fines (and server…)', 'Circulation data'],
        ['notifications, lists, progress, policy (and server…)', 'Notifications, custom lists, progress, library policy'],
        ['copyEvents', 'History of the copies (read only on the device)'],
        ['outbox', 'Queued commands: id, type, payload, createdAt, state (pending | sent), summary'],
        ['rejected, conflicts', 'Commands refused by the server, commands in conflict with another device (FR-81)'],
        ['meta', 'lastVersion, epoch, userId, lastSyncedAt, clockOffset'],
    ], [6.0, 10.0], title='Table 3.4 – Local store on each device (IndexedDB database plms)', first_bold=True)
    D.p('**Backups and data retention.** A backup file contains the data of one library as JSON with format, version, '
        'creation date, counts and a SHA-256 checksum; a damaged or changed file is refused before anything is changed '
        '(FR-67, FR-68). Automatic backups are stored gzip-compressed in the table auto_backup; the seven newest are '
        'kept (NFR-7). The operator should additionally back up the PostgreSQL database itself, and use storage '
        'encryption of the host or database service for encryption at rest (NFR-33).')
    D.fig_page('3.15-database', 'Figure 3.15: Schema of the central database (UML class diagram of the tables; PK primary key, FK foreign key)')
    D.portrait_again()

    # ------------------------------------------------------------------------------------------------ 3.5
    D.h2('Access control and security')
    D.p('**Actors and roles.** PLMS distinguishes the following actors: a *visitor* who is not logged in; the '
        '*librarian*, the owner of one library (role LIBRARIAN); a *patron* with a self-service login (role PATRON, '
        'linked to one Patron record of one library); the *administrator* who operates the server host; and the '
        '*timer* (scheduled tasks inside the server). Every library belongs to exactly one librarian account; the data '
        'of a library is reachable only through sessions of that library. Table 3.5 is the access matrix.')
    D.table(['Object / resource', 'Visitor', 'Librarian', 'Patron', 'Administrator, timer'], [
        ['Account (user_account, sessions)', 'register, verifyEmail, login, forgotPassword, resetPassword, acceptInvitation',
         'me, logout, changePassword, deleteAccount; list and sign out own devices', 'me, logout, changePassword', '–'],
        ['Catalog (media items, copies, events)', '–', 'all catalog commands; read through pull', 'search catalog, view item (availability only, no notes or ratings)', '–'],
        ['Online metadata, API keys', '–', 'lookup book / DVD; save, remove keys (shown only by their ending)', '–', '–'],
        ['Patrons', '–', 'add, update, deactivate, reactivate, erase', 'own account only', '–'],
        ['Loans', '–', 'lend, return, renew, lost / found', 'view own; renew own (librarian’s rules)', 'timer: overdue checks'],
        ['Reservations', '–', 'reserve for a patron, cancel', 'view own with position; reserve; cancel own', 'timer: expire holds'],
        ['Fines and payments', '–', 'record payment, waive, replacement fine', 'view own unpaid fines', '–'],
        ['Lists, progress, ratings', '–', 'all commands', '–', 'timer: reading reminders'],
        ['Notifications', '–', 'read, mark read, push subscription, settings, test, run checks', 'e-mail reminders only', 'timer: issue'],
        ['Policy, self-service settings', '–', 'update policy; turn self-service on/off; invite, remove login', '–', '–'],
        ['Backup, restore, export, import', '–', 'all', '–', 'timer: daily backup; administrator: database backups'],
        ['Developer tools (clock)', '–', 'only where PLMS_DEV_TOOLS=true', '–', 'administrator: turns them off'],
        ['System status', 'health', 'health', 'health', 'health; configuration, start, stop'],
    ], [3.2, 2.7, 4.2, 3.2, 2.7], title='Table 3.5 – Access matrix', size=8)
    D.p('**Authentication.** Users log in with e-mail address and password. Passwords are stored only as BCrypt hashes '
        '(NFR-27) and must have at least eight characters; after three failed attempts the login of the account is '
        'blocked for 60 seconds (FR-2). A successful login opens a UserSession for the device and returns a random '
        'session token of 256 bits in a cookie that is HttpOnly (not readable by scripts), SameSite=Strict (not sent '
        'by other sites) and Secure over HTTPS. The server stores only the SHA-256 hash of the token, so a copy of the '
        'database does not contain usable sessions. Sessions last 90 days from the last use and end at logout, at '
        'remote sign-out (FR-82), at a password change (the other devices of the account), at a password reset (all '
        'devices) and when the account is deleted. '
        'Account e-mails carry single-use tokens that are likewise stored as hashes and expire after 24 hours '
        '(confirmation), 30 minutes (password reset) or 7 days (patron invitation). The answer to a password reset '
        'request is the same for registered and unknown addresses, so addresses cannot be discovered (UC-22).')
    D.p('**Authorization.** SecurityConfig defines the rules of the REST interface: the account resources listed for '
        'the visitor and the resources below /api/system are public; the resources below /api/patron require the role '
        'PATRON; all other resources below /api require the role LIBRARIAN; refused requests receive 401 or 403 with a JSON error. Within a role, '
        'the library is never taken from the request: every control object and every repository query uses the '
        'library id of the session (CurrentUser.libraryId), and a patron’s operations use the patron id of the session, '
        'so a user cannot reach another library or another patron by changing an id (NFR-33).')
    D.p('**Protection of the web client.** Requests that change data must carry the header X-PLMS-Client, which '
        'other web sites cannot add (CSRF protection, together with SameSite cookies). The server sends a Content '
        'Security Policy that allows scripts only from its own origin and forbids framing, as well as '
        'Referrer-Policy, Permissions-Policy (camera only for the own site), X-Content-Type-Options and, over HTTPS, '
        'HSTS. The client renders all user data as text (React escaping), so stored data cannot inject scripts.')
    D.p('**Keys and secrets.** Database and SMTP credentials are passed as environment variables (Section 3.7). The '
        'VAPID key pair for Web Push is created when it is first needed and stored in app_setting; push messages are '
        'encrypted for each subscription (RFC 8291). The OMDb and Google Books keys of a library are stored on the '
        'server and never sent to the devices; the settings show only their last characters.')
    D.p('**Privacy (KVKK, NFR-26).** Personal data of patrons is stored only in the library of the account and on '
        'its devices. A deactivated patron without open loans or fines can be erased: name, e-mail address and phone '
        'number are removed on all devices, while the loan history stays without the name. A librarian can delete the '
        'whole account with all data after entering the password and the word DELETE.')

    # ------------------------------------------------------------------------------------------------ 3.6
    D.h2('Global software control')
    D.p('PLMS combines three control flows: the client is **event-driven**, the server is **procedure-driven per '
        'request** with threads, and time-dependent work is driven by **scheduled tasks**.')
    D.bullets([
        '**Client.** The browser runs the client in one JavaScript thread with an event loop. User events call the '
        'control functions of the feature modules, which check the rules on the device and call '
        'SyncEngine.enqueue; IndexedDB events (live queries) re-render the screens; network events (online, offline, '
        'server-sent events) drive the SyncEngine. Long operations such as downloading a large library are '
        'asynchronous, so the user interface stays responsive (NFR-10). The service worker runs in its own thread; it '
        'serves cached files and shows push notifications.',
        '**Server.** Every HTTP request is handled by a thread of Tomcat’s pool, which calls a controller, a control '
        'object and repositories. Live update streams and long-polling requests are asynchronous (SseEmitter, '
        'DeferredResult) and do not block a thread while they wait.',
        '**Scheduled tasks.** HourlyChecks runs the checks of all libraries every hour (FR-49), DailyBackups makes the '
        'automatic backups, and LiveUpdateHub sends a heartbeat on every stream every 20 seconds.',
    ])
    D.p('**How a change flows through the system.** Figure 3.16 shows a loan made on device A and shown on device B. '
        'The command is applied on device A at once and returned to the dialog (steps 1 – 4). If the device is online, '
        'the SyncEngine sends the outbox (5); SyncControl applies the command in one transaction (6 – 10) and, after '
        'the commit, publishes LibraryChanged (11). LiveUpdateHub sends a changed event to device B (12), which '
        'downloads the changes (14 – 16). Device A receives APPLIED (13) and later the server rows of its own change, '
        'after which the outbox entry is removed (17 – 18). If device A is offline, the command waits in the outbox '
        'and is sent with all others in the order of creation when the connection returns (FR-80). Figure 3.17 shows '
        'the states of a queued change and of the connection of a device.')
    D.p('**Synchronisation and concurrency issues.**')
    D.bullets([
        '**Serialisation per library.** Each command and each check runs in its own transaction and first locks the '
        'row of its library (SELECT … FOR UPDATE). Changes of one library are therefore applied one after the other, '
        'while different libraries do not wait for each other. A pull reads the library version first; all changes up '
        'to that version are committed, so a device never skips a change that is still being written.',
        '**Ordering and idempotency.** The commands of a device are sent and applied in the order in which they were '
        'made. The command id is recorded in processed_command with the result; a command that is sent again (for '
        'example after a lost answer) receives the same result and is not applied twice.',
        '**Conflicts (FR-81).** An edit command carries the values that the device saw before the change (before). '
        'If the current value on the server differs from both the old and the new value, another device changed the '
        'same field: the command is answered with CONFLICT and both versions, and the ConflictDialog lets the librarian '
        'keep either. A loan carries the version of the copy that the device knew (copyVersion); a loan of the same '
        'copy made meanwhile on another device is a conflict as well. Violations of rules (for example a borrowing '
        'limit reached in the meantime) are not conflicts but rejected changes with a reason.',
        '**Live updates (FR-78).** SSE is the primary channel. If no event arrives within 5 seconds after the stream '
        'is opened (proxies that buffer streams), the device switches to long polling; in addition it synchronises '
        'periodically in case an event was missed.',
        '**Time.** All rules use the time of the library (LibraryClock), which in development installations can be '
        'moved by the developer clock; devices receive the offset as a synchronised value so that they compute '
        '“today” like the server.',
        '**Device-side concurrency.** IndexedDB transactions make each local change atomic. Several tabs of the same '
        'browser share the local store; each runs its own SyncEngine, and the idempotent protocol makes duplicate '
        'sending harmless.',
    ])
    D.fig_page('3.16-sequence-sync', 'Figure 3.16: Sequence diagram – a change made on device A is applied on the server and shown on device B')
    D.fig_page('3.17-states', 'Figure 3.17: State machine diagrams – a queued change on the device and the connection of a device')
    D.portrait_again()

    # ------------------------------------------------------------------------------------------------ 3.7
    D.h2('Boundary conditions')
    D.p('This section describes how PLMS is started, shut down and configured, and how it behaves when components '
        'fail. The boundary use cases are shown in Figure 3.18 and summarised in Table 3.7; they complement the use '
        'cases of the RAD for the administrator and the timer.')
    D.p('**Configuration.** The server is configured only by environment variables: PLMS_DB_URL, PLMS_DB_USER, '
        'PLMS_DB_PASSWORD (database), PLMS_SMTP_HOST, PLMS_SMTP_PORT, PLMS_SMTP_USER, PLMS_SMTP_PASSWORD (mail), '
        'PLMS_PUBLIC_URL (links in e-mails), PLMS_ALLOWED_ORIGINS, PLMS_CLIENT_DIR (built client), '
        'PLMS_GOOGLE_BOOKS_KEY (optional) and PLMS_DEV_TOOLS (false for real use). The client needs no configuration; '
        'the desktop application asks for the server address when it cannot reach it.')
    D.p('**Start-up of the server.** The server connects to PostgreSQL, lets Flyway apply the missing migrations in '
        'one transaction each, and starts listening on port 8080. The '
        'health resource /api/system/health reports the version and whether the database is reachable; the container '
        'is marked healthy only then. The scheduled checks start one minute and the daily backups two minutes after '
        'the start. In the review installation a one-time container creates the demo account.')
    D.p('**Start-up of a device.** Figure 3.19 shows the start of the client. The service worker serves the '
        'application from its cache; with a cached session the dashboard is shown at once from the local store '
        '(NFR-9), and the SyncEngine starts in the background. A new device or a new login downloads the whole library '
        'in pages of 1000 changes. When another account was logged in before on the device, its local data is removed '
        'first; unsent changes of the same account are kept and sent (NFR-6).')
    D.p('**Shutdown.** Stopping the server container ends the process after the running requests; open live streams '
        'are closed and the devices reconnect later. No data is lost, because every change is committed before it is '
        'answered. Closing the client or the device at any time is safe: the outbox is stored in IndexedDB and is sent '
        'at the next start. At logout the client warns when changes have not been sent and removes the local copy '
        'only after confirmation (FR-72).')
    D.p('**Exceptional conditions.**')
    D.table(['Condition', 'Behaviour of PLMS'], [
        ['Device offline', 'All work with the library data continues; registration, login, password reset, online metadata, '
         'e-mail and the settings that work directly on the server (Section 6.5) wait for a connection. An '
         'OFFLINE badge and the number of waiting changes are shown; the outbox is sent when the online event arrives (FR-79, FR-80).'],
        ['Server or database not reachable', 'The client behaves as offline. The server stops waiting for the database '
         'after 3 seconds and reports it in the system status; requests fail with an error and are retried by the devices.'],
        ['Server crash or power cut', 'Each command is atomic (NFR-5); a command whose answer was lost is sent again and '
         'answered from processed_command. PostgreSQL recovers committed transactions from its write-ahead log.'],
        ['Rule violation or conflict', 'The change is not applied; the device shows the server version again and lists the '
         'rejected change with reason and hint, or opens the ConflictDialog (FR-81, NFR-2).'],
        ['Online service fails', 'Google Books or OMDb not answering within 5 seconds, a missing or invalid key or a used-up '
         'quota is reported, and all fields can be entered by hand (FR-25).'],
        ['E-mail or push fails', 'The failure is recorded with the notification (email_status, last_error); the '
         'in-app notification is still shown; expired push subscriptions are removed.'],
        ['Device signed out or session expired', 'The server answers 401; with SIGNED_OUT the device removes its local '
         'data (UC-24); otherwise unsent changes are kept until the same account logs in again (NFR-6).'],
        ['Library restored from a backup', 'The data epoch of the library grows; every device discards its local copy, '
         'downloads the library again and keeps its unsent changes in the outbox (FR-68).'],
        ['Damaged backup or CSV file', 'A backup with a wrong checksum is refused before anything is changed; CSV rows '
         'that cannot be imported are listed with their reason (FR-77).'],
        ['Local storage cleared by the browser', 'The device downloads the library again at the next login; persistent '
         'storage is requested to make this rare.'],
    ], [4.4, 11.6], title='Table 3.6 – Behaviour in exceptional conditions', first_bold=True)
    D.table(['Boundary use case', 'Actor', 'Description'], [
        ['Start server', 'Administrator', 'Starts the containers (docker compose up or a container platform); migrates the database, then serves requests.'],
        ['Shut down server', 'Administrator', 'Stops the server container; devices continue offline and reconnect later.'],
        ['Configure server', 'Administrator', 'Sets the environment variables (database, SMTP, public URL, developer tools off).'],
        ['Recover the database after a failure', 'Administrator', 'Restores the PostgreSQL database from the host’s backup; individual libraries can also be restored from their own backups.'],
        ['Recover after a crash', 'Administrator', 'Included in the start: PostgreSQL replays its log; incomplete transactions are rolled back; devices resend unanswered commands.'],
        ['Install or update the client', 'Librarian', 'Installs the PWA from the browser or runs the Windows installer; a new client version is loaded by the service worker.'],
        ['Start the client on a device', 'Librarian', 'Figure 3.19; extended by the first download of the library on a new device.'],
        ['Run hourly checks', 'Timer', 'Due soon, overdue, hold expiry and reading reminder checks for all libraries (FR-49).'],
        ['Make daily backup', 'Timer', 'Automatic backup of every library, the seven newest kept (NFR-7).'],
        ['Restore library from a backup', 'Librarian', 'UC-19; all devices download the library again.'],
    ], [4.4, 2.4, 9.2], title='Table 3.7 – Boundary use cases', first_bold=True)
    D.fig_page('3.18-boundary-usecases', 'Figure 3.18: Boundary use cases (UML use case diagram)')
    D.fig_page('3.19-activity-startup', 'Figure 3.19: Start-up of the client on a device (UML activity diagram)')
    D.portrait_again()
