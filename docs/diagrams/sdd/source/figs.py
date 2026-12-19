import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from uml import *

OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))  # docs/diagrams/sdd
FIGS = {}


def fig(name):
    def deco(f):
        FIGS[name] = f
        return f
    return deco


# =====================================================================================================================
@fig('3.01-architecture-overview')
def architecture():
    d = Diagram(1600, 760)
    d.component('client', 20, 30, 540, 640, 'PLMS Client', sub=['progressive web application (React, TypeScript) –',
                'browser, installed PWA or Electron window'], stereo='subsystem', fill=SOFT, back=True, size=14)
    d.component('ui', 50, 120, 480, 72, 'User interface', sub='boundary: pages, dialogs, NotificationBell, CameraScanner', stereo=None)
    d.component('rules', 50, 250, 225, 86, 'Device rules', sub=['loanRules, fineRules,', 'reservationRules, …'], stereo=None)
    d.component('engine', 305, 250, 225, 86, 'SyncEngine', sub=['control: outbox, push, pull,', 'live updates, conflicts'], stereo=None)
    d.component('store', 50, 400, 480, 72, 'Local store', sub='IndexedDB (Dexie): server rows, shown rows, outbox', stereo=None)
    d.component('sw', 50, 540, 480, 72, 'Service worker', sub='Workbox: app shell cache, Web Push handler', stereo=None)
    d.component('server', 830, 30, 470, 640, 'PLMS Server', sub=['Java 17, Spring Boot – one process that also serves',
                'the built client'], stereo='subsystem', fill=SOFT, back=True, size=14)
    srows = [
        ('web', 'Web (boundary)', 'REST controllers, SyncController, LiveUpdateHub, filters'),
        ('app', 'Application (control)', 'control objects, SyncControl, NotificationCenter, checks'),
        ('dom', 'Domain (entity)', 'entity objects, value objects, business rules'),
        ('inf', 'Infrastructure', 'JDBC repositories, metadata, mail and push gateways'),
    ]
    for i, (k, n, s) in enumerate(srows):
        d.component(k, 860, 120 + i * 135, 400, 72, n, sub=s, stereo='layer')
    B = d.boxes
    d.edge([B['ui'].pt('s', 0.24), B['rules'].pt('n', 0.5)], 'dep', label='checks', lpos=(140, 228))
    d.edge([B['ui'].pt('s', 0.76), B['engine'].pt('n', 0.5)], 'dep', label='enqueue(command)', lpos=(470, 228))
    d.edge([B['engine'].pt('w', 0.5), B['rules'].pt('e', 0.5)], 'dep', label='apply', lpos=(290, 285))
    d.edge([B['engine'].pt('s', 0.5), B['store'].pt('n', 0.76)], 'dep', label='read / write', lpos=(462, 370))
    d.edge([B['ui'].pt('w', 0.6), (36, B['ui'].pt('w', 0.6)[1]), (36, B['store'].pt('w', 0.4)[1]), B['store'].pt('w', 0.4)], 'dep')
    d.label(44, 372, 'reads (live queries)', anchor='start')
    for a, b in [('web', 'app'), ('app', 'dom')]:
        d.edge([B[a].pt('s', 0.5), B[b].pt('n', 0.5)], 'dep')
    d.edge([B['inf'].pt('n', 0.5), B['dom'].pt('s', 0.5)], 'dep')
    d.edge([B['inf'].pt('e', 0.3), (1282, B['inf'].pt('e', 0.3)[1]), (1282, B['app'].pt('e', 0.7)[1]), B['app'].pt('e', 0.7)], 'real')
    d.label(1276, 516, 'implements interfaces', anchor='end', size=11)
    y1, y2 = B['web'].pt('w', 0.35)[1], B['web'].pt('w', 0.8)[1]
    ball1 = d.lollipop(860, y1, -150, 0, 'REST API (JSON over HTTPS)', label_pos='above')
    ball2 = d.lollipop(860, y2, -150, 0, 'live updates (SSE / long polling)', label_pos='below')
    d.socket(560, y1, 129, 0, ball1)
    d.socket(560, y2, 129, 0, ball2)
    ext = [('gb', 'Google Books API', 30, 'HTTPS / JSON'), ('omdb', 'OMDb API', 140, 'HTTPS / JSON'),
           ('smtp', 'SMTP server', 250, 'SMTP'), ('push', 'Web Push service', 360, 'HTTPS')]
    for k, n, y, proto in ext:
        d.component(k, 1400, y, 180, 64, n, stereo='external system', size=12.5)
        d.edge([(1320, y + 32), (1400, y + 32)], 'dep')
        d.label(1326, y + 26, proto, size=10.5, anchor='start')
    d.edge([(860, 291), (845, 291), (845, 561), (860, 561)], 'dep')
    d.label(850, 496, 'uses repositories', size=10.5, anchor='start')
    d.component('db', 1400, 480, 180, 80, 'PostgreSQL 16', sub='cloud database', stereo='database', size=12.5)
    d.edge([B['inf'].pt('e', 0.12), (1320, B['inf'].pt('e', 0.12)[1]), (1320, 62)], 'assoc', dashed=True)
    d.edge([B['inf'].pt('e', 0.8), (1350, B['inf'].pt('e', 0.8)[1]), (1350, 520), (1400, 520)], 'dep')
    d.label(1356, 514, 'JDBC', size=10.5, anchor='start')
    d.edge([B['push'].pt('e', 0.5), (1592, 392), (1592, 712), (290, 712), (290, B['sw'].b)], 'dep',
           label='push message (end-to-end encrypted)', lpos=(900, 707))
    return d



