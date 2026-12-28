# Personal Library Management System (PLMS)

CSE 443 – Object-Oriented Analysis and Design, Gebze Technical University, Fall 2026
Team **Coastline Software**

| Member | Student ID |
|---|---|
| Ramazan Atakan Giray | 230104004011 |
| Yalçın Eren Onat | 230104004002 |
| Fatih Mehmet Serenli | 220104004012 |

## Deliverable #1 – Requirements Analysis Document

| File | Content |
|---|---|
| [`docs/CSE443_PLMS_RAD_Coastline.pdf`](docs/CSE443_PLMS_RAD_Coastline.pdf) | Requirements Analysis Document, issue 1.1 (PDF) |
| [`docs/CSE443_PLMS_RAD_Coastline.docx`](docs/CSE443_PLMS_RAD_Coastline.docx) | Same document, editable Word version |
| [`docs/diagrams/`](docs/diagrams) | All 19 figures of the document as PNG files |

The document follows the course RAD template:

1. Introduction – purpose, scope, objectives and success criteria, acronyms, references
2. Current system – how personal collections are managed today
3. Proposed system – 82 functional requirements (EARS) in 12 modules, 33 nonfunctional requirements (FURPS+), scenarios, 24 use cases, analysis object model, sequence/activity/state machine diagrams and UI mock-ups
4. Glossary of terms
5. Priority (MoSCoW)
6. Traceability – problem statement → requirements → use cases → analysis classes

## Deliverable #2 – Software Design Document

| File | Content |
|---|---|
| [`docs/CSE443_PLMS_SDD_Coastline.pdf`](docs/CSE443_PLMS_SDD_Coastline.pdf) | Software Design Document, issue 1.0 (PDF) |
| [`docs/CSE443_PLMS_SDD_Coastline.docx`](docs/CSE443_PLMS_SDD_Coastline.docx) | Same document, editable Word version |
| [`docs/diagrams/sdd/`](docs/diagrams/sdd) | All 19 figures of the document as PNG files; [`source/`](docs/diagrams/sdd/source) contains the scripts that generate the figures and the document |

The document follows the course SDD template:

1. Introduction – purpose, design goals and trade-offs, acronyms, references
2. Current software architecture – survey of similar systems
3. Proposed software architecture – 10 subsystems with UML package and class diagrams, deployment diagram, database schema, access matrix, control flow and concurrency, boundary conditions
4. Subsystem services – operations, REST resources and synchronisation commands of every subsystem
5. Glossary of terms
6. Traceability – all FR, NFR, use cases and analysis objects of the RAD → subsystems and classes

## Implementation

Version 1.0.0 – all 82 functional requirements and 24 use cases of the RAD are implemented and covered by automatic
tests ([requirements → tests](docs/TRACEABILITY.md)). Every screen is described in the
[user manual](docs/USER_MANUAL.md).

| Part | Technology |
|---|---|
| Client (`client/`) | PWA – React 19, TypeScript, Mantine, Vite, vite-plugin-pwa (Workbox), Dexie (IndexedDB), ZXing (barcode camera) |
| Desktop app (`desktop/`) | Electron, electron-builder (Windows installer) |
| Server (`server/`) | Java 17, Spring Boot 4, Spring Security, Spring JDBC (no ORM), Flyway |
| Database | PostgreSQL 16 |
| Services in Docker | PostgreSQL, Mailpit (fake SMTP), Cloudflare quick tunnel (phone tests) |
| Tests | JUnit 5 + Testcontainers, Vitest, Playwright |

## Quick start for reviewers

