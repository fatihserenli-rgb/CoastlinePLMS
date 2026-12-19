from figs import *


def V(d, a, b, ta=0.5, tb=0.5, kind='dep', midy=None, **kw):
    """Connect bottom of a to top of b (or top of a to bottom of b when b is above)."""
    A, B = d.boxes[a], d.boxes[b]
    if B.y > A.b:
        p, q = A.pt('s', ta), B.pt('n', tb)
    else:
        p, q = A.pt('n', ta), B.pt('s', tb)
    if abs(p[0] - q[0]) < 1:
        pts = [p, q]
    else:
        my = midy if midy is not None else (p[1] + q[1]) / 2
        pts = [p, (p[0], my), (q[0], my), q]
    d.edge(pts, kind, **kw)


def H(d, a, b, ta=0.5, tb=0.5, kind='dep', midx=None, **kw):
    A, B = d.boxes[a], d.boxes[b]
    if B.x > A.r:
        p, q = A.pt('e', ta), B.pt('w', tb)
    else:
        p, q = A.pt('w', ta), B.pt('e', tb)
    if abs(p[1] - q[1]) < 1:
        pts = [p, q]
    else:
        mx = midx if midx is not None else (p[0] + q[0]) / 2
        pts = [p, (mx, p[1]), (mx, q[1]), q]
    d.edge(pts, kind, **kw)


# =====================================================================================================================
@fig('3.04-accounts')
def accounts():
    d = Diagram(1500, 940)
    d.cls('auth', 20, 20, 330, 'AuthController', stereo='boundary', ops=[
        'register(RegisterRequest)', 'verifyEmail(VerifyRequest)', 'login(LoginRequest)', 'logout()', 'changePassword(…)',
        'forgotPassword(EmailRequest)', 'resetPassword(…)', 'acceptInvitation(…)', 'deleteAccount(password)'])
    d.cls('devc', 370, 20, 230, 'DeviceController', stereo='boundary', ops=['list(): List<DeviceView>', 'signOut(deviceId)'])
    d.cls('ssc', 620, 20, 300, 'SelfServiceController', stereo='boundary', ops=[
        'change(Settings)', 'invite(patronId)', 'removeLogin(patronId)', 'account()  – patron', 'renew(loanId)  – patron',
        'reserve(mediaItemId)  – patron'])
    d.cls('filter', 940, 20, 290, 'SessionAuthenticationFilter', stereo='boundary', ops=['doFilterInternal(request, response, chain)'])
    d.cls('hdr', 1250, 20, 230, 'ClientHeaderFilter', stereo='boundary', ops=['doFilterInternal(…)'])
    d.note(940, 120, 540, ['every request: session cookie → LoginControl.authenticate → CurrentUser with role;',
                           'requests without the X-PLMS-Client header are refused (CSRF protection)'], size=11)
    y = 300
    d.cls('reg', 20, y, 290, 'RegistrationControl', stereo='control', ops=[
        'register(name, email, password, linkBase)', 'resendVerification(email, linkBase)', 'verifyEmail(token, device): LoginResult'])
    d.cls('login', 330, y, 330, 'LoginControl', stereo='control', ops=[
        'login(email, password, device): LoginResult', 'authenticate(token): Optional<CurrentUser>', 'logout(user)',
        'changePassword(user, current, new)', 'deleteAccount(user, password)', 'signedOutRemotely(token): boolean'])
    d.cls('reset', 680, y, 280, 'PasswordResetControl', stereo='control', ops=['requestReset(email, linkBase)', 'resetPassword(token, newPassword)'])
    d.cls('dev', 980, y, 230, 'DeviceControl', stereo='control', ops=['devices(user): List<DeviceView>', 'signOut(user, deviceId)'])
    d.cls('ss', 1230, y, 260, 'SelfServiceControl', stereo='control', ops=[
        'setEnabled(user, on)', 'invite(user, patronId, linkBase)', 'accept(token, password, device)', 'removeLogin(user, patronId)'])
    y = 545
    d.cls('ua', 20, y, 300, 'UserAccount', stereo='entity', attrs=[
        'id: UUID', 'name: String', 'email: String', 'passwordHash: String', 'emailVerifiedAt: Instant [0..1]', 'failedLoginCount: int',
        'loginBlockedUntil: Instant [0..1]'], ops=['register(name, email, hash, now)', 'isLoginBlocked(now): boolean', 'withFailedLogin(now)',
                                                    'withSuccessfulLogin()'])
    d.cls('us', 400, y, 270, 'UserSession', stereo='entity', attrs=[
        'id: UUID', 'libraryId: UUID', 'tokenHash: String', 'deviceName: String', 'platform: String', 'lastSeenAt: Instant',
        'expiresAt: Instant', 'revokedAt: Instant [0..1]', 'role: LIBRARIAN | PATRON', 'patronId: UUID [0..1]'], ops=['isActive(now): boolean'])
    d.cls('tok', 720, y, 250, 'AccountToken', stereo='entity', attrs=[
        'id: UUID', 'purpose: TokenPurpose', 'tokenHash: String', 'expiresAt: Instant', 'usedAt: Instant [0..1]'],
          ops=['issue(userId, purpose, hash, now)', 'checkUsable(now)', 'markUsed(now)'])
    d.cls('tp', 720, 800, 250, 'TokenPurpose', stereo='enumeration', attrs=['VERIFY_EMAIL  (24 hours)', 'RESET_PASSWORD  (30 minutes)', 'INVITE  (7 days)'], compact=True)
    d.cls('sec', 1000, y, 210, 'SecretTokens', stereo='infrastructure', ops=['newToken(): String', 'hash(token): String'])
    d.cls('cu', 1000, 690, 210, 'CurrentUser', attrs=['userId, libraryId, sessionId', 'name, email, deviceName', 'role, patronId'], ops=['isPatron(): boolean'])
    d.cls('mails', 1240, 545, 250, 'AccountMails', stereo='control', ops=['sendVerification(user, link, token)', 'sendPasswordReset(…)', 'sendInvitation(…)'])
    d.cls('mg', 1240, 700, 250, 'MailGateway', stereo='interface', ops=['send(MailMessage)'])
    d.simple('smtp', 1240, 810, 250, 'SmtpMailGateway', stereo='infrastructure', h=48)
    B = d.boxes
    V(d, 'auth', 'reg', 0.2, 0.5, midy=270); V(d, 'auth', 'login', 0.5, 0.3, midy=270); V(d, 'auth', 'reset', 0.85, 0.3, midy=280)
    V(d, 'devc', 'dev', 0.5, 0.3, midy=260); V(d, 'ssc', 'ss', 0.6, 0.4, midy=250)
    d.edge([B['filter'].pt('s', 0.2), (B['filter'].pt('s', 0.2)[0], 230), (600, 230), (600, B['login'].y)], 'dep', label='authenticate(token)', lpos=(760, 225))
    # entities
    d.edge([B['ua'].pt('e', 0.25), B['us'].pt('w', 0.25)], 'assoc', m1='1', m2='0..*', m2pos=(382, 622))
    d.label(360, 642, 'signed in on', size=12)
    d.edge([B['ua'].pt('s', 0.85), (275, 860), (690, 860), (690, B['tok'].pt('w', 0.4)[1]), B['tok'].pt('w', 0.4)], 'assoc', label='', m1='1', m2='0..*')
    d.label(480, 855, 'confirms / resets / invites', size=12)
    d.edge([B['tok'].pt('s', 0.5), B['tp'].pt('n', 0.5)], 'nav')
    V(d, 'login', 'ua', 0.15, 0.7, midy=505); V(d, 'login', 'us', 0.6, 0.4, midy=520)
    V(d, 'reg', 'ua', 0.2, 0.2, midy=505)
    V(d, 'reset', 'tok', 0.5, 0.5, midy=505)
    V(d, 'login', 'sec', 0.95, 0.3, midy=490)
    V(d, 'ss', 'mails', 0.5, 0.5)
    V(d, 'mails', 'mg', 0.5, 0.5)
    V(d, 'smtp', 'mg', 0.5, 0.5, kind='real')
    d.note(1240, 880, 250, ['also used by RegistrationControl', 'and PasswordResetControl'], size=10.5, h=40)
    return d