# =====================================================================================================================
@fig('3.02-server-packages')
def server_packages():
    d = Diagram(1520, 790)
    d.pkg('web', 20, 20, 1460, 130, 'web', stereo='layer – boundary objects')
    for i, (n, s) in enumerate([('web', 'REST controllers, ApiExceptionHandler'), ('web.security', 'SecurityConfig, session and header filters'),
                                ('web.sync', 'SyncController, LiveUpdateHub')]):
        d.small_pkg('w' + str(i), 60 + i * 470, 62, 400, n, sub=s)
    d.pkg('app', 20, 190, 1460, 230, 'application', stereo='layer – control objects')
    apps = [('account', 'Accounts and access'), ('selfservice', 'Patron self-service'), ('catalog', 'Catalog'), ('metadata', 'Online metadata'),
            ('patron', 'Patrons'), ('loan', 'Lending'), ('reservation', 'Reservations'), ('fine', 'Fines'),
            ('library', 'Policy and clock'), ('notification', 'Notifications'), ('mail', 'Mail interface'), ('list', 'Custom lists'),
            ('progress', 'Progress tracking'), ('data', 'Backup, import, export'), ('sync', 'Synchronisation')]
    for i, (n, s) in enumerate(apps):
        r, c = divmod(i, 8)
        d.small_pkg('a_' + n, 45 + c * 179, 232 + r * 86, 165, n, sub=s, fill='#eef7ee' if n == 'sync' else 'white')
    d.pkg('dom', 20, 460, 1460, 150, 'domain', stereo='layer – entity objects and business rules')
    doms = [('account', 'UserAccount, UserSession'), ('catalog', 'MediaItem, Copy'), ('patron', 'Patron'), ('loan', 'Loan, LoanRules'),
            ('reservation', 'Reservation'), ('fine', 'Fine, Payment'), ('library', 'LibraryPolicy'), ('notification', 'Notification'),
            ('list', 'CustomList'), ('progress', 'Progress')]
    for i, (n, s) in enumerate(doms):
        d.small_pkg('d_' + n, 40 + i * 144, 502, 132, n, sub=s)
    d.text(40, 592, 'DomainException, ErrorCode – rule violations as exceptions (NFR-17)', size=11.5, color=GREY)
    d.pkg('inf', 20, 650, 1460, 125, 'infrastructure', stereo='layer – persistence and gateways')
    infs = [('persistence', 'JDBC repositories'), ('metadata', 'GoogleBooks-, OmdbGateway'), ('mail', 'SmtpMailGateway'), ('push', 'WebPushGateway'),
            ('security', 'SecretTokens'), ('config', 'scheduled tasks'), ('system', 'DatabaseStatusProbe')]
    for i, (n, s) in enumerate(infs):
        d.small_pkg('i_' + n, 60 + i * 203, 692, 185, n, sub=s)
    # layer dependencies
    d.edge([(750, 150), (750, 190)], 'dep', label='«use»', lpos=(790, 176))
    d.edge([(750, 420), (750, 460)], 'dep', label='«use»', lpos=(790, 446))
    d.edge([(750, 650), (750, 610)], 'dep', label='«use»', lpos=(790, 636))
    d.edge([(1480, 712), (1500, 712), (1500, 300), (1480, 300)], 'real')
    d.label(1470, 636, 'implements the gateway interfaces of application', anchor='end', size=12)
    d.edge([(20, 300), (8, 300), (8, 712), (20, 712)], 'dep')
    d.label(30, 636, '«use» repositories', anchor='start')
    d.note(1300, 322, 172, ['every package registers', 'its CommandHandler and', 'ChangeSource in sync'], size=10.5, h=58)
    return d


