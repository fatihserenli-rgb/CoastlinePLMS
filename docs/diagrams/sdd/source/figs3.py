from figs2 import *


# =====================================================================================================================
@fig('3.14-deployment')
def deployment():
    d = Diagram(1500, 900)
    d.node('comp', 20, 40, 500, 300, "Librarian's computer", stereo='device')
    d.node('br', 40, 110, 270, 210, 'Web browser', stereo='executionEnvironment', depth=8)
    d.artifact('pwa', 55, 175, 240, 'PLMS client (PWA)', sub='index.html, JS bundle, sw.js')
    d.artifact('idb', 55, 245, 240, 'plms (IndexedDB)', sub='local copy and outbox', stereo='database')
    d.node('el', 330, 110, 175, 210, 'Electron', stereo='executionEnvironment', depth=8)
    d.artifact('exe', 342, 175, 152, 'PLMS desktop', sub='main.cjs, preload')
    d.text(342, 260, 'opens the server URL;', size=10.5, color=GREY)
    d.text(342, 275, 'same client and', size=10.5, color=GREY)
    d.text(342, 290, 'IndexedDB as a browser', size=10.5, color=GREY)
    d.node('ph', 20, 390, 500, 200, 'Smartphone or tablet', stereo='device')
    d.node('mb', 40, 460, 460, 115, 'Browser / installed PWA', stereo='executionEnvironment', depth=8)
    d.artifact('pwa2', 55, 520, 210, 'PLMS client (PWA)')
    d.artifact('idb2', 280, 520, 205, 'plms (IndexedDB)', stereo='database')
    d.node('pd', 20, 640, 500, 180, "Patron's device", stereo='device')
    d.node('pb', 40, 705, 460, 100, 'Web browser', stereo='executionEnvironment', depth=8)
    d.artifact('my', 220, 752, 265, 'PLMS client – My account', h=42)
    d.node('host', 640, 40, 560, 790, 'Server host', stereo='device')
    d.node('px', 665, 110, 510, 75, 'TLS reverse proxy', stereo='executionEnvironment', depth=8)
    d.text(680, 172, 'HTTPS :443 → :8080, sets X-Forwarded-Proto (production)', size=10.5, color=GREY)
    d.node('dk', 665, 220, 510, 590, 'Docker Engine', stereo='executionEnvironment', depth=8)
    d.node('app', 685, 280, 470, 235, 'app  (coastline-plms:1.0.0)', stereo='container', depth=8)
    d.node('jvm', 700, 340, 440, 160, 'Java 17 JRE', stereo='executionEnvironment', depth=6)
    d.artifact('jar', 715, 395, 205, 'plms.jar', sub='Spring Boot 4, Tomcat :8080')
    d.artifact('cdir', 935, 395, 190, 'client/', sub='built PWA (PLMS_CLIENT_DIR)')
    d.text(715, 480, 'scheduled tasks: hourly checks, daily backups', size=10.5, color=GREY)
    d.node('dbc', 685, 545, 470, 150, 'db  (postgres:16-alpine)', stereo='container', depth=8)
    d.artifact('schema', 700, 605, 230, 'plms', sub='schema by Flyway V1 – V15', stereo='database')
    d.artifact('vol', 945, 605, 195, 'plms-db-data', sub='Docker volume', stereo='volume')
    d.node('mp', 685, 725, 470, 70, 'mailpit  (development and review only)', stereo='container', depth=8, size=12.5)
    ext = [('gb', 'Google Books API', 60), ('om', 'OMDb API', 190), ('sm', 'SMTP server', 320), ('wp', 'Web Push service', 450)]
    for k, n, y in ext:
        d.node(k, 1280, y, 200, 90, n, stereo='external node')
    # devices -> server
    for y in [200, 480, 690]:
        d.edge([(520, y), (590, y)], 'assoc')
    d.edge([(590, 690), (590, 147), (665, 147)], 'assoc')
    d.label(596, 140, 'HTTPS', anchor='start', size=11, italic=False, color=TXT)
    d.text(537, 192, 'REST, SSE', size=10, color=GREY)
    d.edge([(1120, 185), (1120, 280)], 'assoc')
    d.label(1112, 205, 'HTTP :8080', anchor='end', size=11)
    d.edge([(920, 515), (920, 545)], 'assoc')
    d.label(928, 535, 'JDBC :5432', anchor='start', size=11)
    # server -> external
    d.edge([(1155, 300), (1240, 300)], 'assoc')
    d.edge([(1240, 105), (1240, 495)], 'assoc')
    for k, n, y in ext:
        d.edge([(1240, y + 45), (1280, y + 45)], 'assoc')
    d.label(1246, 98, 'HTTPS', size=10.5, anchor='start')
    d.label(1246, 358, 'SMTP', size=10.5, anchor='start')
    # push service -> devices
    d.edge([(1380, 540), (1380, 860), (560, 860), (560, 250), (520, 250)], 'assoc', label='Web Push (encrypted payload)', lpos=(950, 855))
    d.edge([(560, 540), (520, 540)], 'assoc')
    return d