Only [Docker Desktop](https://www.docker.com/products/docker-desktop/) (or Docker Engine with the Compose plugin) and
[Git](https://git-scm.com/downloads) are needed: everything is built and run inside Docker. The ports **8080**, **8025**,
**1025** and **5433** must be free. The first start needs the internet.

1. Start Docker Desktop and wait until it shows **Engine running**.
2. Run in a terminal:

   ```bash
   git clone https://github.com/fatihserenli-rgb/CoastlinePLMS.git
   cd CoastlinePLMS
   docker compose up
   ```

3. The first start builds the system and takes a few minutes; later starts take seconds. PLMS is ready when this line
   appears:

   ```
   demo-1  | Log in at http://localhost:8080 with ayse@example.com / secret-123
   ```

4. Open **http://localhost:8080** and log in with the demo account `ayse@example.com` / `secret-123`: a library with
   10 books and DVDs and 4 patrons. *Create an account* gives you an empty library instead.

Every e-mail PLMS sends (account confirmation, password reset, invitation, reminders) arrives in the fake mailbox
**http://localhost:8025**. To try due dates, fines and reminders without waiting, move the date of the library in
**Settings → Developer tools**.

| Command | Effect |
|---|---|
| `Ctrl+C`, then `docker compose up` | Stops the system and starts it again with the same data |
| `docker compose down -v` | Removes the containers **and all data**; the next `up` starts with a fresh demo library |

| Problem | Solution |
|---|---|
| `failed to connect to the docker API` / `Cannot connect to the Docker daemon` | Docker Desktop is not running; start it and wait for *Engine running*. |
| `port is already allocated` / `address already in use` | Another program (or another PLMS) uses 8080, 8025, 1025 or 5433. Close it and run `docker compose up` again. |
| `Filename too long` while cloning (Windows) | Clone into a shorter folder, e.g. `C:\plms`. |
| `demo-1 … the login failed` | The database already has the demo account with another password. Use `docker compose down -v` for a fresh start. |
| Online details find nothing | Google Books refuses requests without a key when its shared daily quota is used up; enter your own key in *Settings → Online details*. DVDs need a free OMDb key. Entering the details by hand always works. |

## Development

Requirements: Node.js 22 or newer, pnpm 10 or newer (`npm install -g pnpm`), JDK 17 or newer (the Maven wrapper is
included) and a running Docker.

```bash
pnpm install
pnpm dev        # PostgreSQL + Mailpit in Docker, server on :8080, client on http://localhost:5173
pnpm demo       # in a second terminal: the demo account with the demo library
```

| Command | What it does |
|---|---|
| `pnpm start` | Production mode without the Docker image: builds the client and serves everything from http://localhost:8080 |
| `pnpm tunnel` | While `pnpm dev` runs: a temporary HTTPS address with a QR code for tests on a real phone |
| `pnpm desktop` / `pnpm desktop:dist` | Desktop app for http://localhost:8080 / Windows installer in `desktop/release/` |
| `pnpm traceability` / `pnpm licenses` | Writes [`docs/TRACEABILITY.md`](docs/TRACEABILITY.md) / [`docs/LICENSES.md`](docs/LICENSES.md) |
| `pnpm stop` / `pnpm reset-db` | Stops the Docker containers / removes them **and the database data** |

### Automatic tests

| Suite | Command | Count |
|---|---|---|
| Server (JUnit, real PostgreSQL in a test container) | `pnpm test:server` | 289 tests |
| Client (Vitest) | `pnpm test:client` | 333 tests |
| End-to-end (Playwright, `desktop` and `phone`) | `pnpm e2e` | 126 tests: 116 run, 10 are skipped on purpose (checks for only one of the two screen sizes, optional performance and manual-screenshot runs) |

`pnpm test` runs the first two. The end-to-end tests need the test browser once
(`cd client && npx playwright install chromium`) and the running system. Run them against the **production build**
(`pnpm start` or `docker compose up`); only there the app is stored on the device, so against `pnpm dev` the tests of
starting without a connection are skipped as well:

```bash
PLMS_BASE_URL=http://localhost:8080 pnpm e2e          # PowerShell: $env:PLMS_BASE_URL='http://localhost:8080'; pnpm e2e
```

### Real use

The image of the [`Dockerfile`](Dockerfile) runs on any container host. Set `PLMS_DB_URL`, `PLMS_DB_USER`,
`PLMS_DB_PASSWORD` (PostgreSQL 16), `PLMS_SMTP_HOST`, `PLMS_SMTP_PORT`, `PLMS_SMTP_USER`, `PLMS_SMTP_PASSWORD`,
`PLMS_PUBLIC_URL` and `PLMS_ALLOWED_ORIGINS` (address of the app), and keep `PLMS_DEV_TOOLS=false`. Outside `localhost`
HTTPS is required: put PLMS behind a TLS proxy that sets `X-Forwarded-Proto` and start it with
`SERVER_FORWARD_HEADERS_STRATEGY=native`.

## The system in short

PLMS helps the owner of a home collection of books and DVDs (the *librarian*) to catalog items and their physical copies, enrich them with data from Google Books and OMDb, lend copies to friends and family (*patrons*) with due dates, reservations and fines, keep custom lists and track reading/viewing progress.

- **Platforms:** progressive web application (PWA) – runs in the browser and can be installed on Windows, macOS, Linux, Android and iOS.
- **Accounts and sync:** each library belongs to an account; the data is kept in a cloud database and synchronised across the user's devices.
- **Offline:** every device keeps a local copy; everything except registration, password reset, online metadata and e-mail works offline and is synchronised when the connection returns.

## Repository structure

```
CoastlinePLMS/
├── README.md
├── docker-compose.yml   PLMS, PostgreSQL, Mailpit, demo data
├── Dockerfile           image of the whole system (server + built client)
├── client/              PWA client (React + TypeScript); e2e/ – end-to-end tests
├── desktop/             Windows desktop app (Electron)
├── server/              PLMS Server (Java 17, Spring Boot)
├── rules/               test vectors shared by the Java and TypeScript rules
├── scripts/             scripts behind the pnpm commands
└── docs/
    ├── CSE443_PLMS_RAD_Coastline.docx / .pdf    Deliverable #1
    ├── CSE443_PLMS_SDD_Coastline.docx / .pdf    Deliverable #2
    ├── USER_MANUAL.md   user manual; manual/ – its screenshots
    ├── TRACEABILITY.md, PERFORMANCE.md, LICENSES.md
    └── diagrams/        figures of the RAD; sdd/ – figures of the SDD
```
