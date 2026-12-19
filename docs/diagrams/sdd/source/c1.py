def build(D):
    # =================================================================================================== 1
    D.h1('Introduction')
    D.p('This document is the Software Design Document (SDD) of the Personal Library Management System (PLMS). It '
        'describes how the system specified in the Requirements Analysis Document (RAD, issue 1.1) [3] is structured '
        'at the system level: the design goals, the decomposition into subsystems, the mapping of the subsystems to '
        'hardware and off-the-shelf software, the management of persistent data, access control, the global control '
        'flow and the boundary conditions. It follows the template of the course [5] and the system design activities '
        'of Bruegge and Dutoit [1].')
    D.p('The design was made together with the implementation of PLMS version 1.0.0, whose source code is kept in '
        'the GitHub repository of the team [15]. Every package, class, operation, table and interface named in this document exists '
        'in that code base, so the document can be checked against the running system. The names of the analysis '
        'objects of the RAD (entity, boundary and control objects) are kept wherever possible; where the design '
        'refines or splits an analysis object, Section 6.4 shows the correspondence.')

    D.h2('Purpose of the system')
    D.p('PLMS helps the owner of a home collection of books and DVDs – the *librarian* – to keep a complete and '
        'correct record of the collection and of everything that happens to it. The librarian catalogs media items and '
        'their physical copies, fills in their details from Google Books and OMDb, lends copies to friends and family – '
        'the *patrons* – with due dates, reservations and fines, keeps custom lists, and follows their own reading and '
        'viewing progress. Patrons can optionally log in to see their own loans, reservations and fines.')
    D.p('PLMS is a progressive web application (PWA) that runs in every current browser, can be installed on desktop '
        'and mobile devices and is also packaged as a Windows desktop application. The library of an account is stored '
        'in a central database and synchronised between all devices of the account within seconds; every device keeps '
        'a local copy, so that the librarian can work without an internet connection (RAD Sections 1.1 – 1.2).')

    D.h2('Design goals')
    D.p('The design goals were derived from the nonfunctional requirements of the RAD (Section 3.3) and from the '
        'objectives O-1 to O-9 of the project (RAD Section 1.3). They are listed in Table 1.1 in the order of their '
        'priority; the right column names the main design decisions that serve each goal.')
    D.table(['ID', 'Design goal', 'Criterion and source', 'Main design decisions'], [
        ['DG-1', 'Offline availability', 'All work with the library data is possible without internet; only '
         'registration, password reset, online metadata, e-mail and some settings (Section 6.5) need a connection; '
         'no change made offline is lost (FR-79, NFR-6).',
         'Local-first client: complete local copy in IndexedDB, device-side business rules, persistent outbox of '
         'commands (Sections 3.1, 3.4, 3.6).'],
        ['DG-2', 'Consistency between devices', 'A change is visible on the other devices within 10 seconds; queued '
         'changes are applied in order; conflicts are shown (FR-78, FR-80, FR-81).',
         'The server is the single source of truth and re-checks every command with the Java rules; library-wide '
         'version numbers; live updates by server-sent events with long-polling fallback.'],
        ['DG-3', 'Reliability', 'Every change is atomic; daily automatic backups, the last seven kept (NFR-5, NFR-7).',
         'One database transaction per command under a library lock; idempotent commands; backups with checksum.'],
        ['DG-4', 'Response time', 'Search within 1 s for 10,000 copies; ready within 5 s; online lookup stops after '
         '5 s (NFR-8 – NFR-10).',
         'Search, reports and suggestions run on the local copy; the application shell is cached by the service '
         'worker; deadlines on all calls to external services.'],
        ['DG-5', 'Portability', 'One client for Windows, macOS, Linux, Android and iOS and a desktop application; '
         'nothing to install but a browser (NFR-24, NFR-25, NFR-31).',
         'React PWA; Electron shell that opens the same client; server delivered as one Docker image.'],
        ['DG-6', 'Modifiability and extensibility', 'Policy values without code changes; a new kind of media item '
         'without changes to lending, reservations and fines (NFR-11, NFR-13).',
         'Layered server, one package per functional area; modules register their CommandHandler and ChangeSource; '
         'lending refers to copies, not to media kinds.'],
        ['DG-7', 'Testability', 'Business rules separated from the user interface and tested automatically (NFR-12, NFR-17).',
         'Rule classes without side effects (LoanRules, FineRules, …); shared JSON test vectors for the Java and '
         'TypeScript rules; violations as exceptions with code, message and hint.'],
        ['DG-8', 'Security and privacy', 'Only the users of an account reach its data; salted password hashes; '
         'personal data can be deleted; licences allowed (NFR-26, NFR-27, NFR-29, NFR-33).',
         'Server-side sessions in HttpOnly cookies, role-based access, library scoping of every query, BCrypt, '
         'security headers, KVKK erasure (Section 3.5).'],
        ['DG-9', 'Usability', 'Five interactions to lend; every refusal with cause and next step; responsive layout '
         'from 360 to 1920 pixels (NFR-1 – NFR-4, NFR-30).',
         'Refusals computed on the device before a change is made; one error format (code, message, hint) for '
         'the whole REST interface.'],
        ['DG-10', 'Low cost of operation', 'Free and open components; runs on one small host (NFR-25, NFR-29).',
         'PostgreSQL, Spring Boot and the client in one container image; no paid cloud service is required.'],
    ], [1.5, 2.9, 5.5, 6.1], title='Table 1.1 – Design goals')
    D.p('**Design trade-offs.** The following trade-offs were decided explicitly:')
    D.bullets([
        '**Offline availability vs. consistency.** A device applies its own changes at once (optimistically) and '
        'sends them later; the server may still refuse a change or report a conflict. PLMS accepts that a change '
        'shown offline can be undone later, and makes this visible: refused changes are listed with their reason, '
        'conflicts are shown with both versions (FR-81). A pessimistic design (changes only online) would have '
        'violated FR-79.',
        '**Duplicated rules vs. offline work.** The business rules exist twice: in Java on the server (the owner of '
        'the rules) and in TypeScript on the device (a mirror used offline and for immediate feedback). The cost of '
        'the duplication is controlled by shared test vectors (rules/*.json) that both implementations must pass.',
        '**Commands vs. state replication.** Devices send commands (for example LendCopy) instead of changed rows. '
        'This makes it possible to re-check rules such as the borrowing limit on the server, at the price of one '
        'command handler per change type.',
        '**Plain JDBC vs. an ORM.** The server uses Spring JDBC (NFR-15) instead of an object-relational mapper. '
        'The repositories are more verbose, but every SQL statement, lock and index is explicit, which matters for '
        'the synchronisation and for the partial unique indexes that guard the rules (Section 3.4).',
        '**Server-sent events vs. WebSockets.** Live updates only flow from the server to the devices, so the '
        'simpler server-sent events are used, with long polling as a fallback for networks whose proxies buffer '
        'streams.',
        '**Session cookies vs. tokens in the client.** Sessions are kept on the server and identified by an '
        'HttpOnly cookie. This allows immediate remote sign-out (FR-82) and works with server-sent events, at the '
        'price of one database lookup per request.',
    ])

    D.h2('Definitions, acronyms, and abbreviations')
    D.p('Domain terms (librarian, patron, media item, copy, loan, hold, …) are defined in the glossary of the RAD '
        'and, together with the design terms of this document, in Section 5. The acronyms used are:')
    D.table(['Acronym', 'Meaning'], [
        ['API', 'Application Programming Interface – here the REST interface of the PLMS server and the web services of Google Books and OMDb.'],
        ['BCrypt', 'An adaptive, salted password hashing function (NFR-27).'],
        ['CSP', 'Content Security Policy – an HTTP header that restricts what a page may load and run.'],
        ['CSRF', 'Cross-Site Request Forgery – an attack in which another site sends requests with the user’s cookies.'],
        ['CSV', 'Comma-Separated Values – a plain-text table format used for export and import.'],
        ['Dexie', 'A JavaScript library that wraps the IndexedDB database of the browser.'],
        ['DTO', 'Data Transfer Object – a record that carries data over the REST interface (the …View records).'],
        ['Flyway', 'A tool that creates and migrates the database schema from versioned SQL scripts.'],
        ['HSTS', 'HTTP Strict Transport Security – tells browsers to use HTTPS only.'],
        ['HTTPS / TLS', 'HTTP over Transport Layer Security – encrypted communication.'],
        ['IndexedDB', 'The transactional object database built into web browsers; holds the local copy on each device.'],
        ['JDBC', 'Java Database Connectivity – the Java interface for relational databases.'],
        ['JSON', 'JavaScript Object Notation – the data format of the REST interface.'],
        ['JVM / JRE', 'Java Virtual Machine / Java Runtime Environment.'],
        ['KVKK', 'Turkish Personal Data Protection Law No. 6698 [10].'],
        ['ORM', 'Object-Relational Mapping.'],
        ['PWA', 'Progressive Web Application – a web application that can be installed and work offline [11].'],
        ['REST', 'Representational State Transfer – a style of web interface based on HTTP resources.'],
        ['SDD / RAD', 'Software Design Document (this document) / Requirements Analysis Document [3].'],
        ['SPA', 'Single-Page Application – the client is one HTML page whose views are rendered by JavaScript.'],
        ['SSE', 'Server-Sent Events – a one-way stream of events from the server to the browser [13].'],
        ['UUID', 'Universally Unique Identifier – 128-bit identifiers created on the devices, also offline.'],
        ['VAPID', 'Voluntary Application Server Identification – the key pair that signs Web Push requests [12].'],
        ['UML', 'Unified Modeling Language.'],
    ], [2.6, 13.4], title='Table 1.2 – Acronyms and abbreviations', first_bold=True)

    D.h2('References')
    refs = [
        '[1] B. Bruegge and A. H. Dutoit, Object-Oriented Software Engineering Using UML, Patterns, and Java, 3rd ed. Prentice Hall, 2010.',
        '[2] K. İnce, “Personal Library Management System – Problem Statement,” CSE 443 term project, Gebze Technical University, Fall 2026.',
        '[3] Coastline Software, Requirements Analysis Document for the Personal Library Management System, issue 1.1, 30 October 2026 (docs/CSE443_PLMS_RAD_Coastline.pdf in [15]).',
        '[4] CSE443 Project Deliverable #2 – Software Design Document, assignment specification, Fall 2026.',
        '[5] CSE443 SDD Template (CSE443 - SDD_Template.docx), Fall 2026.',
        '[6] Google Books APIs documentation, https://developers.google.com/books',
        '[7] OMDb API – The Open Movie Database, https://www.omdbapi.com/',
        '[8] PostgreSQL 16 documentation, https://www.postgresql.org/docs/16/',
        '[9] Spring Boot and Spring Security reference documentation, https://spring.io/projects',
        '[10] Law No. 6698 on the Protection of Personal Data (KVKK), Republic of Türkiye, 2016.',
        '[11] MDN Web Docs, “Progressive web apps” and “IndexedDB API,” https://developer.mozilla.org/',
        '[12] IETF RFC 8030 (Generic Event Delivery Using HTTP Push), RFC 8291 (Message Encryption for Web Push) and RFC 8292 (VAPID).',
        '[13] WHATWG HTML Living Standard, “Server-sent events,” https://html.spec.whatwg.org/multipage/server-sent-events.html',
        '[14] Dexie.js documentation, https://dexie.org/docs/',
        '[15] Coastline Software, PLMS source code repository (README, docs/TRACEABILITY.md), https://github.com/fatihserenli-rgb/CoastlinePLMS',
        '[16] Koha Community, “Koha – open source library system,” https://koha-community.org/',
        '[17] Evergreen Project, “Evergreen ILS,” https://evergreen-ils.org/',
        '[18] LibraryThing, https://www.librarything.com/',
        '[19] Libib, https://www.libib.com/',
        '[20] calibre User Manual, https://manual.calibre-ebook.com/',
        '[21] Apache CouchDB documentation, https://docs.couchdb.org/; PouchDB, https://pouchdb.com/',
        '[22] Firebase documentation, “Cloud Firestore – Access data offline,” https://firebase.google.com/docs/firestore',
    ]
    for r in refs:
        D.p(r, after=3, align=0)

    D.h2('Overview')
    D.p('Section 2 surveys the architectures of existing systems for library and collection management, because PLMS '
        'does not replace an earlier software system. Section 3 is the system design model: an overview of the '
        'architecture (3.1), the subsystem decomposition with a UML class diagram for every subsystem (3.2), the '
        'hardware/software mapping with a UML deployment diagram (3.3), persistent data management (3.4), access '
        'control and security (3.5), global software control (3.6) and boundary conditions (3.7). Section 4 lists '
        'the services of each subsystem as operations, REST resources and synchronisation commands; these are the '
        'interfaces between the subsystems. Section 5 is the glossary. Section 6 traces the functional requirements, '
        'the nonfunctional requirements, the use cases and the analysis objects of the RAD to the subsystems and '
        'classes of the design, and lists the points of the RAD that system design has shown to be incomplete.')
    D.p('Large diagrams are placed on landscape pages. The figures use UML notation: «boundary», «control» and '
        '«entity» mark the three kinds of objects of the analysis model, «value» marks immutable value objects, '
        '«rules» marks classes that contain only business rules, and grey boxes are classes that are detailed in '
        'another figure.')

    # =================================================================================================== 2
    D.h1('Current software architecture')
    D.p('There is no existing software system that PLMS replaces: owners of personal libraries use memory, notebooks, '
        'spreadsheets and chat messages (RAD Section 2). This section therefore surveys the architectures of current '
        'systems for similar purposes. The survey made the assumptions of the PLMS architects explicit and showed which '
        'problems the new architecture has to solve.')
    D.p('**Integrated library systems.** Systems for public and academic libraries, such as the open-source Koha '
        '(Perl, MySQL/MariaDB) [16] and Evergreen (PostgreSQL) [17], use a classic multi-tier web architecture: a central '
        'application server with a relational database, a browser-based staff client and a public catalog. All rules '
        'of circulation (loan periods, holds, fines) are kept on the server, which is consistent and easy to audit. '
        'These systems assume a permanently connected staff, a server administrator and many users; they are far too '
        'heavy for one person with a home collection, and they do not work offline.')
    D.p('**Hosted cataloging services.** Web services and apps for personal collections, such as LibraryThing [18] '
        'or Libib [19], are software-as-a-service: the data lives on the provider’s servers, thin web and mobile clients read '
        'and write it through the provider’s API, and phones scan barcodes with their cameras. They are easy to start '
        'with, but the user depends on the provider, lending and reservation rules are simple or missing, and most '
        'functions need a connection.')
    D.p('**Desktop collection managers.** Single-user programs such as calibre (for e-books) [20] keep the collection in '
        'an embedded database on one computer (calibre: SQLite). They are fast and work offline, but the data is bound '
        'to that computer; using it on a phone requires copying files or running an extra server.')
    D.p('**Offline-first synchronisation.** Architectures for applications that work offline replicate data to the '
        'devices. Document replication (for example CouchDB with PouchDB in the browser [21]) copies changed documents in '
        'both directions and detects conflicting revisions; mobile back-end services (for example Firebase Firestore '
        'with offline persistence [22]) cache data and queue writes on the device. Both replicate *state*: they can detect '
        'that two devices changed the same document, but they cannot check rules that span several records, such as '
        '“a patron may borrow at most five copies” or “a copy can be on loan only once”.')
    D.table(['', 'Integrated library system', 'Hosted service', 'Desktop manager', 'PLMS'], [
        ['Data location', 'Central database', 'Provider’s servers', 'One computer', 'Central database and a full copy on every device'],
        ['Offline work', 'No', 'Mostly no', 'Yes', 'Yes, all work with the library data'],
        ['Several devices', 'Yes (online)', 'Yes (online)', 'No', 'Yes, synchronised within seconds'],
        ['Circulation rules', 'Complete, on the server', 'Simple', 'Usually none', 'Complete; checked on the device and again on the server'],
        ['Operation', 'Server and administrator', 'None (but dependency)', 'None', 'One container image; or the browser only for users'],
    ], [2.6, 3.2, 3.0, 2.8, 4.4], title='Table 2.1 – Comparison of existing architectures with PLMS', first_bold=True)
    D.p('From the survey the architects took the following assumptions and lessons, which shaped Section 3:')
    D.bullets([
        'As in integrated library systems, the business rules belong on a server that all devices trust; the '
        'circulation data of one library must never be computed differently on two devices.',
        'As in desktop managers, the user interface must not wait for the network: the whole library has to be '
        'available on each device. A personal library is small enough for this (the performance test uses 10,000 '
        'copies, NFR-8).',
        'As in offline-first systems, changes are queued on the device, but they are queued as *commands* that the '
        'server can check against its rules, not as changed rows.',
        'Unlike hosted services, the system must be easy to run by the team itself (one Docker image, free '
        'components) and must let the owner export, back up and delete the data (FR-67 – FR-69, NFR-26).',
    ])