# =====================================================================================================================
@fig('3.15-database')
def database():
    d = Diagram(1790, 1080)
    W = 230
    X = [40 + i * 300 for i in range(6)]
    R = [x + W for x in X]

    def t(k, col, y, name, cols, w=W):
        return d.cls(k, X[col], y, w, name, stereo='table', attrs=cols, compact=True, name_size=13)
    t('ua', 0, 20, 'user_account', ['PK id', 'name, email  (unique)', 'password_hash  (BCrypt)', 'email_verified_at', 'failed_login_count', 'login_blocked_until'])
    t('at', 0, 240, 'account_token', ['PK id', 'FK user_id', 'purpose', 'token_hash  (SHA-256)', 'expires_at, used_at'])
    t('us', 0, 420, 'user_session', ['PK id', 'FK user_id, FK library_id', 'token_hash  (SHA-256)', 'device_name, platform', 'role, patron_id',
                                     'last_seen_at, last_synced_at', 'expires_at, revoked_at'])
    t('ps', 0, 670, 'push_subscription', ['PK id', 'FK session_id', 'endpoint  (unique)', 'p256dh, auth', 'last_sent_at, last_error'])
    t('as', 0, 880, 'app_setting', ['PK name', 'value  (e.g. VAPID key pair)'])
    t('lm', 1, 20, 'library_member', ['PK, FK library_id', 'PK, FK user_id', 'role, patron_id'])
    t('lib', 1, 180, 'library', ['PK id', 'name', 'version, data_epoch', 'clock_offset_seconds', 'email_reminders', 'reading_reminders', 'patron_self_service',
                                 'omdb_api_key', 'google_books_api_key'])
    t('pol', 1, 440, 'library_policy', ['PK, FK library_id', 'loan_period_days, …', '(ten policy values)', 'version'])
    t('pc', 1, 600, 'processed_command', ['PK command_id', 'FK library_id', 'session_id, command_type', 'status, error_code', 'error_text, details', 'processed_at'])
    t('ab', 1, 820, 'auto_backup', ['PK id', 'FK library_id', 'created_at, reason', 'size_bytes', 'content  (gzip JSON)'])
    t('mi', 2, 20, 'media_item', ['PK id', 'FK library_id', 'kind, title, genre', 'language, release_year', 'tags[], notes', 'isbn, authors[], publisher',
                                  'page_count, director, studio', 'runtime_minutes, disc_format', 'low_stock_threshold', 'personal_rating',
                                  'meta_*  (online metadata)', 'deleted_at, version'])
    t('cle', 2, 420, 'custom_list_entry', ['PK, FK list_id', 'PK, FK media_item_id', 'position, added_at'])
    t('cl', 2, 580, 'custom_list', ['PK id', 'FK library_id', 'name, name_key  (unique)', 'description, sort_order', 'created_on', 'deleted_at, version'])
    t('cp', 3, 20, 'copy', ['PK id', 'FK library_id', 'FK media_item_id', 'shelf_location, condition', 'status, acquisition_date', 'deleted_at, version'])
    t('ce', 3, 240, 'copy_event', ['PK id', 'FK copy_id', 'kind, description', 'occurred_at', 'version'])
    t('pr', 3, 420, 'progress', ['PK, FK media_item_id', 'FK library_id', 'status, current_position', 'round, review', 'started_on, completed_on', 'last_session_on', 'version'])
    t('pss', 3, 670, 'progress_session', ['PK id', 'FK media_item_id', 'round, session_date', 'amount, position_after', 'sections, duration_minutes'])
    t('ln', 4, 20, 'loan', ['PK id', 'FK library_id', 'FK copy_id, FK patron_id', 'FK media_item_id', 'loan_date, due_date', 'return_date, renewal_count',
                            'lost, cancelled', 'loan_period_days, …  (terms)', 'version'])
    t('rs', 4, 330, 'reservation', ['PK id', 'FK library_id', 'FK media_item_id', 'FK patron_id, FK copy_id', 'request_date, requested_at', 'status, hold_expiry_date',
                                    'closed_date, version'])
    t('nt', 4, 600, 'notification', ['PK id', 'FK library_id', 'type, message, created_on', 'is_read, dedup_key  (unique)', 'loan_id, reservation_id, …',
                                     'email_status, email_to', 'version'])
    t('pa', 5, 20, 'patron', ['PK id', 'FK library_id', 'name', 'email  (unique per library)', 'phone, status', 'registration_date', 'erased_on, version'])
    t('fn', 5, 250, 'fine', ['PK id', 'FK library_id', 'FK patron_id, FK loan_id', 'kind, amount', 'outstanding_amount', 'issue_date, status', 'waiver_reason, closed_date',
                             'version'])
    t('py', 5, 520, 'payment', ['PK id', 'FK library_id, FK fine_id', 'payment_date, amount'])
    B = d.boxes

    def fk(pts, m1='*', m2='1'):
        d.edge(pts, 'nav', m1=m1, m2=m2)
    fk([B['at'].pt('n', 0.5), B['ua'].pt('s', 0.5)])
    fk([B['us'].pt('w', 0.15), (X[0] - 24, B['us'].pt('w', 0.15)[1]), (X[0] - 24, 100), (X[0], 100)])
    fk([B['ps'].pt('n', 0.5), B['us'].pt('s', 0.5)])
    fk([B['lm'].pt('w', 0.5), (R[0], B['lm'].cy)])
    fk([B['lm'].pt('s', 0.5), B['lib'].pt('n', 0.5)])
    fk([B['pol'].pt('n', 0.5), B['lib'].pt('s', 0.5)], m1='1')
    fk([B['pc'].pt('w', 0.1), (X[1] - 35, B['pc'].pt('w', 0.1)[1]), (X[1] - 35, 350), (X[1], 350)])
    fk([B['cp'].pt('w', 0.4), (R[2], B['cp'].pt('w', 0.4)[1])])
    fk([B['ce'].pt('n', 0.5), B['cp'].pt('s', 0.5)])
    fk([B['pr'].pt('w', 0.12), (R[2] + 35, B['pr'].pt('w', 0.12)[1]), (R[2] + 35, 240), (R[2], 240)], m1='0..1')
    fk([B['pss'].pt('n', 0.5), B['pr'].pt('s', 0.5)])
    fk([B['cle'].pt('n', 0.5), B['mi'].pt('s', 0.5)])
    fk([B['cle'].pt('s', 0.5), B['cl'].pt('n', 0.5)])
    fk([B['ln'].pt('w', 0.2), (R[3], B['ln'].pt('w', 0.2)[1])])
    fk([B['ln'].pt('e', 0.25), (X[5], B['ln'].pt('e', 0.25)[1])])
    fk([B['rs'].pt('w', 0.2), (R[3] + 35, B['rs'].pt('w', 0.2)[1]), (R[3] + 35, 150), (R[3], 150)], m2='0..1')
    fk([B['rs'].pt('e', 0.2), (X[5] - 22, B['rs'].pt('e', 0.2)[1]), (X[5] - 22, 170), (X[5], 170)])
    fk([B['fn'].pt('n', 0.5), B['pa'].pt('s', 0.5)])
    fk([B['fn'].pt('w', 0.07), (R[4] + 22, B['fn'].pt('w', 0.07)[1]), (R[4] + 22, 200), (R[4], 200)], m1='*', m2='0..1')
    fk([B['py'].pt('n', 0.5), B['fn'].pt('s', 0.5)])
    d.note(X[4], 860, 460, ['Not drawn: library_id → library (ON DELETE CASCADE) of every', 'library table, and media_item_id of loan and reservation.',
                            'version: library-wide change number used by the synchronisation;', 'deleted_at: rows that devices must remove (tombstones).'], size=11)
    return d