# =====================================================================================================================
@fig('3.05-catalog')
def catalog():
    d = Diagram(1500, 1010)
    d.cls('ch', 20, 20, 250, 'CommandHandler', stereo='interface', ops=['type(): String', 'handle(ctx, payload)'])
    d.cls('cc', 20, 165, 250, 'CatalogCommands', stereo='configuration', ops=['AddMediaItem, UpdateMediaItem,', 'RemoveMediaItem, AddCopy,', 'UpdateCopy, RemoveCopy,',
                                                      'MarkCopyLost, MarkCopyFound'], compact=True, ops_only=True)
    d.cls('ctl', 330, 20, 420, 'CatalogControl', stereo='control', ops=[
        'addMediaItem(ctx, id, data, firstCopyId, firstCopy)', 'updateMediaItem(ctx, id, changes, before)', 'removeMediaItem(ctx, id)',
        'addCopy(ctx, copyId, mediaItemId, data)', 'updateCopy(ctx, copyId, changes, before)', 'removeCopy(ctx, copyId)',
        'markCopyLost(ctx, copyId)', 'markCopyFound(ctx, copyId, holds)', 'changeStatus(ctx, copy, status, kind, text)'])
    d.cls('rules', 330, 300, 420, 'CatalogRules / CopyRules / Isbn', stereo='rules', ops=[
        'clean(MediaItemData): MediaItemData', 'checkRemovable(item, copies, openReservations)', 'checkCanMarkLost(copy)',
        'checkCanMarkFound(copy)', 'Isbn.normalize(raw): Optional<String>'])
    d.cls('mc', 800, 20, 300, 'MetadataController', stereo='boundary', ops=['book(isbn, title, author)', 'dvd(title, year)', 'keys()',
                                                                             'saveKey(service, key)'])
    d.cls('ml', 800, 200, 330, 'MetadataLookupControl', stereo='control', ops=[
        'lookupBook(libraryId, isbn, title, author)', 'lookupDvd(libraryId, title, year)', 'keys(libraryId): KeysOverview',
        'saveKey(libraryId, source, key)'])
    d.cls('bg', 1170, 20, 310, 'BookMetadataGateway', stereo='interface', ops=['byIsbn(isbn, key, deadline)', 'byTitleOrAuthor(…, deadline)',
                                                                                 'checkKey(key, deadline)'])
    d.cls('fg', 1170, 175, 310, 'FilmMetadataGateway', stereo='interface', ops=['byTitle(title, year, key, deadline)', 'checkKey(key, deadline)'])
    d.simple('gb', 1170, 330, 157, 'GoogleBooksGateway', stereo='infrastructure', size=12)
    d.simple('om', 1340, 330, 140, 'OmdbGateway', stereo='infrastructure')
    d.cls('mr', 800, 420, 330, 'MetadataResult', attrs=['source: MetadataSource', 'title, authors, publisher, pageCount, isbn',
                                                         'director, studio, runtimeMinutes, year', 'synopsis, coverImage, rating, sourceLink'], compact=True)
    # entities
    y = 560
    d.cls('mi', 20, y, 260, 'MediaItem', stereo='entity', attrs=['id: UUID', 'libraryId: UUID', 'data: MediaItemData', 'createdAt, updatedAt: Instant',
                                                                   'deletedAt: Instant [0..1]', 'version: long'], ops=['isDeleted(): boolean'])
    d.cls('mid', 330, y, 330, 'MediaItemData', stereo='value', attrs=[
        'kind: MediaKind', 'title: String', 'genre, language: String', 'year: Integer', 'tags: List<String>', 'notes: String',
        'lowStockThreshold: Integer', 'personalRating: Integer [0..1]', 'isbn, authors, publisher, pageCount', 'director, studio, runtimeMinutes,',
        '   discFormat'], compact=True)
    d.cls('om2', 330, 860, 330, 'OnlineMetadata', stereo='value', attrs=['source: MetadataSource', 'synopsis, coverImage: String',
                                                                          'averageRating, ratingScale, ratingCount', 'sourceLink: String, retrievedOn: Date'], compact=True)
    d.cls('copy', 720, y, 270, 'Copy', stereo='entity', attrs=['id: UUID', 'mediaItemId: UUID', 'data: CopyData', 'status: CopyStatus',
                                                              'deletedAt: Instant [0..1]', 'version: long'], ops=['isDeleted(): boolean'])
    d.cls('cd', 720, 820, 270, 'CopyData', stereo='value', attrs=['shelfLocation: String', 'condition: Condition', 'acquisitionDate: Date [0..1]'], compact=True)
    d.cls('ev', 1040, 560, 260, 'CopyEvent', stereo='entity', attrs=['kind: CopyEvent.Kind', 'description: String', 'occurredAt: Instant'], compact=True)
    d.cls('mk', 20, 860, 130, 'MediaKind', stereo='enumeration', attrs=['BOOK', 'DVD'], compact=True)
    d.cls('cs', 1040, 720, 160, 'CopyStatus', stereo='enumeration', attrs=['AVAILABLE', 'ON_LOAN', 'HELD', 'LOST'], compact=True)
    d.cls('cn', 1230, 720, 140, 'Condition', stereo='enumeration', attrs=['NEW', 'GOOD', 'WORN', 'DAMAGED'], compact=True)
    d.cls('src', 1290, 880, 190, 'MetadataSource', stereo='enumeration', attrs=['GOOGLE_BOOKS', 'OMDB'], compact=True)
    d.cls('chs', 1330, 560, 150, 'ChangeSource', stereo='interface', ops=['changesSince(…)'])
    d.simple('ccs', 1330, 660, 150, 'CatalogChangeSource', size=12)
    B = d.boxes
    V(d, 'cc', 'ch', kind='dep', label='«create» 8 handlers', lpos=(190, 150))
    H(d, 'cc', 'ctl', 0.3, 0.6, label='calls', lpos=(300, 175))
    V(d, 'ctl', 'rules')
    V(d, 'mc', 'ml', 0.4, 0.4)
    H(d, 'ml', 'bg', 0.15, 0.85, midx=1150)
    H(d, 'ml', 'fg', 0.5, 0.6, midx=1150)
    d.edge([B['gb'].pt('n', 0.5), (B['gb'].cx, 305), (1160, 305), (1160, B['bg'].pt('w', 0.8)[1]), B['bg'].pt('w', 0.8)], 'real')
    V(d, 'om', 'fg', kind='real')
    V(d, 'ml', 'mr', 0.5, 0.5, label='returns', lpos=(1000, 400))
    # entity relations
    d.edge([B['mi'].pt('e', 0.35), B['mid'].pt('w', 0.07)], 'compnav', m2='1')
    d.edge([(330, 790), (85, 790), (85, B['mk'].y)], 'nav')
    d.edge([B['mid'].pt('s', 0.5), B['om2'].pt('n', 0.5)], 'compnav', m2='0..1')
    d.edge([B['copy'].pt('w', 0.5), (700, B['copy'].pt('w', 0.5)[1]), (700, 540), (270, 540), (270, y)], 'assoc', label='', m2=None)
    d.label(690, 534, 'copies', size=12)
    d.label(282, 552, '1', italic=False, color=TXT); d.label(712, 640, '1..*', italic=False, color=TXT)
    d.edge([B['copy'].pt('s', 0.5), B['cd'].pt('n', 0.5)], 'compnav', m2='1')
    d.edge([B['copy'].pt('e', 0.3), B['ev'].pt('w', 0.3)], 'comp', m2='0..*')
    d.label(1015, 642, 'history', size=12)
    d.edge([B['copy'].pt('e', 0.8), (1020, B['copy'].pt('e', 0.8)[1]), (1020, B['cs'].pt('w', 0.4)[1]), B['cs'].pt('w', 0.4)], 'nav')
    d.edge([(990, 862), (1300, 862), (1300, B['cn'].b)], 'nav')
    d.edge([(660, 950), (1290, 950)], 'nav')
    V(d, 'ccs', 'chs', kind='real')
    return d


EXT = '#f1f1f1'


