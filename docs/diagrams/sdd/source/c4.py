W4 = [3.4, 5.4, 4.9, 2.3]
H4 = ['Service', 'Operation(s) and class', 'Interface', 'Used by']


def build(D):
    # =================================================================================================== 4
    D.h1('Subsystem services')
    D.p('This section lists the services that each subsystem offers to the others, in terms of operations. Three '
        'kinds of interfaces are used: **REST resources** of the server (method and path below /api), '
        '**synchronisation commands** that a device sends through POST /api/sync/push and that the server dispatches '
        'to the CommandHandler of the subsystem, and **internal operations** that one server subsystem calls on '
        'another inside the same transaction. Data flows back to the devices through the **change feed** '
        '(GET /api/sync/pull): each subsystem contributes the row types named in the tables. The exact signatures, '
        'pre- and postconditions will be detailed in the Object Design Document; the class diagrams of Section 3.2 '
        'already show the parameters.')

    D.h2('ACC – Accounts and Access')
    D.table(H4, [
        ['Register an account', 'RegistrationControl.register', 'POST /api/auth/register', 'client'],
        ['Confirm the e-mail address', 'RegistrationControl.verifyEmail, resendVerification', 'POST /api/auth/verify-email, /api/auth/resend-verification', 'client'],
        ['Log in, log out, current user', 'LoginControl.login, logout; AuthController.me', 'POST /api/auth/login, /api/auth/logout; GET /api/auth/me', 'client'],
        ['Authenticate a request', 'LoginControl.authenticate → CurrentUser', 'internal (SessionAuthenticationFilter)', 'all subsystems'],
        ['Change or reset the password', 'LoginControl.changePassword; PasswordResetControl.requestReset, resetPassword',
         'POST /api/auth/change-password, /api/auth/forgot-password, /api/auth/reset-password', 'client'],
        ['Delete the account', 'LoginControl.deleteAccount', 'POST /api/auth/delete-account', 'client'],
        ['List and sign out devices', 'DeviceControl.devices, signOut', 'GET /api/devices; DELETE /api/devices/{id}', 'client'],
        ['Patron self-service settings and logins', 'SelfServiceControl.settings, setEnabled, state, invite, removeLogin',
         'GET, PUT /api/self-service; GET, DELETE /api/self-service/patrons/{patronId}; POST …/{patronId}/invite', 'client'],
        ['Accept an invitation', 'SelfServiceControl.invitation, accept', 'GET /api/auth/invitation; POST /api/auth/accept-invitation', 'client (patron)'],
        ['Patron portal', 'PatronPortalControl.account, renew, search, item, reserve, cancelReservation',
         'GET /api/patron/account, /api/patron/catalog, /api/patron/catalog/{itemId}; POST /api/patron/loans/{loanId}/renew, '
         '/api/patron/reservations, /api/patron/reservations/{id}/cancel', 'client (patron)'],
    ], W4, title='Table 4.1 – Services of ACC', size=8)

    D.h2('CAT – Catalog')
    D.table(H4, [
        ['Add, change, remove media items', 'CatalogControl.addMediaItem, updateMediaItem, removeMediaItem',
         'commands AddMediaItem, UpdateMediaItem, RemoveMediaItem', 'client'],
        ['Add, change, remove copies; lost and found', 'CatalogControl.addCopy, updateCopy, removeCopy, markCopyLost, markCopyFound',
         'commands AddCopy, UpdateCopy, RemoveCopy, MarkCopyLost, MarkCopyFound', 'client'],
        ['Change the status of a copy and record its history', 'CatalogControl.changeForLoan, changeStatus, recordEvent, requireCopy, copyLabel',
         'internal', 'CIRC'],
        ['Catalog data for the devices', 'CatalogChangeSource.changesSince', 'change feed: mediaItem, copy, copyEvent', 'SYNC'],
        ['Search, filters, duplicates, ISBN', 'search.matchesText, matchesFilters; duplicates.possibleDuplicates, findByIsbn; Isbn.normalize',
         'device-side functions', 'client screens'],
    ], W4, title='Table 4.2 – Services of CAT', size=8)

    D.h2('META – Online Metadata')
    D.table(H4, [
        ['Find book details', 'MetadataLookupControl.lookupBook → BookMetadataGateway', 'GET /api/metadata/book?isbn=…&title=…&author=…', 'client'],
        ['Find DVD details', 'MetadataLookupControl.lookupDvd → FilmMetadataGateway', 'GET /api/metadata/dvd?title=…&year=…', 'client'],
        ['Manage the API keys of the library', 'MetadataLookupControl.keys, saveKey', 'GET /api/metadata/keys; PUT, DELETE /api/metadata/keys/{service}', 'client'],
    ], W4, title='Table 4.3 – Services of META', size=8)

    D.h2('CIRC – Circulation')
    D.table(H4, [
        ['Manage patrons', 'PatronControl.addPatron, updatePatron, deactivatePatron, reactivatePatron, erasePersonalData',
         'commands AddPatron, UpdatePatron, DeactivatePatron, ReactivatePatron, ErasePatron', 'client'],
        ['Lend, return, renew', 'LendCopyControl.lend; ReturnCopyControl.returnCopy; RenewLoanControl.renew',
         'commands LendCopy, ReturnCopy, RenewLoan', 'client; ACC (patron renews)'],
        ['Reserve and cancel', 'ReservationControl.reserve, cancel', 'commands ReserveMediaItem, CancelReservation', 'client; ACC (patron)'],
        ['Payments and waivers', 'FineControl.recordPayment, waive', 'commands RecordPayment, WaiveFine', 'client'],
        ['Holds for returned or found copies', 'ReservationControl.holdForNext, isHeldFor, isWaitingFor, fulfil, cancelAllOf',
         'internal', 'CIRC, CAT (HoldFinder)'],
        ['Fines of a closed loan', 'FineControl.assessLateFine, replacementFine', 'internal', 'CIRC (return)'],
        ['Expire holds', 'ReservationControl.expireHolds via HoldExpiryCheck', 'LibraryCheck', 'SYNC, NOTIF (timer)'],
        ['Open obligations of a patron', 'ObligationSource.obligationsOf (LoanObligations, FineObligations)', 'internal interface', 'CIRC (patrons)'],
        ['Circulation data for the devices', 'PatronChangeSource, LoanChangeSource, ReservationChangeSource, FineChangeSource',
         'change feed: patron, loan, reservation, fine', 'SYNC'],
    ], W4, title='Table 4.4 – Services of CIRC', size=8)

    D.h2('NOTIF – Notifications')
    D.table(H4, [
        ['Issue a notification', 'NotificationCenter.issue (deduplicated; observers informed after commit)', 'internal', 'CIRC, CAT, PERS, checks'],
        ['Mark notifications as read', 'NotificationCenter.markRead', 'command MarkNotificationsRead', 'client'],
        ['Notification settings', 'NotificationControl.settings, setEmailReminders, setReadingReminders',
         'GET, PUT /api/notifications/settings', 'client'],
        ['Device notifications', 'NotificationControl.subscribe, unsubscribe, sendTest',
         'POST, DELETE /api/notifications/push-subscription; POST /api/notifications/push-test', 'client'],
        ['Run the checks now', 'NotificationControl.runChecksNow', 'POST /api/notifications/check', 'client (developer tools)'],
        ['Time-driven checks', 'LoanMonitor, ReadingReminderCheck (LibraryCheck.due, run)', 'LibraryCheck', 'SYNC, HourlyChecks'],
        ['Notifications for the devices', 'NotificationSync / notification change source', 'change feed: notification', 'SYNC'],
    ], W4, title='Table 4.5 – Services of NOTIF', size=8)

    D.h2('PERS – Personal Collection')
    D.table(H4, [
        ['Manage custom lists', 'ListControl.create, update, delete, add, remove, reorder',
         'commands CreateList, UpdateList, DeleteList, AddToList, RemoveFromList, ReorderList', 'client'],
        ['Remove an item from every list', 'ListControl.removeEverywhere', 'internal', 'CAT'],
        ['Track progress', 'ProgressControl.logSession, deleteSession, restart, review',
         'commands LogSession, DeleteSession, RestartProgress, ReviewItem', 'client'],
        ['Suggestions and sort orders', 'listRules.suggestions, sortRows; progressRules.estimatedMinutesLeft', 'device-side functions', 'client screens'],
        ['Lists and progress for the devices', 'ListSync, ProgressSync change sources', 'change feed: customList, progress', 'SYNC'],
    ], W4, title='Table 4.6 – Services of PERS', size=8)

    D.h2('REP – Reports and Inventory')
    D.table(H4, [
        ['Inventory and dashboard figures', 'reports.inventory; useCopyCounts', 'device-side function', 'client screens'],
        ['Reports', 'reports.overdueLoans, outstandingFines, mostBorrowed, patronHistory, readingStatistics', 'device-side functions', 'client screens'],
        ['Library data for reports', 'useLibraryData (reads PlmsDatabase)', 'device-side hook', 'REP'],
    ], W4, title='Table 4.7 – Services of REP', size=8)

    D.h2('DATA – Library Policy and Data')
    D.table(H4, [
        ['Library and policy', 'LibraryControl.overview, updatePolicy; PolicyRules.check', 'GET /api/library; command UpdatePolicy', 'client'],
        ['Time of a library', 'LibraryClock.now, today', 'internal', 'all server subsystems'],
        ['Developer clock', 'DevClockControl.state, moveBy, setDate, reset', 'GET, POST /api/dev/clock', 'client (only with developer tools)'],
        ['Backup and restore', 'BackupControl.backupFile, restore, autoBackups, autoBackupFile, restoreAutoBackup, makeAutoBackup',
         'GET /api/data/backup; POST /api/data/restore; GET /api/data/auto-backups, /api/data/auto-backups/{id}; '
         'POST /api/data/auto-backups/{id}/restore; POST /api/dev/auto-backup', 'client; DailyBackups'],
        ['CSV export and import', 'ExportControl.zip; ImportControl.importCatalog', 'GET /api/data/export; POST /api/data/import/catalog', 'client'],
        ['Policy and clock for the devices', 'PolicyChangeSource, ClockChangeSource', 'change feed: libraryPolicy, libraryClock', 'SYNC'],
    ], W4, title='Table 4.8 – Services of DATA', size=8)

    D.h2('SYNC – Synchronisation')
    D.table(H4, [
        ['Apply commands', 'SyncControl.push → CommandHandler.handle', 'POST /api/sync/push (at most 500 commands)', 'client (SyncEngine)'],
        ['Fetch changes', 'SyncControl.pull → ChangeSource.changesSince', 'GET /api/sync/pull?since=…&limit=…', 'client (SyncEngine)'],
        ['Live updates', 'LiveUpdateHub.open, waitForChange, onLibraryChanged', 'GET /api/sync/stream (SSE); GET /api/sync/wait?since=… (long polling)', 'client (SyncEngine)'],
        ['Change outside a command', 'SyncControl.change', 'internal', 'DATA (restore, import)'],
        ['Run due checks', 'SyncControl.runChecks → LibraryCheck', 'internal', 'NOTIF (HourlyChecks)'],
        ['Registration of modules', 'CommandHandler, ChangeSource, LibraryCheck', 'internal interfaces', 'all functional subsystems'],
        ['Local changes on the device', 'SyncEngine.enqueue, syncNow, start, stop; conflicts.keepMine, keepTheirs', 'device-side', 'client screens, ACC (login, logout)'],
    ], W4, title='Table 4.9 – Services of SYNC', size=8)

    D.h2('PLAT – Platform Services')
    D.table(H4, [
        ['System status', 'SystemController.health; DatabaseStatusProbe.probe', 'GET /api/system/health', 'client, container health check'],
        ['Error format', 'ApiExceptionHandler; ApiError (code, message, hint, details)', 'every REST answer with status ≥ 400', 'all'],
        ['Client files', 'ClientFiles (index.html for application paths, caching rules)', 'GET / and static files', 'browsers, Electron'],
        ['HTTP access from the device', 'lib/api, lib/http (X-PLMS-Client header, ApiError, UNAUTHORIZED_EVENT)', 'device-side', 'all client modules'],
    ], W4, title='Table 4.10 – Services of PLAT', size=8)

    # =================================================================================================== 5
    D.h1('Glossary of Terms')
    D.p('The domain terms are used as defined in the glossary of the RAD (Section 4 of [3]); the most important ones '
        'are repeated here together with the terms introduced by the system design.')
    D.table(['Term', 'Definition'], [
        ['Boundary object', 'An object that represents the interface between an actor or external system and PLMS: screens and dialogs on the device, REST controllers and gateways on the server.'],
        ['Change feed', 'The list of rows of a library that changed after a given version, delivered by GET /api/sync/pull.'],
        ['Command', 'A description of one change made by the librarian (for example LendCopy with copy, patron and time). Commands are applied on the device, queued and applied again by the server.'],
        ['Conflict', 'A queued change that contradicts a change made meanwhile on another device (the same field edited, the same copy lent); both versions are shown and the librarian chooses (FR-81).'],
        ['Control object', 'An object that carries out a use case and coordinates entity objects, for example LendCopyControl.'],
        ['Copy', 'A physical exemplar of a media item with shelf location, condition and status (Available, OnLoan, Held, Lost).'],
        ['Data epoch', 'A number of a library that grows when its data is replaced by a restore; a device with another epoch downloads the library again.'],
        ['Developer clock', 'A per-library time offset used in development and review installations to try date-dependent functions; off in real use.'],
        ['Device', 'A browser profile or desktop application in which a user is logged in; it has its own session and local store.'],
        ['Entity object', 'An object that represents persistent information of the application domain, for example Loan or Patron.'],
        ['Gateway', 'A class that adapts an external system (Google Books, OMDb, SMTP, Web Push) to an interface of the application layer.'],
        ['Hold', 'The state of a returned copy that is kept for the first patron in the reservation queue until the hold expiry date.'],
        ['Librarian', 'The owner of a library account who manages the collection.'],
        ['Library', 'The data of one librarian account: catalog, patrons, circulation, lists, progress, notifications and policy.'],
        ['Library lock', 'The row lock on the library that serialises all changes of one library on the server.'],
        ['Library policy', 'The ten configurable values that govern loans, renewals, fines, blocking, holds and reminders (FR-65).'],
        ['Live update', 'An event from the server telling a device that its library has a new version (server-sent event or answer to a long poll).'],
        ['Local store', 'The IndexedDB database on a device that holds the copy of the library, the outbox and the metadata of the synchronisation.'],
        ['Media item', 'A book or DVD as a title in the catalog, independent of its copies.'],
        ['Observer', 'A design pattern in which a subject (NotificationCenter) informs registered observers (push, e-mail) of new notifications.'],
        ['Outbox', 'The persistent queue of commands on a device that have not yet been confirmed by the server.'],
        ['Patron', 'A person who borrows copies; may have a self-service login.'],
        ['Rejected change', 'A queued command that the server refused because it violates a rule; it is listed on the device with reason and hint.'],
        ['Repository', 'An infrastructure class that stores and loads the entity objects of one kind in the central database.'],
        ['Server rows / shown rows', 'The two copies of every synchronised object on a device: as last received from the server, and with the queued changes of the device applied.'],
        ['Session', 'The login of one user on one device, identified by a token in an HttpOnly cookie.'],
        ['Standing', 'The derived state of a patron used by the rules: active and overdue loans, unpaid fines and whether the patron is blocked.'],
        ['Tombstone', 'A row marked with deleted_at instead of being removed, so that the devices learn about the removal.'],
        ['Version', 'The number of the last change of a row, taken from a global sequence; the version of a library is the highest version of its rows.'],
    ], [3.4, 12.6], title='Table 5.1 – Glossary', first_bold=True)

    # =================================================================================================== 6
    D.h1('Traceability')
    D.p('This section traces the RAD [3] to the design. Table 6.1 links every functional requirement to one or more '
        'subsystems and classes, as required by the assignment [4]; Table 6.2 does the same for the nonfunctional '
        'requirements, Table 6.3 for the use cases, and Table 6.4 maps the analysis objects of the RAD to the classes '
        'of the design. Classes in *italics* belong to the client. The automatic tests that verify each requirement '
        'are listed in docs/TRACEABILITY.md of the repository [15].')

    D.h2('Functional requirements to subsystems and classes')
    fr = [
        ('FR-1', 'ACC', 'LoginControl, SessionAuthenticationFilter, SecurityConfig, *RequireAuth*'),
        ('FR-2', 'ACC', 'LoginControl.login, UserAccount.withFailedLogin, isLoginBlocked'),
        ('FR-3', 'ACC', 'LoginControl.changePassword, PasswordRules'),
        ('FR-4', 'CIRC', 'PatronControl.addPatron, PatronRules.clean, Patron, PatronData'),
        ('FR-5', 'CIRC', 'PatronControl.updatePatron, EditConflicts'),
        ('FR-6', 'CIRC', 'PatronControl.deactivatePatron, PatronRules.checkCanDeactivate'),
        ('FR-7', 'CIRC', 'PatronRules.checkCanDeactivate, OpenObligations, ObligationSource, LoanObligations, FineObligations'),
        ('FR-8', 'ACC', 'SelfServiceControl, PatronPortalControl, SelfServiceController, SecurityConfig (role PATRON)'),
        ('FR-9', 'CAT', 'MediaKind, MediaItemData'),
        ('FR-10', 'CAT', 'CatalogControl.addMediaItem, CatalogRules.clean, MediaItem, MediaItemData'),
        ('FR-11', 'CAT', 'CatalogControl.addMediaItem, CatalogRules.clean, MediaItemData'),
        ('FR-12', 'CAT', 'CatalogControl.addCopy, Copy, CopyData, CopyStatus'),
        ('FR-13', 'CAT', '*CameraScanner, ScanPage, duplicates.findByIsbn*, Isbn.normalize'),
        ('FR-14', 'CAT', '*duplicates.possibleDuplicates, MediaItemFormPage*'),
        ('FR-15', 'CAT', 'CatalogControl.updateMediaItem, updateCopy, EditConflicts'),
        ('FR-16', 'CAT, PERS', 'CatalogControl.removeMediaItem, removeCopy, ListControl.removeEverywhere'),
        ('FR-17', 'CAT', 'CopyRules.checkRemovable, DomainException'),
        ('FR-18', 'CAT', '*search.matchesText, CatalogPage*'),
        ('FR-19', 'CAT', '*search.matchesFilters, CatalogPage*'),
        ('FR-20', 'CAT, CIRC', '*MediaItemPage, useMediaItem, useItemLoanRows, useItemReservationRows*, CopyEvent'),
        ('FR-21', 'META', 'MetadataLookupControl.lookupBook, GoogleBooksGateway'),
        ('FR-22', 'META', 'MetadataLookupControl.lookupDvd, OmdbGateway'),
        ('FR-23', 'META', '*OnlineLookup, useOnlineLookup*, OnlineMetadata'),
        ('FR-24', 'META', '*useOnlineLookup.defaultChoices, OnlineLookup*'),
        ('FR-25', 'META', 'JsonHttp (deadline), MetadataServiceException, *useOnlineLookup*'),
        ('FR-26', 'META, CAT', 'OnlineMetadata (source, sourceLink), *OnlineDetails*'),
        ('FR-27', 'CIRC', 'LendCopyControl.lend, LoanRules.dueDate, LoanTerms.of, SyncControl.businessTime'),
        ('FR-28', 'CIRC', 'LoanRules.checkCanLend, PatronStanding, *loanRules.lendRefusal*'),
        ('FR-29', 'CIRC, CAT', 'LendCopyControl, CatalogControl.changeForLoan'),
        ('FR-30', 'CIRC', 'ReturnCopyControl.returnCopy, Loan.closed'),
        ('FR-31', 'CIRC', 'ReturnCopyControl, ReservationControl.holdForNext'),
        ('FR-32', 'CIRC', 'RenewLoanControl.renew, LoanRules.renew, Loan.renewed'),
        ('FR-33', 'CIRC', 'LoanRules.renew, ReservationControl.isWaitingFor'),
        ('FR-34', 'CAT, CIRC', 'CatalogControl.markCopyLost, ReturnCopyControl (lost, condition), CopyEvent'),
        ('FR-35', 'CAT, CIRC', 'CopyEvent, Loan, *reports.patronHistory*'),
        ('FR-36', 'CIRC', 'ReservationControl.reserve, positionOf, Reservation'),
        ('FR-37', 'CIRC', 'ReservationRules.checkCanReserve'),
        ('FR-38', 'CIRC', 'ReservationControl.holdForNext, Reservation.ready, ReservationRules.holdExpiry'),
        ('FR-39', 'CIRC, NOTIF', 'HoldExpiryCheck, ReservationControl.expireHolds, Reservation.holdExpired'),
        ('FR-40', 'CIRC', 'ReservationControl.cancel, positionOf (derived queue position)'),
        ('FR-41', 'CIRC', 'FineControl.assessLateFine, FineRules.lateFine, daysCharged'),
        ('FR-42', 'CIRC', 'FineControl.recordPayment, FineRules.checkPayment, Fine.paid, Payment'),
        ('FR-43', 'CIRC', 'FineControl.waive, FineRules.checkWaiver, Fine.waived'),
        ('FR-44', 'CIRC', 'PatronStanding.blocked, blockedBecause, *patronRules.isBlocked*'),
        ('FR-45', 'CIRC', 'FineControl.replacementFine, FineRules.checkReplacementAmount, ReturnCopyControl'),
        ('FR-46', 'REP', '*reports.inventory, useCopyCounts*'),
        ('FR-47', 'NOTIF, CAT', 'NotificationRules.fellBelowThreshold, lowStock, CatalogControl.changeStatus, NotificationCenter'),
        ('FR-48', 'REP', '*reports.inventory, InventoryReport*'),
        ('FR-49', 'NOTIF, SYNC', 'HourlyChecks, SyncControl.runChecks, LibraryCheck'),
        ('FR-50', 'NOTIF', 'LoanMonitor, NotificationRules.forLoan'),
        ('FR-51', 'NOTIF', 'LoanMonitor, NotificationRules.forLoan (one per day)'),
        ('FR-52', 'NOTIF, CIRC', 'NotificationRules.ready, holdExpired, ReservationControl, HoldExpiryCheck'),
        ('FR-53', 'NOTIF', 'NotificationCenter, PushObserver, WebPushGateway, *NotificationBell, useNotifications*'),
        ('FR-54', 'NOTIF', 'MailReminderObserver, SmtpMailGateway, NotificationControl.setEmailReminders'),
        ('FR-55', 'PERS', 'ListControl.create, ListRules.cleanName, checkNameFree'),
        ('FR-56', 'PERS', 'ListControl.add, CustomList.Entry'),
        ('FR-57', 'PERS', 'ListControl.remove, delete'),
        ('FR-58', 'PERS', 'ListControl.reorder, ListRules.reorder, ListSort, *listRules.sortRows*'),
        ('FR-59', 'PERS', 'ProgressControl.logSession, ProgressRules.log, Progress.Session'),
        ('FR-60', 'PERS', 'ProgressControl.logSession, ProgressRules.log, ProgressRules.unit'),
        ('FR-61', 'PERS', 'ProgressRules.percent, *progressRules.estimatedMinutesLeft, ProgressCard*'),
        ('FR-62', 'PERS', 'ProgressRules.log (capped)'),
        ('FR-63', 'PERS, CAT', 'ProgressRules.log, ProgressControl.review, MediaItemData.personalRating'),
        ('FR-64', 'REP', '*reports.overdueLoans, outstandingFines, mostBorrowed, patronHistory, readingStatistics, ReportsPage*'),
        ('FR-65', 'DATA, CIRC', 'LibraryControl.updatePolicy, PolicyRules, LibraryPolicy, LoanTerms (copied per loan)'),
        ('FR-66', 'SYNC', 'SyncControl, repositories (PostgreSQL), *PlmsDatabase*'),
        ('FR-67', 'DATA', 'BackupControl.backupFile, BackupRepository.dump, *saveFile*'),
        ('FR-68', 'DATA, SYNC', 'BackupControl.restore, BackupRepository.replace, SyncControl.change, *SyncEngine.resetLibrary*'),
        ('FR-69', 'DATA', 'ExportControl.files, zip, Csv.write'),
        ('FR-70', 'ACC, DATA', 'RegistrationControl.register, UserAccount.register, Library.createFor, LibraryPolicy.defaults, AccountMails'),
        ('FR-71', 'ACC', 'PasswordResetControl, AccountToken, TokenPurpose.RESET_PASSWORD'),
        ('FR-72', 'ACC, SYNC', 'LoginControl.logout, *AuthContext, useGuardedLogout, PlmsDatabase.wipe*'),
        ('FR-73', 'PERS', '*listRules.suggestions*, ListControl.add'),
        ('FR-74', 'PERS, NOTIF', 'ReadingReminderCheck, NotificationRules.readingReminder'),
        ('FR-75', 'PERS, NOTIF', 'ProgressRules.milestone, NotificationRules.milestone, NotificationCenter'),
        ('FR-76', 'PERS', 'Progress.sessionsOfRound, *ProgressCard*'),
        ('FR-77', 'DATA, CAT', 'ImportControl.importCatalog, Csv.parse, CatalogControl'),
        ('FR-78', 'SYNC', 'LiveUpdateHub, SyncController.stream, waitForChange, *SyncEngine.openStream, longPoll*'),
        ('FR-79', 'SYNC', '*SyncEngine.enqueue, PlmsDatabase (outbox)*, device rules'),
        ('FR-80', 'SYNC', '*SyncEngine.pushAll*, SyncControl.push, SyncRepository (processed_command)'),
        ('FR-81', 'SYNC', 'EditConflicts, ConflictException, LendCopyControl (copyVersion), *ConflictDialog, conflicts.keepMine, keepTheirs*'),
        ('FR-82', 'ACC', 'DeviceControl.devices, signOut, UserSessionRepository.revokeRemotely, *DevicesCard*'),
    ]
    order = lambda r: int(r[0].split('-')[1])
    D.table(['Req.', 'Subsystem', 'Classes and operations'], [list(r) for r in sorted(fr, key=order)], [1.6, 2.4, 12.0],
            title='Table 6.1 – Functional requirements to subsystems and classes', size=8, first_bold=True)

    D.h2('Nonfunctional requirements to subsystems and design decisions')
    nfr = [
        ('NFR-1', 'CIRC, PLAT', '*LendDialog* is reachable from the item page (*MediaItemPage*), the dashboard (*QuickActions*) and the scanner (*ScanPage*); eligibility is shown before confirming (3.2 REP).'),
        ('NFR-2', 'PLAT', 'DomainException and ApiError carry code, message and hint; rejected commands keep them (3.2 PLAT, 3.7).'),
        ('NFR-3', 'PLAT', 'AppLayout: side menu on wide screens, bottom bar on phones.'),
        ('NFR-4', 'PLAT', 'English texts and validation messages; date and amount formatting in *lib/format*.'),
        ('NFR-5', 'SYNC, DATA', 'One transaction per command under the library lock (SyncControl.push, SyncRepository); restore and import in one transaction (SyncControl.change) (3.6).'),
        ('NFR-6', 'SYNC', 'Persistent outbox (*PlmsDatabase, SyncEngine*); logout warning (*useGuardedLogout*); unsent changes kept when a session ends (3.6, 3.7).'),
        ('NFR-7', 'DATA', 'DailyBackups, BackupRepository.keepNewest(7) (3.4).'),
        ('NFR-8', 'CAT, REP', 'Search on the local copy with *search.matchesText, matchesFilters* (3.2); measured with 10,000 copies (docs/PERFORMANCE.md).'),
        ('NFR-9', 'PLAT, SYNC', 'Service worker cache; *DashboardPage* reads from the local store (*PlmsDatabase*) before synchronising (3.7).'),
        ('NFR-10', 'META', 'Asynchronous lookups (*useOnlineLookup*); deadline of 4.5 s on the server (JsonHttp), 5 s on the device.'),
        ('NFR-11', 'DATA', 'LibraryPolicy edited in the settings; PolicyRules validation.'),
        ('NFR-12', 'all', 'Rule classes without side effects (LoanRules, FineRules, ReservationRules, PolicyRules, ListRules, ProgressRules); shared test vectors for Java and TypeScript.'),
        ('NFR-13', 'CAT, CIRC', 'MediaKind and MediaItemData; circulation refers only to Copy.'),
        ('NFR-14', 'all', 'Client: React and TypeScript PWA (*pages, SyncEngine*); server: Java 17 with the rules and the synchronisation (LoanRules, SyncControl) (3.1).'),
        ('NFR-15', 'SYNC, PLAT', 'PostgreSQL through Spring JDBC (repositories, for example LoanRepository); IndexedDB through Dexie (*PlmsDatabase*) (3.4).'),
        ('NFR-16', 'NOTIF', 'NotificationCenter (subject) and NotificationObserver (3.2 NOTIF).'),
        ('NFR-17', 'all', 'DomainException with ErrorCode, turned into ApiError (ApiExceptionHandler) or a rejected command result (CommandResult).'),
        ('NFR-18', 'all', 'GitHub repository [15]; UML models in Figures 3.1 – 3.19 of this document and in the RAD.'),
        ('NFR-19', 'META', 'GoogleBooksGateway over HTTPS with JSON (JsonHttp).'),
        ('NFR-20', 'META, DATA', 'OmdbGateway; OMDb key stored per library on the server (MetadataLookupControl.saveKey).'),
        ('NFR-21', 'CAT', 'Keyboard-like input for USB scanners; CameraScanner with ZXing.'),
        ('NFR-22', 'DATA', 'Csv and ExportControl: UTF-8 with header row.'),
        ('NFR-23', 'ACC, NOTIF', 'MailGateway implemented by SmtpMailGateway.'),
        ('NFR-24', 'PLAT', 'PWA for the browsers; Electron shell for Windows (3.3).'),
        ('NFR-25', 'PLAT, ACC', 'Users need only a browser; new accounts start with an empty library (RegistrationControl).'),
        ('NFR-26', 'CIRC, ACC', 'Patron erasure (PatronControl.erasePersonalData), account deletion (LoginControl.deleteAccount), data only in the account’s library (3.5).'),
        ('NFR-27', 'ACC', 'BCrypt password hashes (LoginControl); tokens stored as SHA-256 hashes (SecretTokens).'),
        ('NFR-28', 'META', 'OnlineMetadata (source, sourceLink), shown with the data by *OnlineDetails*.'),
        ('NFR-29', 'all', 'Only permissively licensed components (Table 3.3, docs/LICENSES.md).'),
        ('NFR-30', 'PLAT', 'Responsive layout and touch input with Mantine (*AppLayout*).'),
        ('NFR-31', 'PLAT', 'One client code base (*routes, AppLayout*) for browsers, installed PWA and Electron.'),
        ('NFR-32', 'PLAT', 'REST and JSON over HTTPS (controllers of the web layer, *api*) through the TLS reverse proxy (3.3).'),
        ('NFR-33', 'ACC, PLAT', 'Library scoping of every query (CurrentUser.libraryId), roles (SecurityConfig); encryption at rest by the database host (3.4, 3.5).'),
    ]
    D.table(['Req.', 'Subsystem', 'Design decision and classes (section)'], [list(r) for r in sorted(nfr, key=order)], [1.6, 2.4, 12.0],
            title='Table 6.2 – Nonfunctional requirements to subsystems, design decisions and classes', size=8, first_bold=True)

    D.h2('Use cases to subsystems and control objects')
    uc = [
        ('UC-1 Log In', 'ACC', 'LoginControl, *AuthContext*'),
        ('UC-2 Manage Patron Accounts', 'CIRC', 'PatronControl, PatronRules, *patronRules*'),
        ('UC-3 Add Media Item', 'CAT', 'CatalogControl.addMediaItem, *duplicates*'),
        ('UC-4 Retrieve Online Metadata', 'META', 'MetadataLookupControl, *useOnlineLookup*'),
        ('UC-5 Update or Remove Media Item', 'CAT', 'CatalogControl, CopyRules, ListControl.removeEverywhere'),
        ('UC-6 Search Catalog', 'CAT', '*search*'),
        ('UC-7 Lend Copy', 'CIRC', 'LendCopyControl, LoanRules, *loanRules*'),
        ('UC-8 Return Copy', 'CIRC', 'ReturnCopyControl, ReservationControl, FineControl'),
        ('UC-9 Assess Fine', 'CIRC', 'FineControl.assessLateFine, replacementFine, FineRules'),
        ('UC-10 Renew Loan', 'CIRC', 'RenewLoanControl, PatronPortalControl.renew'),
        ('UC-11 Reserve Media Item', 'CIRC', 'ReservationControl, ReservationRules, PatronPortalControl.reserve'),
        ('UC-12 Manage Fines', 'CIRC', 'FineControl.recordPayment, waive'),
        ('UC-13 Monitor Inventory', 'REP, NOTIF', '*reports.inventory*, NotificationRules.fellBelowThreshold'),
        ('UC-14 Manage Custom Lists', 'PERS', 'ListControl, *listRules.suggestions*'),
        ('UC-15 Track Progress', 'PERS', 'ProgressControl, ProgressRules, ReadingReminderCheck'),
        ('UC-16 Monitor Loans and Holds', 'NOTIF', 'LoanMonitor, HoldExpiryCheck, NotificationCenter, PushObserver, MailReminderObserver'),
        ('UC-17 View Reports', 'REP', '*reports*'),
        ('UC-18 Configure Library Policy', 'DATA', 'LibraryControl.updatePolicy, PolicyRules'),
        ('UC-19 Back Up, Import and Export Data', 'DATA', 'BackupControl, ExportControl, ImportControl'),
        ('UC-20 View My Account', 'ACC', 'PatronPortalControl, SelfServiceControl'),
        ('UC-21 Register Account', 'ACC', 'RegistrationControl'),
        ('UC-22 Reset Password', 'ACC', 'PasswordResetControl'),
        ('UC-23 Synchronize Library Data', 'SYNC', 'SyncControl, LiveUpdateHub, *SyncEngine*'),
        ('UC-24 Manage Devices', 'ACC, SYNC', 'DeviceControl, *SyncEngine* (signed-out device)'),
    ]
    D.table(['Use case', 'Subsystem', 'Control objects'], [list(r) for r in uc], [5.2, 2.2, 8.6],
            title='Table 6.3 – Use cases to subsystems and control objects', size=8, first_bold=True)

    D.h2('Analysis objects to design classes')
    D.p('Table 6.4 shows how the boundary and control objects of the analysis model (RAD Section 3.4.3) are realised. '
        'The entity objects of the RAD (Figures 3.5 – 3.7 of [3]) keep their names in the domain layer; the design adds '
        'value objects (MediaItemData, CopyData, PatronData, LoanTerms, PatronStanding, OnlineMetadata) and technical '
        'entities (UserSession, AccountToken, CopyEvent, processed commands).')
    D.table(['Analysis object', 'Kind', 'Design class(es)', 'Note'], [
        ['LoginForm', 'boundary', '*LoginPage*; AuthController', ''],
        ['DashboardView', 'boundary', '*DashboardPage, QuickActions*', ''],
        ['CatalogView', 'boundary', '*CatalogPage*', ''],
        ['MediaItemForm', 'boundary', '*MediaItemFormPage, CopyFields, OnlineLookup*', ''],
        ['PatronForm', 'boundary', '*PatronFormPage, PatronPage*', ''],
        ['LendCopyForm / ReturnCopyForm', 'boundary', '*LendDialog / ReturnDialog*', ''],
        ['ReservationForm / FineForm', 'boundary', '*ReserveDialog / FineDialogs*', ''],
        ['InventoryView / ReportView', 'boundary', '*InventoryReport / ReportsPage*', 'inventory is the first report tab'],
        ['CustomListView', 'boundary', '*ListsPage, ListPage, ListDialogs*', ''],
        ['ProgressForm', 'boundary', '*ProgressCard*', ''],
        ['PolicyForm', 'boundary', '*PolicyCard*; LibraryController', ''],
        ['NotificationPanel', 'boundary', '*NotificationBell*; NotificationController', ''],
        ['RegistrationForm / PasswordResetForm', 'boundary', '*RegisterPage / ForgotPasswordPage, ResetPasswordPage*', ''],
        ['ConflictDialog / DeviceListView', 'boundary', '*ConflictDialog / DevicesCard*; DeviceController', ''],
        ['CameraScanner', 'boundary', '*CameraScanner, ScanPage*', ''],
        ['GoogleBooksGateway / OmdbGateway / MailGateway', 'boundary', 'GoogleBooksGateway, OmdbGateway, MailGateway + SmtpMailGateway', 'behind interfaces'],
        ['LoginControl, RegistrationControl, PasswordResetControl, DeviceControl', 'control', 'same names', ''],
        ['CatalogControl, MetadataLookupControl, PatronControl', 'control', 'same names', ''],
        ['LendCopyControl', 'control', 'LendCopyControl, RenewLoanControl', 'renewal split off'],
        ['ReturnCopyControl, ReservationControl, FineControl', 'control', 'same names', ''],
        ['InventoryControl, ReportControl', 'control', '*reports*', 'on the device'],
        ['ListControl, ProgressControl, ImportControl, BackupControl', 'control', 'same names; BackupControl also ExportControl', ''],
        ['PolicyControl', 'control', 'LibraryControl, PolicyRules, *policyRules*', ''],
        ['LoanMonitor', 'control', 'LoanMonitor, HoldExpiryCheck, ReadingReminderCheck, NotificationCenter', 'checks split by subject'],
        ['SuggestionControl', 'control', '*listRules.suggestions*', 'on the device'],
        ['SyncControl', 'control', 'SyncControl, LiveUpdateHub; *SyncEngine*', 'server and device parts'],
        ['– (new)', 'control', 'SelfServiceControl, PatronPortalControl, LibraryClock, DevClockControl', 'patron self-service, time of the library'],
    ], [5.4, 1.8, 5.6, 3.2], title='Table 6.4 – Analysis objects of the RAD to design classes', size=8)

    D.h2('Changes to the RAD found during system design')
    D.p('System design and implementation showed that the RAD (issue 1.1) is incomplete or not consistent in the '
        'points of Table 6.5. The design already contains the solution named in the last column; the RAD should be '
        'corrected accordingly in its next issue.')
    D.table(['No.', 'RAD element', 'Finding and proposed change', 'Solution in the design'], [
        ['1', 'FR-8, use case summary (UC-10, UC-11)', 'FR-8 lets a patron only view their own records, and the use '
         'case summary names only the librarian for UC-10 and UC-11. The actor table and the descriptions of UC-10, '
         'UC-11 and UC-20 let a patron also renew and reserve. Extend FR-8 and the summary.',
         'PatronPortalControl.renew, reserve, cancelReservation (3.5)'],
        ['2', 'FR-8, UC-1', 'The RAD does not say how a patron who was registered by the librarian obtains a password. '
         'Add the invitation by e-mail.', 'SelfServiceControl.invite, accept (3.2 ACC)'],
        ['3', 'NFR-26', 'Personal data must be deletable, but no functional requirement or use case describes it. Add '
         'the erasure of a patron and the deletion of an account.',
         'PatronControl.erasePersonalData, LoginControl.deleteAccount (3.5)'],
        ['4', 'FR-79', 'The list of functions that need a connection is too short. Logging in on a device, backup and '
         'restore, CSV export and import, the device list, the API keys, the notification and self-service settings '
         'and the deletion of the account work directly on the server, and the patron view is online only. Extend the '
         'list.', 'These functions call the REST interface instead of the outbox (Section 4)'],
        ['5', 'Analysis object model (Figure 3.6 of the RAD)', 'Library has no association with User, although every '
         'library belongs to an account. Add “Library has members”, with the role of the user.',
         'Table library_member, CurrentUser.libraryId (3.4, 3.5)'],
        ['6', 'Control objects (RAD 3.4.3)', 'UC-10 Renew Loan has no control object of its own. Add RenewLoanControl.',
         'RenewLoanControl (3.2 CIRC)'],
        ['7', 'Actors and use case model', 'The administrator of the server and the boundary use cases are missing. '
         'Add them to the use case model.', 'Figure 3.18, Table 3.7 (3.7)'],
    ], [1.0, 3.4, 7.4, 4.2], title='Table 6.5 – Proposed changes to the RAD', size=8)