# =====================================================================================================================
@fig('3.16-sequence-sync')
def sequence():
    d = Diagram(1620, 1000)
    bottom = 980
    L = {}
    L['lib'] = d.lifeline('lib', 50, 20, 0, 'Librarian', bottom, actor=True)
    names = [('dlg', ':LendDialog', 'boundary', 190), ('engA', 'A: SyncEngine', 'control', 390), ('dbA', 'A: PlmsDatabase', None, 600),
             ('ctl', ':SyncController', 'boundary', 775), ('sc', ':SyncControl', 'control', 935), ('lend', ':LendCopyControl', 'control', 1100),
             ('hub', ':LiveUpdateHub', 'boundary', 1265), ('engB', 'B: SyncEngine', 'control', 1440)]
    for k, n, st, x in names:
        L[k] = d.lifeline(k, x, 30, 150, n, bottom, stereo=st)
    m = d.msg
    y = 140
    m(L['lib'], L['dlg'], y, '1: lend copy to patron'); d.activation(L['dlg'], y, y + 70)
    y += 30; m(L['dlg'], L['engA'], y, '2: enqueue("LendCopy", payload)'); d.activation(L['engA'], y, y + 75)
    y += 26; m(L['engA'], L['dbA'], y, '3: add to outbox, recompute rows'); d.activation(L['dbA'], y, y + 18)
    y += 32; m(L['engA'], L['dlg'], y, '4: commandId', reply=True)
    d.text(L['dlg'] + 10, y + 22, 'shown at once (also offline)', size=10.5, color=GREY)
    y += 50
    d.fragment(300, y, 1305, 640, 'alt', '[device online]', divider=y + 590,
               guard2='[offline]  the command stays in the outbox and is sent when the connection returns (FR-79, FR-80)')
    y += 40; m(L['engA'], L['ctl'], y, '5: POST /api/sync/push {commands}'); d.activation(L['ctl'], y, y + 290)
    y += 30; m(L['ctl'], L['sc'], y, '6: push(user, commands)'); d.activation(L['sc'], y, y + 230)
    y += 24; d.selfmsg(L['sc'] + 6, y, '7: lockLibrary, findProcessed', h=18)
    y += 44; m(L['sc'], L['lend'], y, '8: handle(ctx, payload)'); d.activation(L['lend'], y, y + 70)
    y += 22; d.selfmsg(L['lend'] + 6, y, '9: LoanRules.checkCanLend; save loan, copy OnLoan', h=18)
    y += 48; m(L['lend'], L['sc'], y, '', reply=True)
    y += 22; d.selfmsg(L['sc'] + 6, y, '10: insertProcessed; commit', h=18)
    y += 46; m(L['sc'], L['hub'], y, '11: LibraryChanged(version)', async_=True); d.activation(L['hub'], y, y + 56)
    y += 30; m(L['sc'], L['ctl'], y, 'APPLIED', reply=True)
    y += 26; m(L['hub'], L['engB'], y, '12: SSE event "changed"', async_=True); d.activation(L['engB'], y, y + 150)
    y += 26; m(L['ctl'], L['engA'], y, '13: results [APPLIED]', reply=True)
    y += 38; m(L['engB'], L['ctl'], y, '14: GET /api/sync/pull?since=n'); d.activation(L['ctl'], y, y + 40, offset=4)
    y += 40; m(L['ctl'], L['engB'], y, '15: changes (loan, copy, copy event)', reply=True)
    y += 22; d.selfmsg(L['engB'] + 6, y, '16: store, recompute', h=18)
    y += 50; m(L['engA'], L['ctl'], y, '17: GET /api/sync/pull'); m(L['ctl'], L['engA'], y + 28, '18: own changes; sent entries removed', reply=True)
    d.finish_sequence()
    d.note(1175, 145, 430, ['FR-78: the other devices show the change within', 'seconds; without a live stream (proxy) they use', 'long polling (GET /api/sync/wait) instead of step 12.'], size=11)
    return d


