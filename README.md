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

The source code of PLMS 1.0.0 is added to this repository in three parts:

| Part | Content | Status |
|---|---|---|
| 1 | `server/` (Java 17, Spring Boot: web, application, domain and infrastructure layers, database migrations), `rules/` (shared rule test vectors), `docker-compose.yml`, [requirements → tests](docs/TRACEABILITY.md), [performance](docs/PERFORMANCE.md), [licences](docs/LICENSES.md) | available |
| 2 | `client/` (React PWA) without the screens: local store and synchronisation, device rules, components; workspace files; server tests (`server/src/test`) | to follow |
| 3 | `client/src/pages` (screens), `client/e2e` (end-to-end tests), `desktop/` (Electron), `scripts/`, `Dockerfile`, user manual | to follow |

The server of part 1 can already be built on its own (Java 17 is needed):

```bash
cd server
./mvnw -DskipTests package        # Windows: .\mvnw.cmd -DskipTests package
```

The complete system (`docker compose up`) needs all three parts.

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
├── rules/               test vectors shared by the Java and TypeScript rules
├── server/              PLMS Server (Java 17, Spring Boot)
└── docs/
    ├── CSE443_PLMS_RAD_Coastline.docx / .pdf    Deliverable #1
    ├── CSE443_PLMS_SDD_Coastline.docx / .pdf    Deliverable #2
    ├── TRACEABILITY.md, PERFORMANCE.md, LICENSES.md
    └── diagrams/        figures of the RAD; sdd/ – figures of the SDD
```