# =====================================================================================================================
@fig('3.06-lending')
def lending():
    d = Diagram(1500, 1010)
    d.cls('cmd', 20, 20, 270, 'LoanCommands, PatronCommands', stereo='configuration – CommandHandlers', ops=[
        'LendCopy, ReturnCopy, RenewLoan', 'AddPatron, UpdatePatron,', 'DeactivatePatron, ReactivatePatron,', 'ErasePatron'], ops_only=True)
    d.cls('lend', 330, 20, 420, 'LendCopyControl', stereo='control', ops=['lend(ctx, loanId, copyId, patronId, copyVersion, replaceLoanId)'])
    d.cls('ret', 330, 125, 420, 'ReturnCopyControl', stereo='control', ops=['returnCopy(ctx, loanId, lost, condition, fineId, replacement)'])
    d.cls('ren', 330, 230, 420, 'RenewLoanControl', stereo='control', ops=['renew(ctx, loanId)'])
    d.cls('pc', 800, 20, 330, 'PatronControl', stereo='control', ops=['addPatron(ctx, id, data)', 'updatePatron(ctx, id, changes, before)',
                                                                     'deactivatePatron(ctx, id)', 'reactivatePatron(ctx, id)', 'erasePersonalData(ctx, id)',
                                                                     'obligationsOf(libraryId, patronId)'])
    d.cls('os', 1180, 20, 300, 'ObligationSource', stereo='interface', ops=['obligationsOf(libraryId, patronId)'])
    d.simple('lo', 1180, 140, 140, 'LoanObligations')
    d.simple('fo', 1340, 140, 140, 'FineObligations')
    # collaborators from other figures
    for k, n, x in [('xcat', 'CatalogControl', 330), ('xres', 'ReservationControl', 510), ('xfine', 'FineControl', 690),
                    ('xnot', 'NotificationCenter', 870)]:
        d.simple(k, x, 345, 160 if k != 'xnot' else 175, n, fill=EXT, sub='(Figure ' + {'xcat': '3.5', 'xres': '3.7', 'xfine': '3.7', 'xnot': '3.8'}[k] + ')')
    d.cls('lr', 20, 450, 420, 'LoanRules', stereo='rules', ops=['dueDate(loanDate, loanPeriodDays): Date',
                                                              'checkCanLend(standing, borrowingLimit, copyStatus, heldForPatron)',
                                                              'renew(loan, standing, reservationWaiting): Date'])
    d.cls('pr', 1060, 300, 420, 'PatronRules', stereo='rules', ops=['clean(PatronData): PatronData', 'checkCanDeactivate(patron, openObligations)',
                                                                 'checkCanErase(patron, openObligations)', 'isErased(patron): boolean'])
    d.cls('ps', 500, 450, 330, 'PatronStanding', stereo='value', attrs=['status: PatronStatus', 'activeLoans, overdueLoans: int',
                                                                         'unpaidFines, blockingThreshold: Money'],
          ops=['of(patron, activeLoans, fines, today, threshold)', 'blocked(): boolean', 'blockedBecause(): String'])
    d.cls('ob', 1060, 470, 260, 'OpenObligations', stereo='value', attrs=['loans: List<String>', 'fines: List<String>'], ops=['isEmpty(): boolean'])
    y = 680
    d.cls('loan', 20, y, 300, 'Loan', stereo='entity', attrs=['id, copyId, mediaItemId, patronId: UUID', 'loanDate, dueDate: Date',
                                                             'returnDate: Date [0..1]', 'renewalCount: int', 'lost: boolean', 'terms: LoanTerms',
                                                             'version: long'],
          ops=['isActive(): boolean', 'isOverdue(today): boolean', 'daysLate(today): long', 'renewed(newDueDate, now, v): Loan',
               'closed(on, wasLost, now, v): Loan'])
    d.cls('lt', 380, y, 280, 'LoanTerms', stereo='value', attrs=['loanPeriodDays, maxRenewals: int', 'dailyFineRate: Money', 'gracePeriodDays: int',
                                                                'maxFinePerLoan: Money'], ops=['of(LibraryPolicy): LoanTerms'])
    d.cls('pol', 380, 870, 280, 'LibraryPolicy', stereo='entity', attrs=['loanPeriodDays, maxRenewals, …', '(ten policy values, FR-65)'], compact=True)
    d.cls('pat', 720, y, 280, 'Patron', stereo='entity', attrs=['id: UUID', 'data: PatronData', 'status: PatronStatus', 'registrationDate: Date',
                                                              'version: long'])
    d.cls('pd', 720, 880, 280, 'PatronData', stereo='value', attrs=['name: String', 'email, phone: String [0..1]'], compact=True)
    d.cls('pst', 1060, 680, 170, 'PatronStatus', stereo='enumeration', attrs=['ACTIVE', 'DEACTIVATED'], compact=True)
    d.note(1060, 790, 300, ['Blocked is derived, not stored (FR-44):', 'PatronStanding.blocked() is true while the', 'patron has an overdue loan or unpaid fines',
                             'above the blocking threshold'], size=11)
    d.simple('copy', 1290, 680, 190, 'Copy', stereo='entity', fill=EXT, sub='(Figure 3.5)')
    B = d.boxes
    H(d, 'cmd', 'lend', 0.3, 0.5); H(d, 'cmd', 'ret', 0.55, 0.5); H(d, 'cmd', 'ren', 0.8, 0.5)
    d.edge([B['cmd'].pt('n', 0.85), (B['cmd'].pt('n', 0.85)[0], 8), (965, 8), (965, 20)], 'dep')
    H(d, 'pc', 'os', 0.2, 0.5)
    V(d, 'lo', 'os', kind='real'); V(d, 'fo', 'os', kind='real')
    V(d, 'pc', 'pr', 0.8, 0.2, midy=280)
    d.edge([(540, 320), (250, 320), (250, 450)], 'dep')
    d.edge([(540, 290), (540, 320), (410, 320), (410, 345)], 'dep')
    d.edge([(540, 320), (590, 320), (590, 345)], 'dep')
    d.edge([(590, 320), (770, 320), (770, 345)], 'dep')
    d.edge([(770, 320), (957, 320), (957, 345)], 'dep')
    d.label(660, 314, 'use', size=11)
    V(d, 'lr', 'loan', 0.3, 0.5, kind='dep')
    d.edge([B['lr'].pt('e', 0.5), B['ps'].pt('w', 0.3)], 'dep')
    d.edge([B['loan'].pt('e', 0.35), B['lt'].pt('w', 0.35)], 'compnav', m2='1')
    d.edge([B['lt'].pt('s', 0.5), B['pol'].pt('n', 0.5)], 'dep', label='copied when the loan is made', lpos=(640, 855))
    d.edge([B['pat'].pt('s', 0.5), B['pd'].pt('n', 0.5)], 'compnav', m2='1')
    d.edge([B['pat'].pt('e', 0.3), B['pst'].pt('w', 0.3)], 'nav')
    d.edge([B['loan'].pt('s', 0.5), (170, 990), (1385, 990), (1385, B['copy'].b)], 'assoc', m1='0..*', m2='1')
    d.label(800, 985, 'of', size=12)
    d.edge([B['loan'].pt('n', 0.85), (275, 660), (860, 660), (860, y)], 'assoc', m1='0..*', m2='1', m1pos=(298, 676), m2pos=(875, 676))
    d.label(600, 655, 'borrows', size=12)
    d.edge([B['pr'].pt('s', 0.2), B['ob'].pt('n', 0.2)], 'dep')
    V(d, 'ps', 'pat', 0.75, 0.1)
    return d