# =====================================================================================================================
@fig('3.17-states')
def states():
    d = Diagram(1500, 700)
    d.frame(15, 10, 780, 680, 'stm  Queued change (OutboxEntry)')
    d.initial('i1', 70, 110)
    d.state('pend', 150, 85, 210, 90, 'Pending', body=['entry / applied to the', 'shown rows of the device'])
    d.state('sent', 520, 85, 210, 90, 'Sent', body=['entry / applied on the', 'server (APPLIED)'])
    d.state('rej', 150, 380, 210, 90, 'Rejected', body=['entry / server version', 'shown, reason listed'])
    d.state('conf', 450, 380, 250, 110, 'Conflict', body=['entry / server version shown,', 'ConflictDialog offers both', 'do / wait for the librarian'])
    d.final('f1', 625, 300)
    d.final('f2', 255, 610)
    d.final('f3', 575, 610)
    B = d.boxes
    d.flow([B['i1'].pt('e'), B['pend'].pt('w', 0.28)], 'enqueue', lpos=(110, 100))
    d.flow([B['pend'].pt('e', 0.3), B['sent'].pt('w', 0.3)], 'push → APPLIED', lpos=(440, 105))
    d.flow([B['pend'].pt('n', 0.75), (307, 55), (213, 55), B['pend'].pt('n', 0.3)], 'push failed (offline, network) / retry later', lpos=(260, 48))
    d.flow([B['sent'].pt('s', 0.5), B['f1'].pt('n')], 'pull completed / removed', lpos=(617, 245), anchor='end')
    d.flow([B['pend'].pt('s', 0.5), B['rej'].pt('n', 0.5)], 'push → REJECTED', lpos=(263, 285), anchor='start')
    d.flow([B['pend'].pt('e', 0.8), (430, 157), (430, 340), (B['conf'].pt('n', 0.5)[0], 340), B['conf'].pt('n', 0.5)], 'push → CONFLICT', lpos=(502, 332))
    d.flow([B['rej'].pt('s', 0.5), B['f2'].pt('n')], 'librarian dismisses', lpos=(265, 555), anchor='start')
    d.flow([B['conf'].pt('s', 0.5), B['f3'].pt('n')], 'keep theirs', lpos=(585, 555), anchor='start')
    d.flow([B['conf'].pt('w', 0.7), (400, 457), (400, 200), (330, 200), (330, 175)])
    d.label(392, 530, 'keep mine /', anchor='end', italic=False, color=TXT, size=11.5) if False else None
    d.text(393, 330, 'keep mine /', size=11.5, color=TXT, anchor='end')
    d.text(393, 345, 'sent again', size=11.5, color=TXT, anchor='end')
    d.flow([B['conf'].pt('e', 0.3), (730, 413), (730, 470), B['conf'].pt('e', 0.82)])
    d.text(737, 438, 'decide', size=11.5, color=TXT)
    d.text(737, 453, 'later', size=11.5, color=TXT)
    # connection state machine
    d.frame(815, 10, 670, 680, 'stm  Device connection (SyncEngine)')
    d.initial('i2', 860, 80)
    d.state('off', 880, 160, 180, 60, 'Offline')
    d.rect(1130, 60, 342, 420, fill='#f4f7fb', rx=14, layer='back')
    d.text(1145, 85, 'Online', size=13.5, weight='bold')
    d.initial('i3', 1170, 140)
    d.state('sync', 1215, 105, 200, 70, 'Synchronising', body=['do / push, then pull'])
    d.state('live', 1150, 240, 130, 56, 'Live stream')
    d.state('lp', 1305, 240, 125, 56, 'Long polling')
    d.state('idle', 1195, 370, 220, 80, 'Up to date', body=['shows ONLINE and the', 'last synchronisation'])
    d.state('out', 870, 570, 200, 80, 'Signed out', body=['entry / local data', 'removed (FR-72, UC-24)'])
    B = d.boxes
    d.flow([B['i2'].pt('e'), (1130, 80)], 'start [online]', lpos=(1000, 74))
    d.flow([B['i2'].pt('s'), (860, 190), B['off'].pt('w', 0.5)])
    d.label(866, 130, '[offline]', anchor='start', italic=False, color=TXT, size=11.5)
    d.flow([B['off'].pt('e', 0.3), (1130, 178)], '"online"', lpos=(1095, 170))
    d.flow([(1130, 320), (1000, 320), (1000, 220)])
    d.text(1005, 345, '"offline" event /', size=11, color=TXT)
    d.text(1005, 359, 'OFFLINE badge', size=11, color=TXT)
    d.flow([B['i3'].pt('e'), (1215, 140)])
    d.flow([B['sync'].pt('s', 0.15), (1245, 240)])
    d.text(1150, 222, 'open stream', size=11, color=TXT)
    d.flow([B['live'].pt('e', 0.5), B['lp'].pt('w', 0.5)])
    d.text(1292, 314, 'no event in 5 s', size=11, color=TXT, anchor='middle')
    d.flow([B['lp'].pt('s', 0.5), (B['lp'].cx, 370)])
    d.flow([B['live'].pt('s', 0.5), (B['live'].cx, 370)])
    d.flow([B['idle'].pt('e', 0.3), (1452, 394), (1452, 140), B['sync'].pt('e', 0.5)])
    for i, w in enumerate(['change', 'event or', 'local', 'change']):
        d.text(1300 + 145, 190 + i * 14, w, size=11, color=TXT) if False else None
    d.text(1420, 200, '', size=11)
    d.text(1446, 200, '"changed" event or', size=11, color=TXT, anchor='end')
    d.text(1446, 215, 'local change', size=11, color=TXT, anchor='end')
    d.flow([(1295, 480), (1295, 610), B['out'].pt('e', 0.5)], '401 SIGNED_OUT', lpos=(1190, 604))
    d.flow([B['off'].pt('s', 0.5), B['out'].pt('n', 0.5)])
    d.text(978, 420, 'logout [pending changes', size=11, color=TXT)
    d.text(978, 434, 'sent or loss confirmed]', size=11, color=TXT)
    return d