@fig('3.03-client-packages')
def client_packages():
    d = Diagram(1500, 670)
    d.pkg('ui', 20, 20, 1460, 170, 'boundary – screens', stereo='layer')
    for i, (n, s) in enumerate([('app', 'AppLayout, routes, navigation'), ('pages', 'one folder per main view'),
                                ('pages/patron', 'patron self-service screens'), ('components', 'CameraScanner, NotificationBell, …'),
                                ('sync (UI)', 'ConflictDialog, SyncStatusBar')]):
        d.small_pkg('u' + str(i), 45 + i * 287, 70, 260, n, sub=s)
    d.text(45, 172, 'Mantine components; every screen reads the local store through the hooks of its module', size=11.5, color=GREY)
    d.pkg('mod', 20, 230, 1460, 200, 'feature modules – device control objects, rules and queries', stereo='layer')
    mods = [('catalog', 'search, duplicates, rules'), ('patrons', 'patronRules, usePatrons'), ('loans', 'loanRules, useLoans'),
            ('reservations', 'reservationRules'), ('fines', 'fineRules, useFines'), ('lists', 'listRules, suggestions'),
            ('progress', 'progressRules'), ('reports', 'inventory, reports'), ('notifications', 'useNotifications, push'),
            ('library', 'policyRules')]
    for i, (n, s) in enumerate(mods):
        r, c = divmod(i, 5)
        d.small_pkg('m_' + n, 45 + c * 287, 272 + r * 76, 260, n, sub=s)
    d.pkg('core', 20, 470, 1100, 180, 'core services', stereo='layer')
    for i, (n, s) in enumerate([('sync', 'SyncEngine, PlmsDatabase, commands'), ('auth', 'AuthContext, device, RequireAuth'),
                                ('lib', 'api, http, clock, format'), ('hooks', 'useOnlineStatus, useToday')]):
        d.small_pkg('c' + str(i), 45 + i * 265, 520, 240, n, sub=s)
    d.text(45, 632, 'the device rules mirror the Java rules and are checked with the same test vectors (rules/*.json)', size=11.5, color=GREY)
    d.pkg('ext', 1180, 470, 300, 180, 'third-party libraries', stereo='library')
    for i, n in enumerate(['React 19, React Router', 'Mantine UI', 'Dexie (IndexedDB)', 'Workbox, ZXing']):
        d.text(1200, 525 + i * 30, '▸ ' + n, size=12.5)
    d.edge([(750, 190), (750, 230)], 'dep', label='«use»', lpos=(790, 216))
    d.edge([(560, 430), (560, 470)], 'dep', label='«use»', lpos=(600, 456))
    d.edge([(1120, 560), (1180, 560)], 'dep')
    d.edge([(1330, 430), (1330, 470)], 'dep', label='«use»', lpos=(1370, 456))
    return d


if __name__ == '__main__':
    names = sys.argv[1:] or list(FIGS)
    for n in names:
        for k, f in FIGS.items():
            if k.startswith(n):
                out = f().render(os.path.join(OUT, f'fig-{k}.png'))
                print(out)