# =====================================================================================================================
@fig('3.07-reservations-fines')
def reservations():
    d = Diagram(1500, 960)
    d.cls('cmd', 20, 20, 300, 'ReservationCommands, FineCommands', stereo='configuration – CommandHandlers', ops=['ReserveMediaItem, CancelReservation,',
                                                                                              'RecordPayment, WaiveFine'], ops_only=True)
    d.cls('rc', 380, 20, 420, 'ReservationControl', stereo='control', ops=[
        'reserve(ctx, id, mediaItemId, patronId)', 'cancel(ctx, id)', 'cancelAllOf(ctx, patronId)', 'holdForNext(ctx, copy): Optional<String>',
        'isHeldFor(ctx, copyId, patronId): boolean', 'fulfil(ctx, patronId, mediaItemId, lentCopyId)', 'expireHolds(ctx): int',
        'positionOf(ctx, reservation): int'])
    d.cls('fc', 860, 20, 400, 'FineControl', stereo='control', ops=[
        'assessLateFine(ctx, closedLoan, fineId): Optional<Fine>', 'replacementFine(ctx, closedLoan, fineId, amount)',
        'recordPayment(ctx, fineId, paymentId, amount)', 'waive(ctx, fineId, reason)'])
    d.simple('xret', 20, 120, 300, 'ReturnCopyControl', fill=EXT, sub='(Figure 3.6)')
    d.simple('xlend', 20, 185, 300, 'LendCopyControl', fill=EXT, sub='(Figure 3.6)')
    d.cls('hec', 20, 330, 300, 'HoldExpiryCheck', stereo='control, LibraryCheck', ops=['due(libraryId, today): boolean', 'run(ctx)'])
    d.simple('xnot', 1300, 20, 180, 'NotificationCenter', fill=EXT, sub='(Figure 3.8)')
    d.cls('rr', 380, 330, 420, 'ReservationRules', stereo='rules', ops=['checkCanReserve(Request)', 'holdExpiry(today, holdPeriodDays): Date',
                                                                      'checkCanCancel(reservation): boolean'])
    d.cls('fr', 860, 230, 400, 'FineRules', stereo='rules', ops=['daysCharged(terms, dueDate, returnDate): long',
                                                               'lateFine(terms, dueDate, returnDate): Money', 'checkPayment(fine, amount)',
                                                               'checkWaiver(fine, reason): String', 'checkReplacementAmount(amount)'])
    d.cls('money', 1300, 230, 180, 'Money', stereo='utility', ops=['of(amount): BigDecimal', 'format(amount): String'])
    y = 520
    d.cls('res', 380, y, 330, 'Reservation', stereo='entity', attrs=['id, mediaItemId, patronId: UUID', 'requestDate: Date', 'requestedAt: Instant',
                                                                   'status: ReservationStatus', 'copyId: UUID [0..1]', 'holdExpiryDate: Date [0..1]',
                                                                   'closedDate: Date [0..1]'],
          ops=['ready(heldCopy, holdExpiry, now, v)', 'closed(status, on, now, v)', 'holdExpired(today): boolean'])
    d.cls('rs', 380, 840, 200, 'ReservationStatus', stereo='enumeration', attrs=['WAITING, READY,', 'FULFILLED, CANCELLED,', 'EXPIRED'], compact=True)
    d.cls('fine', 860, y, 330, 'Fine', stereo='entity', attrs=['id, patronId: UUID', 'loanId: UUID [0..1]', 'kind: FineKind', 'amount: Money',
                                                             'outstandingAmount: Money', 'issueDate: Date', 'status: FineStatus',
                                                             'waiverReason: String [0..1]', 'closedDate: Date [0..1]'],
          ops=['issue(…): Fine', 'paid(payment, now, v): Fine', 'waived(reason, on, now, v): Fine', 'owed(): Money'])
    d.cls('pay', 1250, y, 230, 'Payment', stereo='entity', attrs=['id: UUID', 'date: Date', 'amount: Money'], compact=True)
    d.cls('fk', 1250, 680, 230, 'FineKind', stereo='enumeration', attrs=['LATE_RETURN, REPLACEMENT'], compact=True)
    d.cls('fs', 1250, 780, 230, 'FineStatus', stereo='enumeration', attrs=['UNPAID, PARTIALLY_PAID,', 'PAID, WAIVED'], compact=True)
    d.simple('xpat', 20, 640, 200, 'Patron', stereo='entity', fill=EXT, sub='(Figure 3.6)')
    d.simple('xmi', 20, 740, 200, 'MediaItem', stereo='entity', fill=EXT, sub='(Figure 3.5)')
    d.simple('xcopy', 20, 840, 200, 'Copy', stereo='entity', fill=EXT, sub='(Figure 3.5)')
    d.simple('xloan', 860, 890, 200, 'Loan', stereo='entity', fill=EXT, sub='(Figure 3.6)')
    B = d.boxes
    d.edge([B['cmd'].pt('e', 0.4), B['rc'].pt('w', 0.12)], 'dep')
    d.edge([B['xret'].pt('e', 0.5), B['rc'].pt('w', 0.4) if False else (380, B['xret'].cy)], 'dep', label='holdForNext', lpos=(350, 139))
    d.edge([B['xlend'].pt('e', 0.5), (380, B['xlend'].cy)], 'dep', label='fulfil', lpos=(350, 204))
    d.edge([B['hec'].pt('e', 0.4), (355, B['hec'].pt('e', 0.4)[1]), (355, 215), (380, 215)], 'dep')
    d.label(350, 300, 'expireHolds', size=11, anchor='end')
    V(d, 'rc', 'rr', 0.5, 0.5)
    V(d, 'fc', 'fr', 0.5, 0.5)
    H(d, 'fr', 'money', 0.2, 0.5)
    H(d, 'rc', 'xnot', 0.04, 0.3, midx=830) if False else None
    d.edge([B['fc'].pt('e', 0.3), (1300, B['fc'].pt('e', 0.3)[1])], 'dep')
    d.edge([B['rc'].pt('n', 0.9), (B['rc'].pt('n', 0.9)[0], 8), (1390, 8), (1390, 20)], 'dep')
    d.edge([B['rr'].pt('s', 0.5), B['res'].pt('n', 0.5)], 'dep') if False else None
    d.edge([B['res'].pt('s', 0.3), B['rs'].pt('n', 0.5)], 'nav')
    d.edge([B['fine'].pt('e', 0.15), B['pay'].pt('w', 0.25)], 'comp', m2='0..*')
    d.edge([B['fine'].pt('e', 0.55), (1225, B['fine'].pt('e', 0.55)[1]), (1225, B['fk'].pt('w', 0.6)[1]), B['fk'].pt('w', 0.6)], 'nav')
    d.edge([B['fine'].pt('e', 0.85), (1225, B['fine'].pt('e', 0.85)[1]), (1225, B['fs'].pt('w', 0.6)[1]), B['fs'].pt('w', 0.6)], 'nav')
    d.edge([B['res'].pt('w', 0.25), (300, B['res'].pt('w', 0.25)[1]), (300, B['xpat'].cy), B['xpat'].pt('e', 0.5)], 'assoc', m1='0..*', m2='1')
    d.label(345, 590, 'places', size=12)
    d.edge([B['res'].pt('w', 0.55), (320, B['res'].pt('w', 0.55)[1]), (320, B['xmi'].cy), B['xmi'].pt('e', 0.5)], 'assoc', m1='0..*', m2='1')
    d.label(345, 690, 'for', size=12)
    d.edge([B['res'].pt('w', 0.85), (340, B['res'].pt('w', 0.85)[1]), (340, B['xcopy'].cy), B['xcopy'].pt('e', 0.5)], 'assoc', m1='0..1', m2='0..1')
    d.label(300, 872, 'holds', size=12)
    d.edge([B['fine'].pt('s', 0.3), (959, B['xloan'].y)], 'assoc', m1='0..*', m2='0..1')
    d.label(990, 875, 'results from', size=12, anchor='start')
    d.edge([B['fine'].pt('w', 0.9), (820, B['fine'].pt('w', 0.9)[1]), (820, 945), (120, 945), (120, B['xcopy'].b)], 'assoc') if False else None
    d.edge([B['fine'].pt('w', 0.15), (830, B['fine'].pt('w', 0.15)[1]), (830, 500), (200, 500), (200, 640)], 'assoc', m1='0..*', m2='1', m2pos=(212, 630))
    d.label(500, 495, 'owes', size=12)
    return d