# =====================================================================================================================
@fig('3.18-boundary-usecases')
def boundary_uc():
    d = Diagram(1500, 700)
    d.rect(260, 20, 980, 660, fill='white', layer='back')
    d.text(280, 46, 'PLMS – boundary use cases', size=14, weight='bold')
    d.actor('adm', 120, 150, 'Administrator')
    d.actor('lib', 120, 470, 'Librarian')
    d.actor('tim', 1380, 200, 'Timer')
    uc = [('start', 470, 110, ['Start server', '(migrate database)']), ('stop', 470, 210, ['Shut down server']), ('cfg', 470, 310, ['Configure server',
                                                                                                                                 '(environment variables)']),
          ('rdb', 470, 410, ['Recover the database', 'after a failure']),
          ('inst', 620, 520, ['Install or update', 'the client']), ('boot', 620, 620, ['Start the client', 'on a device']),
          ('rest', 1060, 560, ['Restore library', 'from a backup']),
          ('chk', 1060, 140, ['Run hourly checks', '(FR-49)']), ('bak', 1060, 260, ['Make daily backup', '(NFR-7)']),
          ('crash', 815, 110, ['Recover after', 'a crash (NFR-5)']), ('first', 880, 420, ['First download', 'of the library'])]
    for k, x, y, lines in uc:
        d.usecase(k, x, y, 118, 38, lines)
    B = d.boxes
    for k in ['start', 'stop', 'cfg', 'rdb']:
        d.edge([B['adm'].pt('e', 0.5), B[k].pt('w', 0.5)], 'assoc')
    d.edge([B['lib'].pt('e', 0.5), B['inst'].pt('w', 0.5)], 'assoc')
    d.edge([B['lib'].pt('e', 0.5), B['boot'].pt('w', 0.5)], 'assoc')
    d.edge([(120, 552), (120, 665), (1060, 665), B['rest'].pt('s', 0.5)], 'assoc')
    for k in ['chk', 'bak']:
        d.edge([B['tim'].pt('w', 0.5), B[k].pt('e', 0.5)], 'assoc')
    d.edge([(833, 455), (833, 620), B['boot'].pt('e', 0.5)], 'dep', label='«extend»', lpos=(785, 612))
    d.edge([B['start'].pt('e', 0.5), B['crash'].pt('w', 0.5)], 'dep', label='«include»', lpos=(640, 100))
    d.edge([B['rest'].pt('w', 0.5), (927, 560), (927, 455)], 'dep', label='«include»', lpos=(890, 515))
    return d


# =====================================================================================================================
@fig('3.19-activity-startup')
def startup():
    d = Diagram(1500, 600)
    d.initial('i', 40, 70)
    d.action('a1', 80, 40, 210, 60, ['Open PLMS (browser,', 'installed PWA or Electron)'])
    d.action('a2', 330, 40, 220, 60, ['Service worker serves the', 'app shell from its cache'])
    d.decision('d1', 600, 70)
    d.action('a3', 660, 40, 210, 60, ['Show the login page', '(needs internet)'])
    d.action('a4', 920, 40, 200, 60, ['Log in: new session,', 'device registered'])
    d.decision('d0', 1170, 70)
    d.action('a5', 1220, 40, 250, 60, ['Remove local data of', 'another account (NFR-6)'])
    d.action('a6', 520, 200, 260, 60, ['Show the dashboard from', 'the local store at once (NFR-9)'])
    d.action('a7', 520, 310, 260, 50, ['Start the SyncEngine'])
    d.decision('d2', 650, 420)
    d.action('a8', 760, 390, 260, 60, ['Push the outbox, pull changes', '(all of them on a new device)'])
    d.action('a9', 1070, 390, 230, 60, ['Open the live stream', '(or long polling)'])
    d.action('a10', 290, 390, 260, 60, ['Work offline: OFFLINE badge,', 'changes kept in the outbox'])
    d.action('a11', 1070, 500, 230, 50, ['Ready: ONLINE'])
    d.final('f', 1350, 525)
    B = d.boxes
    d.flow([B['i'].pt('e'), B['a1'].pt('w')]); d.flow([B['a1'].pt('e'), B['a2'].pt('w')]); d.flow([B['a2'].pt('e'), B['d1'].pt('w')])
    d.flow([B['d1'].pt('e'), B['a3'].pt('w')])
    d.label(632, 30, '[no session]', italic=False, color=TXT, size=11)
    d.flow([B['a3'].pt('e'), B['a4'].pt('w')]); d.flow([B['a4'].pt('e'), B['d0'].pt('w')])
    d.flow([B['d0'].pt('e'), B['a5'].pt('w')])
    d.label(1196, 32, '[other user]', italic=False, color=TXT, size=11)
    d.flow([B['a5'].pt('s', 0.5), (1345, 160), (740, 160), (740, 200)])
    d.flow([B['d0'].pt('s'), (1170, 140), (700, 140), (700, 200)])
    d.label(1176, 125, '[same user]', italic=False, color=TXT, size=11, anchor='start')
    d.flow([B['d1'].pt('s'), (600, 200)])
    d.label(520, 130, '[cached session]', italic=False, color=TXT, size=11)
    d.flow([B['a6'].pt('s'), B['a7'].pt('n')]); d.flow([B['a7'].pt('s'), B['d2'].pt('n')])
    d.flow([B['d2'].pt('e'), B['a8'].pt('w')], '[online]', lpos=(705, 412))
    d.flow([B['d2'].pt('w'), B['a10'].pt('e')], '[offline]', lpos=(597, 412))
    d.flow([B['a8'].pt('e'), B['a9'].pt('w')]); d.flow([B['a9'].pt('s'), B['a11'].pt('n')]); d.flow([B['a11'].pt('e'), B['f'].pt('w')])
    d.flow([B['a10'].pt('s', 0.5), (420, 530), (890, 530), (890, 450)], '"online" event', lpos=(655, 525))
    return d


if __name__ == '__main__':
    import sys as _s
    for n in (_s.argv[1:] or ['3.']):
        for k, f in FIGS.items():
            if k.startswith(n):
                print(f().render(os.path.join(OUT, f'fig-{k}.png')))