# =====================================================================================================================
@fig('3.08-notifications')
def notifications():
    d = Diagram(1500, 960)
    d.h = 1010
    d.cls('hc', 20, 20, 300, 'HourlyChecks', stereo='scheduled task', ops=['run()  – every hour, all libraries (FR-49)'])
    d.cls('sc', 380, 20, 330, 'SyncControl', stereo='control', fill=EXT, ops=['runChecks(libraryId)', 'push(user, commands)', 'pull(user, since, limit)'])
    d.cls('lc', 380, 200, 330, 'LibraryCheck', stereo='interface', ops=['due(libraryId, today): boolean', 'run(ctx)'])
    d.cls('lm', 20, 360, 250, 'LoanMonitor', stereo='control', ops=['due(…)', 'run(ctx)  – due soon, overdue'])
    d.cls('rrc', 290, 360, 250, 'ReadingReminderCheck', stereo='control', ops=['due(…)', 'run(ctx)  – reading reminders'])
    d.cls('hec', 560, 360, 250, 'HoldExpiryCheck', stereo='control', ops=['due(…)', 'run(ctx)  – expired holds'])
    d.cls('nc', 880, 200, 420, 'NotificationCenter', stereo='control – subject', ops=[
        'issue(ctx, type, dedupKey, message, about): Optional<Notification>', 'issue(ctx, due, about): Optional<Notification>',
        'markRead(ctx, ids)', 'recordEmail(notification, status, to, error)', 'afterCommit()  – informs the observers'])
    d.cls('obs', 930, 470, 320, 'NotificationObserver', stereo='interface', ops=['notificationIssued(notification)'])
    d.cls('push', 760, 640, 300, 'PushObserver', stereo='control – observer', ops=['notificationIssued(n)', 'deliver(subscription, message): Outcome'])
    d.cls('mail', 1120, 640, 340, 'MailReminderObserver', stereo='control – observer', ops=['notificationIssued(n)  – due soon, overdue and', '   reservation ready to the patron (FR-54)'])
    d.cls('pg', 760, 820, 300, 'PushGateway', stereo='interface', ops=['send(subscription, message): Outcome', 'publicKey(): String'])
    d.cls('mg', 1120, 820, 340, 'MailGateway', stereo='interface', ops=['send(MailMessage)'])
    d.simple('wpg', 400, 840, 300, 'WebPushGateway', stereo='infrastructure', sub='RFC 8291 encryption, RFC 8292 VAPID', h=62)
    d.simple('smtp', 1120, 920, 340, 'SmtpMailGateway', stereo='infrastructure', h=44) if False else None
    d.cls('nr', 20, 540, 380, 'NotificationRules', stereo='rules', ops=['forLoan(loan, label, patron, today, reminderDays): Optional<Due>',
                                                                     'ready(reservationId, label, patron, holdExpiry): Due',
                                                                     'holdExpired(…): Due', 'fellBelowThreshold(before, after, threshold)',
                                                                     'milestone(…): Due', 'readingReminder(…): Due'])
    d.cls('n', 440, 540, 280, 'Notification', stereo='entity', attrs=['id: UUID', 'type: NotificationType', 'message: String', 'createdOn: Instant',
                                                                     'read: boolean', 'dedupKey: String', 'loanId, reservationId,', '  mediaItemId, patronId [0..1]',
                                                                     'emailStatus, emailTo [0..1]', 'version: long'], ops=['link(): String'])
    d.cls('nt', 20, 760, 250, 'NotificationType', stereo='enumeration', attrs=['DUE_SOON, OVERDUE,', 'RESERVATION_READY,', 'HOLD_EXPIRED, LOW_STOCK,',
                                                                              'READING_REMINDER, MILESTONE'], compact=True)
    d.cls('nctl', 1340, 20, 140, 'Notification-', stereo='boundary', ops=[], compact=True) if False else None
    d.simple('nctl', 1318, 20, 164, 'NotificationController', stereo='boundary', size=12.5)
    d.cls('nset', 880, 20, 400, 'NotificationControl', stereo='control', ops=['settings(user) / setEmailReminders(user, on)', 'subscribe(user, subscription)',
                                                                            'sendTest(user)', 'runChecksNow(user): long'])
    B = d.boxes
    H(d, 'hc', 'sc', 0.6, 0.35, label='runChecks', lpos=(350, 48))
    V(d, 'sc', 'lc', 0.5, 0.5, label='runs every due check', lpos=(625, 182))
    for k in ['lm', 'rrc', 'hec']:
        V(d, k, 'lc', 0.5, 0.5 if k == 'rrc' else (0.15 if k == 'lm' else 0.85), kind='real', midy=330)
    d.edge([B['lc'].pt('e', 0.5), B['nc'].pt('w', 0.4)], 'dep', label='issue', lpos=(795, 255)) if False else None
    d.edge([B['hec'].pt('e', 0.5), (850, B['hec'].pt('e', 0.5)[1]), (850, B['nc'].pt('w', 0.6)[1]), B['nc'].pt('w', 0.6)], 'dep', label='issue', lpos=(830, 300))
    d.edge([B['nc'].pt('s', 0.5), B['obs'].pt('n', 0.5)], 'assoc', label='observers', lpos=(1150, 450), m2='0..*', m2pos=(1105, 465))
    V(d, 'push', 'obs', 0.5, 0.3, kind='real', midy=615); V(d, 'mail', 'obs', 0.5, 0.7, kind='real', midy=615)
    V(d, 'push', 'pg', 0.5, 0.5); V(d, 'mail', 'mg', 0.5, 0.5)
    d.edge([B['wpg'].pt('e', 0.5), (760, B['wpg'].cy)], 'real')
    d.edge([B['nc'].pt('s', 0.05), (B['nc'].pt('s', 0.05)[0], 600), (720, 600)], 'dep', label='creates', lpos=(810, 592))
    d.edge([B['lm'].pt('s', 0.5), (145, 540)], 'dep', label='asks', lpos=(170, 525))
    d.edge([B['n'].pt('w', 0.12), B['nr'].pt('e', 0.12)], 'assoc') if False else None
    d.edge([B['nt'].pt('n', 0.5), (145, B['nr'].b)], 'assoc') if False else None
    d.edge([B['n'].pt('w', 0.9), (300, B['n'].pt('w', 0.9)[1]), (300, 800), (270, 800)], 'nav')
    d.edge([B['nctl'].pt('w', 0.5), (1280, B['nctl'].cy)], 'dep')
    d.edge([B['nset'].pt('w', 0.8), (760, B['nset'].pt('w', 0.8)[1]), (760, 60), (710, 60)], 'dep', label='runChecks', lpos=(795, 98)) if False else None
    d.note(20, 945, 1100, ['Observer pattern (NFR-16): NotificationCenter stores each notification once (dedupKey) and, after the transaction commits,',
                           'passes it to every NotificationObserver. LoanMonitor and ReadingReminderCheck issue their notifications in the same way;',
                           'the devices receive every notification as a synchronised row.'], size=11, h=58)
    return d



# =====================================================================================================================
@fig('3.09-lists-progress')
def lists_progress():
    d = Diagram(1500, 925)
    d.cls('lcmd', 20, 20, 300, 'ListSync', stereo='configuration – CommandHandlers', ops=['CreateList, UpdateList, DeleteList,', 'AddToList, RemoveFromList, ReorderList'], ops_only=True)
    d.cls('lc', 380, 20, 360, 'ListControl', stereo='control', ops=['create(ctx, id, name, description)', 'update(ctx, id, name, description, sort)',
                                                                  'delete(ctx, id)', 'add(ctx, id, mediaItemIds)', 'remove(ctx, id, mediaItemId)',
                                                                  'reorder(ctx, id, order)', 'removeEverywhere(ctx, mediaItemId)'])
    d.cls('lr', 380, 245, 360, 'ListRules', stereo='rules', ops=['cleanName(name): String', 'nameKey(name): String', 'checkNameFree(name, otherKeys)',
                                                               'reorder(current, wanted): List<UUID>'])
    d.cls('cl', 20, 450, 330, 'CustomList', stereo='entity', attrs=['id: UUID', 'name: String', 'description: String [0..1]', 'sortOrder: ListSort',
                                                                  'createdOn: Date', 'deletedAt: Instant [0..1]', 'version: long'],
          ops=['contains(mediaItemId): boolean'])
    d.cls('en', 20, 720, 230, 'Entry', stereo='value', attrs=['mediaItemId: UUID', 'addedAt: Instant'], compact=True)
    d.cls('ls', 280, 720, 200, 'ListSort', stereo='enumeration', attrs=['MANUAL, TITLE, CREATOR,', 'DATE_ADDED, RATING'], compact=True)
    d.simple('mi', 20, 840, 230, 'MediaItem', stereo='entity', fill=EXT, sub='(Figure 3.5)')
    # progress
    d.cls('pcmd', 800, 20, 300, 'ProgressSync', stereo='configuration – CommandHandlers', ops=['LogSession, DeleteSession,', 'RestartProgress, ReviewItem'], ops_only=True)
    d.cls('pc', 1140, 20, 340, 'ProgressControl', stereo='control', ops=['logSession(ctx, mediaItemId, SessionInput)', 'deleteSession(ctx, mediaItemId, sessionId)',
                                                                       'restart(ctx, mediaItemId)', 'review(ctx, mediaItemId, review)'])
    d.cls('pr', 1060, 210, 420, 'ProgressRules', stereo='rules', ops=['totalOf(kind, pageCount, runtimeMinutes): Integer',
                                                                    'log(kind, total, position, status, amount, …): Logged', 'milestone(before, after, total): Integer',
                                                                    'percent(position, total): int', 'unit(kind): String'])
    d.cls('rrc', 800, 160, 220, 'ReadingReminderCheck', stereo='control, LibraryCheck', ops=['due(…)', 'run(ctx)'])
    d.cls('p', 800, 450, 330, 'Progress', stereo='entity', attrs=['mediaItemId: UUID', 'status: ProgressStatus', 'currentPosition: int', 'round: int',
                                                                'review: String [0..1]', 'startedOn, completedOn: Date [0..1]', 'lastSessionOn: Date [0..1]',
                                                                'version: long'], ops=['notStarted(mediaItemId, libraryId, now)', 'sessionsOfRound(): List<Session>'])
    d.cls('se', 1180, 450, 300, 'Session', stereo='value', attrs=['id: UUID', 'round: int', 'date: Date', 'amount: int  (pages / minutes)',
                                                                'positionAfter: int', 'sections: String [0..1]', 'durationMinutes: Integer [0..1]'], compact=True)
    d.cls('pst', 1180, 680, 220, 'ProgressStatus', stereo='enumeration', attrs=['NOT_STARTED,', 'IN_PROGRESS, COMPLETED'], compact=True)
    d.cls('lg', 1060, 400, 0, '', compact=True) if False else None
    d.simple('nc', 800, 360, 220, 'NotificationCenter', fill=EXT, sub='(Figure 3.8)')
    d.note(420, 520, 330, ['Suggestions (FR-73) and the sort orders', 'of a list are computed on the device', '(Figure 3.13); the server stores the list,', 'its entries and their manual order.'], size=11)
    B = d.boxes
    H(d, 'lcmd', 'lc', 0.5, 0.2)
    V(d, 'lc', 'lr')
    d.edge([B['lc'].pt('s', 0.1), (416, 225), (365, 225), (365, 470), (350, 470)], 'dep') if False else None
    d.edge([B['lc'].pt('w', 0.9), (360, B['lc'].pt('w', 0.9)[1]), (360, 430), (185, 430), (185, 450)], 'dep')
    d.edge([B['cl'].pt('s', 0.3), (119, B['en'].y)], 'compnav', m2='0..*', m2pos=(140, 708))
    d.label(160, 690, 'entries {ordered}', size=12, anchor='start')
    d.edge([B['cl'].pt('s', 0.85), (300, B['ls'].y)], 'nav')
    d.edge([B['en'].pt('s', 0.5), B['mi'].pt('n', 0.5)], 'nav', m2='1')
    H(d, 'pcmd', 'pc', 0.5, 0.25)
    d.edge([B['pc'].pt('s', 0.5), (1310, 210)], 'dep')
    d.edge([B['pc'].pt('s', 0.1), (1174, 190), (1050, 190), (1050, 380), (1020, 380)], 'dep', label='', lpos=None)
    d.label(1050, 398, 'milestone', size=11, anchor='start')
    V(d, 'rrc', 'nc', 0.5, 0.5)
    d.edge([B['pc'].pt('w', 0.9), (1125, B['pc'].pt('w', 0.9)[1]), (1125, 430), (965, 430), (965, 450)], 'dep')
    d.edge([B['p'].pt('e', 0.15), B['se'].pt('w', 0.15)], 'comp', m2='0..*', label='sessions', lpos=(1155, 505))
    d.edge([B['p'].pt('e', 0.8), (1160, B['p'].pt('e', 0.8)[1]), (1160, 720), (1180, 720)], 'nav')
    d.edge([B['p'].pt('s', 0.3), (899, 870), (250, 870)], 'assoc', m1='0..1', m2='1')
    d.label(600, 865, 'progress of', size=12)
    return d


# =====================================================================================================================
@fig('3.10-library-data')
def library_data():
    d = Diagram(1500, 820)
    d.cls('libc', 20, 20, 340, 'LibraryController', stereo='boundary', ops=['get(): LibraryResponse'])
    d.cls('devt', 20, 130, 340, 'DevToolsController', stereo='boundary', ops=['clock() / change(ClockChange)', 'autoBackup()'])
    d.cls('dc', 420, 20, 360, 'DataController', stereo='boundary', ops=['backup(): byte[]', 'restore(content): RestoreResult', 'autoBackups()',
                                                                      'restoreAutoBackup(id)', 'export(): byte[]  – ZIP of CSV files',
                                                                      'importCatalog(content): ImportResult'])
    d.cls('lic', 20, 290, 340, 'LibraryControl', stereo='control', ops=['updatePolicy(ctx, changes, before)', 'overview(libraryId): LibraryOverview'])
    d.cls('pol', 20, 440, 340, 'PolicyRules', stereo='rules', ops=['errors(policy): Map<String, String>', 'check(policy)'])
    d.cls('lp', 20, 570, 340, 'LibraryPolicy', stereo='entity', attrs=['loanPeriodDays, maxRenewals, borrowingLimit', 'dailyFineRate, maxFinePerLoan: Money',
                                                                      'gracePeriodDays, holdPeriodDays: int', 'blockingThreshold: Money', 'reminderDays, readingReminderDays'],
          ops=['defaults(): LibraryPolicy'])
    d.cls('lib', 420, 570, 300, 'Library', stereo='entity', attrs=['id: UUID', 'name: String', 'createdAt: Instant'], ops=['createFor(ownerName, now)'])
    d.cls('clk', 420, 340, 300, 'LibraryClock', stereo='control', ops=['now(libraryId): Instant', 'today(libraryId): Date', 'offsetSeconds(libraryId)'])
    d.cls('dclk', 420, 200, 300, 'DevClockControl', stereo='control', ops=['moveBy(libraryId, days)', 'setDate(libraryId, date)', 'reset(libraryId)'])
    d.cls('bc', 840, 20, 320, 'BackupControl', stereo='control', ops=['backupFile(libraryId): byte[]', 'restore(user, content): RestoreResult',
                                                                    'makeAutoBackup(libraryId, reason)', 'autoBackups(user)', 'restoreAutoBackup(user, id)'])
    d.cls('ec', 840, 225, 320, 'ExportControl', stereo='control', ops=['files(libraryId): CsvFiles', 'zip(libraryId): byte[]'])
    d.cls('ic', 840, 350, 320, 'ImportControl', stereo='control', ops=['importCatalog(user, text): ImportResult'])
    d.cls('csv', 1200, 225, 280, 'Csv', stereo='utility', ops=['write(rows): String', 'parse(text): List<List<String>>'])
    d.cls('br', 1200, 20, 280, 'BackupRepository', stereo='infrastructure', ops=['dump(libraryId): ObjectNode', 'replace(libraryId, data, now, versions)',
                                                                                 'insertAuto(…) / keepNewest(libraryId, 7)'])
    d.cls('db', 1200, 350, 280, 'DailyBackups', stereo='scheduled task', ops=['run()  – a new backup when the', '   last one is older than 24 h (NFR-7)'])
    d.cls('sc', 840, 480, 320, 'SyncControl', stereo='control', fill=EXT, ops=['change(libraryId, user, work)  – one locked', '   transaction, devices are told (NFR-5)'])
    d.cls('cc', 840, 610, 320, 'CatalogControl', stereo='control', fill=EXT, ops=['addMediaItem(…), addCopy(…)'])
    d.note(1200, 480, 280, ['Backup file: JSON with format, version,', 'date, counts, SHA-256 checksum and', 'data; a changed file is refused as', 'damaged (FR-67, FR-68).'], size=11)
    B = d.boxes
    V(d, 'libc', 'lic', 0.5, 0.5, midy=270) if False else None
    d.edge([B['libc'].pt('w', 0.5), (10, B['libc'].cy), (10, 330), (20, 330)], 'dep')
    V(d, 'lic', 'pol'); V(d, 'pol', 'lp')
    d.edge([B['lp'].pt('e', 0.2), B['lib'].pt('w', 0.2)], 'assoc', m1='1', m2='1')
    H(d, 'devt', 'dclk', 0.5, 0.3, midx=390)
    V(d, 'dclk', 'clk')
    H(d, 'dc', 'bc', 0.15, 0.2); H(d, 'dc', 'ec', 0.6, 0.4, midx=810); H(d, 'dc', 'ic', 0.85, 0.4, midx=800)
    H(d, 'bc', 'br', 0.3, 0.3)
    H(d, 'ec', 'csv', 0.5, 0.5); d.edge([B['ic'].pt('e', 0.3), (1180, B['ic'].pt('e', 0.3)[1]), (1180, 300), (1200, 300)], 'dep')
    d.edge([B['db'].pt('n', 0.5), (1340, B['br'].b)], 'dep') if False else None
    d.edge([B['db'].pt('w', 0.8), (1175, B['db'].pt('w', 0.8)[1]), (1175, 150), (1160, 150)], 'dep', label='', lpos=None)
    d.label(1188, 210, 'makeAutoBackup', size=11, anchor='start') if False else None
    d.edge([B['bc'].pt('s', 0.1), (872, 210), (800, 210), (800, 520), (840, 520)], 'dep')
    d.edge([B['ic'].pt('s', 0.3), (936, 480)], 'dep')
    d.edge([B['ic'].pt('s', 0.7), (1064, 460), (1180, 460), (1180, 650), (1160, 650)], 'dep')
    return d



# =====================================================================================================================
@fig('3.11-sync-server')
def sync_server():
    d = Diagram(1500, 940)
    d.cls('ctl', 20, 20, 360, 'SyncController', stereo='boundary', ops=['push(PushRequest): PushResponse  – POST /api/sync/push',
                                                                      'pull(since, limit): PullResult  – GET /api/sync/pull', 'stream(): SseEmitter  – GET /api/sync/stream',
                                                                      'waitForChange(since): DeferredResult  – GET /api/sync/wait'])
    d.cls('hub', 440, 20, 400, 'LiveUpdateHub', stereo='boundary', ops=['open(libraryId, currentVersion): SseEmitter', 'waitForChange(libraryId, since, version, timeout)',
                                                                      'onLibraryChanged(LibraryChanged)  «event listener»', 'heartbeat()  – every 20 s'])
    d.cls('ev', 900, 40, 250, 'LibraryChanged', stereo='event', attrs=['libraryId: UUID', 'version: long'], compact=True)
    d.cls('sc', 20, 250, 460, 'SyncControl', stereo='control', ops=['push(user, commands): List<CommandResult>', 'pull(user, since, limit): PullResult',
                                                                   'runChecks(libraryId)', 'change(libraryId, user, work)  – restore, import',
                                                                   '– pushOne(user, command): CommandResult', '– businessTime(onDevice, libraryNow): Instant'])
    d.cls('repo', 540, 250, 380, 'SyncRepository', stereo='infrastructure', ops=['lockLibrary(libraryId)  – SELECT … FOR UPDATE', 'nextVersion(): long',
                                                                                'setLibraryVersion(libraryId, version)', 'findProcessed(commandId)',
                                                                                'insertProcessed(commandId, …, status, …)', 'libraryEpoch(libraryId): int'])
    d.cls('ctx', 980, 250, 260, 'CommandContext', attrs=['user: CurrentUser', 'libraryId: UUID', 'now: Instant'], ops=['nextVersion(): long', 'lastVersion(): long'])
    d.cls('cmd', 1280, 250, 200, 'SyncCommand', stereo='value', attrs=['id: UUID', 'type: String', 'payload: JSON', 'createdAt: Instant'], compact=True)
    d.cls('res', 1280, 400, 200, 'CommandResult', stereo='value', attrs=['commandId: UUID', 'status: APPLIED |', '  REJECTED | CONFLICT', 'code, message, hint',
                                                                      'details [0..1]'], compact=True)
    d.cls('pr', 980, 450, 260, 'PullResult', stereo='value', attrs=['changes: List<EntityChange>', 'latestVersion: long', 'hasMore: boolean', 'epoch: int'], compact=True)
    d.cls('ec', 980, 600, 260, 'EntityChange', stereo='value', attrs=['type: String', 'id: UUID', 'version: long', 'deleted: boolean', 'data: Object'], compact=True)
    d.cls('ch', 20, 520, 280, 'CommandHandler', stereo='interface', ops=['type(): String', 'handle(ctx, payload)'])
    d.cls('cs', 330, 520, 300, 'ChangeSource', stereo='interface', ops=['changesSince(libraryId, since, upTo, limit)'])
    d.cls('lc', 660, 520, 280, 'LibraryCheck', stereo='interface', ops=['due(libraryId, today): boolean', 'run(ctx)'])
    d.cls('chi', 20, 680, 280, 'CatalogCommands, LoanCommands, …', stereo='configuration', ops=['one per module; creates a handler per', 'command type with CommandHandler.of(', '"LendCopy", …) – 32 types in all'], ops_only=True, name_size=12.5)
    d.cls('csi', 330, 680, 300, 'CatalogChangeSource, …', ops=['one source per module: mediaItem,', 'copy, patron, loan, reservation, fine,', 'notification, customList, progress, …'], ops_only=True, name_size=12.5)
    d.cls('lci', 660, 680, 280, 'LoanMonitor, HoldExpiryCheck,', ops=['ReadingReminderCheck'], ops_only=True, name_size=12.5)
    d.cls('edc', 20, 830, 420, 'EditConflicts', stereo='rules', ops=['check(what, current, changes, before, fields)  – FR-81'])
    d.cls('cex', 500, 830, 300, 'ConflictException', ops=['details(): both versions'], name_size=13)
    d.simple('dex', 860, 840, 200, 'DomainException', sub='code, message, hint', fill=EXT)
    B = d.boxes
    V(d, 'ctl', 'sc', 0.4, 0.4)
    d.edge([B['ctl'].pt('e', 0.75), B['hub'].pt('w', 0.75)], 'dep', label='stream, wait', lpos=(410, 105))
    d.edge([B['sc'].pt('n', 0.85), (411, 200), (1025, 200), (1025, B['ev'].b)], 'dep', label='publishes (after commit)', lpos=(720, 195))
    H(d, 'ev', 'hub', 0.5, 0.25) if False else None
    d.edge([B['ev'].pt('w', 0.5), (B['hub'].r, B['ev'].cy)], 'dep', label='', lpos=None)
    d.label(870, 72, 'receives', size=11)
    d.edge([B['sc'].pt('e', 0.2), B['repo'].pt('w', 0.2)], 'dep')
    d.edge([B['repo'].pt('e', 0.2), (950, B['repo'].pt('e', 0.2)[1]), (950, 300), (980, 300)], 'dep') if False else None
    d.edge([B['sc'].pt('s', 0.1), (66, 520)], 'assoc', m2='0..*', label='handlers', lpos=(110, 505)) if False else None
    d.edge([B['sc'].pt('s', 0.15), (89, B['ch'].y)], 'nav', m2='*', label='handlers', lpos=(130, 500))
    d.edge([B['sc'].pt('s', 0.6), (296, 500), (440, 500), (440, B['cs'].y)], 'nav', m2='*', label='sources', lpos=(370, 495))
    d.edge([B['sc'].pt('s', 0.9), (434, 490), (780, 490), (780, B['lc'].y)], 'nav', m2='*', label='checks', lpos=(690, 485))
    V(d, 'chi', 'ch', kind='dep', label='«create»', lpos=(200, 668)); V(d, 'csi', 'cs', kind='real'); V(d, 'lci', 'lc', kind='real')
    d.edge([B['sc'].pt('s', 0.97), (466, 438), (960, 438), (960, 330), (980, 330)], 'dep')
    d.label(905, 432, 'creates', size=11)
    d.edge([B['ctx'].pt('e', 0.2), B['cmd'].pt('w', 0.2)], 'assoc') if False else None
    d.edge([(960, 438), (960, 500), (980, 500)], 'dep')
    d.edge([B['pr'].pt('s', 0.5), B['ec'].pt('n', 0.5)], 'compnav', m2='*')
    d.edge([B['ctx'].pt('e', 0.5), (1260, B['ctx'].cy), (1260, 460), (1280, 460)], 'assoc') if False else None
    d.edge([B['cex'].pt('e', 0.5), (860, B['cex'].pt('e', 0.5)[1])], 'gen')
    H(d, 'edc', 'cex', 0.5, 0.5, label='throws', lpos=(470, 862))
    d.note(1120, 760, 360, ['Each command: one transaction with the library', 'locked; already processed ids get the stored', 'result again (idempotent); rule violations →', 'REJECTED, edit conflicts → CONFLICT (FR-81).'], size=11)
    return d


# =====================================================================================================================
@fig('3.12-sync-device')
def sync_device():
    d = Diagram(1500, 940)
    d.cls('prov', 20, 20, 300, 'SyncProvider', stereo='boundary', ops=['starts the engine for the logged-in', 'librarian, stops it at logout'])
    d.cls('bar', 340, 20, 260, 'SyncStatusBar', stereo='boundary', ops=['online / offline badge,', 'changes waiting, rejected'])
    d.cls('cdlg', 620, 20, 260, 'ConflictDialog', stereo='boundary', ops=['shows both versions;', 'Keep mine / Keep theirs'])
    d.cls('screens', 900, 20, 280, 'Screens and dialogs', stereo='boundary', ops=['LendDialog, PatronFormPage, …', 'read rows with useLiveQuery'])
    d.cls('auth', 1210, 20, 270, 'AuthContext', stereo='control', ops=['login(…) / logout()', 'useGuardedLogout()  – FR-72', 'clearLocalData()'])
    d.cls('eng', 20, 230, 520, 'SyncEngine', stereo='control', attrs=['status: SyncStatus', 'useLongPoll: boolean'],
          ops=['enqueue(type, payload, options): Promise<commandId>', 'syncNow(): Promise<void>', 'start() / stop()',
               '– pushAll()  – outbox in order, 100 per request (FR-80)', '– pullAll()  – since lastVersion, 1000 per page',
               '– recompute(affected)  – shown row = server row + outbox', '– resetLibrary()  – new epoch after a restore',
               '– openStream() / longPoll()  – live updates (FR-78)'])
    d.cls('st', 20, 610, 260, 'SyncStatus', stereo='value', attrs=['online, syncing, live: boolean', 'downloading: boolean', 'lastSyncedAt, lastError'], compact=True)
    d.cls('cmds', 600, 230, 380, 'commands', stereo='rules (module)', ops=['reduceItem, reduceCopy, reduceLoan, …', '   (row, id, command) → row',
                                                                         'affectedBy(command): Affected', 'describe(command, names): String'])
    d.cls('def', 600, 430, 380, 'EntityDef', attrs=['kind: EntityKind', 'serverType: String'], ops=['server(db): Table', 'view(db): Table', 'reduce(row, id, command)'])
    d.cls('conf', 1040, 230, 270, 'conflicts', stereo='control (module)', ops=['keepMine(entry)  – sends again', 'keepTheirs(entry)  – drops it'])
    d.cls('http', 1040, 380, 270, 'api / http', stereo='boundary', ops=['request(path, options)', 'X-PLMS-Client header', 'UNAUTHORIZED_EVENT (401)'])
    d.cls('db', 300, 640, 420, 'PlmsDatabase', stereo='Dexie database', attrs=['items, copies, patrons, loans, reservations, fines,', '   notifications, lists, progress, policy  – shown rows',
                                                                            'serverItems, serverCopies, serverPatrons, …', '   – rows as last received from the server',
                                                                            'outbox, rejected, conflicts, meta, copyEvents'], ops=['wipe()', 'getMeta(key) / setMeta(key, value)'])
    d.cls('ob', 780, 620, 240, 'OutboxEntry', attrs=['seq: number', 'id: string  (command id)', 'type: CommandType', 'payload, createdAt', 'state: pending | sent', 'summary: string'], compact=True)
    d.cls('rj', 1050, 620, 210, 'RejectedChange', attrs=['commandId, type, summary', 'code, message, hint', 'at'], compact=True)
    d.cls('ce', 1280, 620, 200, 'ConflictEntry', attrs=['commandId, type', 'payload, summary', 'details: both versions'], compact=True)
    d.cls('me', 1050, 790, 430, 'MetaEntry', attrs=['key: lastVersion | userId | lastSyncedAt | clockOffset | epoch', 'value: string | number'], compact=True)
    d.simple('srv', 1330, 230, 150, 'SyncController', sub='(server, Fig. 3.11)', fill=EXT)
    B = d.boxes
    V(d, 'prov', 'eng', 0.5, 0.2)
    V(d, 'bar', 'eng', 0.5, 0.75)
    d.edge([B['screens'].pt('s', 0.2), (956, 200), (520, 200), (520, 230)], 'dep', label='enqueue(command)', lpos=(740, 195))
    d.edge([B['cdlg'].pt('s', 0.5), (750, 215), (1175, 215), (1175, 230)], 'dep')
    V(d, 'eng', 'cmds', 0.5, 0.5) if False else None
    d.edge([B['eng'].pt('e', 0.1), B['cmds'].pt('w', 0.13)], 'dep')
    d.edge([B['eng'].pt('e', 0.55), (570, B['eng'].pt('e', 0.55)[1]), (570, B['def'].pt('w', 0.4)[1]), B['def'].pt('w', 0.4)], 'nav', m2='10', label='', lpos=None)
    d.edge([B['def'].pt('n', 0.5), (790, B['cmds'].b)], 'dep')
    d.edge([B['eng'].pt('s', 0.6), (332, 640)], 'dep', label='read / write', lpos=(380, 600))
    d.edge([B['eng'].pt('s', 0.15), (98, B['st'].y)], 'compnav', m2='1')
    d.edge([B['eng'].pt('e', 0.75), (1020, B['eng'].pt('e', 0.75)[1]), (1020, 420), (1040, 420)], 'dep')
    H(d, 'http', 'srv', 0.2, 0.6, midx=1320) if False else None
    d.edge([(1310, 400), (1405, 400), (1405, B['srv'].b)], 'dep', label='HTTPS', lpos=(1360, 395))
    d.edge([B['conf'].pt('s', 0.3), (1121, 370)], 'assoc') if False else None
    d.edge([B['auth'].pt('s', 0.3), (1291, 160), (1320, 160)], 'assoc') if False else None
    d.edge([B['auth'].pt('s', 0.2), (1264, 200), (540, 200)], 'dep') if False else None
    d.edge([B['db'].pt('e', 0.08), (780, B['db'].pt('e', 0.08)[1])], 'compnav', m2='*') if False else None
    d.edge([B['db'].pt('e', 0.12), B['ob'].pt('w', 0.2)], 'compnav', m2='*')
    d.edge([B['db'].pt('s', 0.85), (657, 920), (1155, 920), (1155, B['me'].b)], 'compnav') if False else None
    d.edge([B['ob'].pt('e', 0.1), B['rj'].pt('w', 0.1)], 'assoc') if False else None
    d.note(20, 750, 260, ['shown rows are recomputed', 'after every local change', 'and every download, so the', 'screens see their own', 'changes at once (offline)'], size=11)
    d.edge([B['auth'].pt('s', 0.5), (1345, 215), (1345, 230)], 'dep') if False else None
    return d


# =====================================================================================================================
@fig('3.13-device-control')
def device_control():
    d = Diagram(1500, 760)
    bx = [('lend', 'LendDialog'), ('cat', 'CatalogPage'), ('rep', 'ReportsPage'), ('list', 'ListPage'), ('look', 'OnlineLookup')]
    for i, (k, n) in enumerate(bx):
        d.simple(k, 20 + i * 296, 20, 270, n, stereo='boundary')
    d.cls('lr', 20, 150, 270, 'loanRules, fineRules', stereo='rules', ops=['lendRefusal(standing, copy, …)', 'dueDate(loanDate, period)', 'renew(loan, …): RenewResult', 'fineRules.lateFine(…)'], name_size=12.5)
    d.cls('search', 316, 150, 270, 'search, duplicates', stereo='control', ops=['matchesText(item, query)  – fold', 'matchesFilters(item, filters)', 'possibleDuplicates(data, items)', 'findByIsbn(items, isbn)'])
    d.cls('rpt', 612, 150, 270, 'reports', stereo='control – ReportControl', ops=['inventory(data): Inventory', 'overdueLoans(…), outstandingFines(…)', 'mostBorrowed(…), patronHistory(…)', 'readingStatistics(…)'])
    d.cls('sug', 908, 150, 270, 'listRules', stereo='control – SuggestionControl', ops=['suggestions(list, items): Suggestion[]', 'sortRows(rows, sort)', 'reorder(…)'])
    d.cls('olu', 1204, 150, 276, 'useOnlineLookup', stereo='control', ops=['lookup(query)  – GET /api/metadata', 'defaultChoices(mine, found)', 'keeps my value by default (FR-24)'])
    d.cls('hooks', 20, 400, 860, 'module hooks: usePatrons, useLoans, useFines, useReservations, useMediaItems, useLists, useProgress, useLibraryData, …',
          ops=['useLiveQuery(() => db.<table>.where(…))  – the screens are updated when the local store changes'], name_size=12.5)
    d.simple('eng', 1000, 400, 200, 'SyncEngine', stereo='control', sub='enqueue(type, payload)')
    d.simple('db', 20, 560, 860, 'PlmsDatabase (IndexedDB)', stereo='Dexie database')
    d.simple('api', 1250, 400, 230, 'api / http', stereo='boundary', sub='REST calls to the server')
    d.note(950, 540, 530, ['Device-side control objects of the analysis model:', 'InventoryControl, ReportControl → reports (offline, instant; FR-46, FR-48, FR-64)',
                           'SuggestionControl → listRules.suggestions (FR-73)', 'PolicyControl → policyRules.validatePolicy + UpdatePolicy command',
                           'Every change goes through SyncEngine.enqueue as a command;', 'the server checks it again with the Java rules (Section 3.6).'], size=11)
    B = d.boxes
    for a, b in [('lend', 'lr'), ('cat', 'search'), ('rep', 'rpt'), ('list', 'sug'), ('look', 'olu')]:
        V(d, a, b)
    for k in ['lr', 'search', 'rpt']:
        V(d, k, 'hooks', 0.5, (B[k].cx - 20) / 860)
    d.edge([B['sug'].pt('s', 0.3), (989, 430), (880, 430)], 'dep')
    V(d, 'hooks', 'db')
    d.edge([B['lend'].pt('e', 0.5), (305, B['lend'].cy), (305, 135), (1191, 135), (1191, 400)], 'dep', label='enqueue("LendCopy")', lpos=(700, 130))
    V(d, 'olu', 'api', 0.6, 0.5)
    d.edge([B['eng'].pt('w', 0.5), (880, B['eng'].cy)], 'dep') if False else None
    d.edge([B['eng'].pt('s', 0.3), (1060, 520), (900, 520), (900, 590), (880, 590)], 'dep', label='', lpos=None)
    return d


if __name__ == '__main__':
    import sys as _s
    for n in _s.argv[1:]:
        for k, f in FIGS.items():
            if k.startswith(n):
                print(f().render(os.path.join(OUT, f'fig-{k}.png')))
