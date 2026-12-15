/* Become a Hacker - game data (targets, upgrades, minigame vocabulary) */
(function (root) {
  'use strict';

  var VERSION = '1.0.0';

  var CATEGORIES = [
    { id: 'pc', name: 'PC', hint: 'Raw power. Each level also changes your room.' },
    { id: 'net', name: 'Internet', hint: 'Faster, safer links to every target.' },
    { id: 'stealth', name: 'Stealth', hint: 'Tools that keep the trace low.' }
  ];

  /* costs[i] is the price to go from level i to level i + 1 */
  var UPGRADES = {
    cpu: {
      id: 'cpu', cat: 'pc', name: 'CPU', unit: 'Lv', max: 3, costs: [140, 620, 1900],
      blurb: 'Faster number crunching. Every job pays a bit more.',
      effect: function (l) { return '+' + (8 * l) + '% job payout'; }
    },
    ram: {
      id: 'ram', cat: 'pc', name: 'RAM', unit: 'Lv', max: 3, costs: [240, 880, 2400],
      blurb: 'More memory keeps the session calm and hides your trail.',
      effect: function (l) { return '-' + (4 * l) + '% trace speed'; }
    },
    gpu: {
      id: 'gpu', cat: 'pc', name: 'GPU', unit: 'Lv', max: 3, costs: [300, 980, 2800],
      blurb: 'A strong card draws clean overlays for timed locks.',
      effect: function (l) { return '+' + (12 * l) + '% password time' + (l >= 2 ? ' and a firewall hint' : ''); }
    },
    ssd: {
      id: 'ssd', cat: 'pc', name: 'SSD', unit: 'Lv', max: 3, costs: [110, 680, 1900],
      blurb: 'Fast storage slows the Data Dump stream so you can read it.',
      effect: function (l) { return 'Data Dump scroll -' + (16 * l) + '%'; }
    },
    speed: {
      id: 'speed', cat: 'net', name: 'Internet Speed', unit: 'Tier', max: 5, costs: [140, 400, 980, 2300, 4800],
      blurb: 'A faster line shrinks the time the scanner needs to find you.',
      effect: function (l) { return '-' + (7 * l) + '% trace speed, +' + (6 * l) + 's job time'; }
    },
    proxy: {
      id: 'proxy', cat: 'net', name: 'Proxy', unit: '', max: 1, costs: [620],
      blurb: 'Bounce traffic through a rented relay. Less heat on every job.',
      effect: function () { return '-4 starting trace, -40% heat gain'; }
    },
    vpn: {
      id: 'vpn', cat: 'net', name: 'VPN', unit: '', max: 1, costs: [1700],
      blurb: 'A private tunnel for serious jobs. Big targets ask for it.',
      effect: function () { return '-10% trace speed, -12% mistake trace'; }
    },
    tunnel: {
      id: 'tunnel', cat: 'net', name: 'Tunnel', unit: '', max: 1, costs: [1350],
      blurb: 'One panic button per job. Cut the link for a moment.',
      effect: function () { return 'Press T: -30 trace and 6s trace freeze (once per job)'; }
    },
    encryptor: {
      id: 'encryptor', cat: 'stealth', name: 'Encryptor', unit: '', max: 1, costs: [480],
      blurb: 'Scrambles your packets so the trace crawls.',
      effect: function () { return '-20% trace speed'; }
    },
    ghost: {
      id: 'ghost', cat: 'stealth', name: 'Ghost', unit: '', max: 1, costs: [1150],
      blurb: 'Masks your start point and cools you down faster after a job.',
      effect: function () { return '-8 starting trace, heat cools 2x faster'; }
    },
    icebreaker: {
      id: 'icebreaker', cat: 'stealth', name: 'ICE Breaker', unit: '', max: 1, costs: [780],
      blurb: 'A firewall toolkit. One wrong pick is forgiven.',
      effect: function () { return 'Firewall: +1 packet, first wrong pick is free'; }
    },
    scrambler: {
      id: 'scrambler', cat: 'stealth', name: 'Signal Scrambler', unit: '', max: 1, costs: [1500],
      blurb: 'Noise on the line makes every mistake hurt less.',
      effect: function () { return '-30% trace from mistakes'; }
    },
    autoinject: {
      id: 'autoinject', cat: 'stealth', name: 'Auto-Inject', unit: '', max: 1, costs: [2500],
      blurb: 'A script that watches your back and types half the code.',
      effect: function () { return 'First mistake per job is free, half of each password is pre-filled'; }
    }
  };

  var UPGRADE_ORDER = ['cpu', 'ram', 'gpu', 'ssd', 'speed', 'proxy', 'vpn', 'tunnel', 'encryptor', 'ghost', 'icebreaker', 'scrambler', 'autoinject'];
  var PC_IDS = ['cpu', 'ram', 'gpu', 'ssd'];
  var ALL_MAXED = { ALL: 1 };

  var LOCK_NAMES = {
    port: 'PORT SCAN',
    password: 'PASSWORD CRACK',
    firewall: 'FIREWALL BYPASS',
    trace: 'TRACE RACE',
    dump: 'DATA DUMP'
  };

  var TARGETS = [
    {
      id: 'wifi', name: "Neighbor's Wi-Fi", host: 'wifi.nextdoor', pay: 120, sec: 1,
      locks: ['port'], req: {},
      flavor: 'The router next door. Weak signal. Weak lock.',
      report: 'Scanner: one open port guards the admin page. Scan an open port to get in.'
    },
    {
      id: 'arcade', name: 'Arcade Prize Server', host: 'prize.arcade', pay: 260, sec: 1,
      locks: ['password'], req: { ssd: 1 },
      flavor: 'Free plushies for everyone? The claw machine disagrees.',
      report: 'Scanner: the prize counter asks for a short code. Type it before the letter timer ends.'
    },
    {
      id: 'cafe', name: 'Corner Café POS', host: 'pos.cafe', pay: 350, sec: 1,
      locks: ['port', 'password'], req: { speed: 1 },
      flavor: 'The till by the window. It still runs default settings.',
      report: 'Scanner: one weak port, then a short code. Two quick locks.'
    },
    {
      id: 'gym', name: 'Gym Membership Server', host: 'members.gym', pay: 800, sec: 2,
      locks: ['password', 'firewall'], req: { ram: 1 },
      flavor: 'Cancel every membership? No. Just the founder\'s free pass.',
      report: 'Scanner: a code lock, then a firewall grid. Send packets to weak nodes only.'
    },
    {
      id: 'motel', name: 'Motel Wi-Fi Hub', host: 'hub.motel', pay: 1500, sec: 2,
      locks: ['port', 'dump'], req: { ssd: 2 },
      flavor: 'Every room shares one router. Every guest shares one secret.',
      report: 'Scanner: an open port, then a file stream. Dump LOOT. Skip JUNK and TRAP.'
    },
    {
      id: 'news', name: 'Local News CMS', host: 'cms.news', pay: 1800, sec: 2,
      locks: ['firewall', 'dump'], req: { cpu: 1, gpu: 1, ssd: 2 },
      flavor: 'Tomorrow\'s headline is already written. You just edit the draft.',
      report: 'Scanner: firewall grid, then a file stream. Watch your packet count.'
    },
    {
      id: 'courier', name: 'Courier Dispatch Net', host: 'dispatch.courier', pay: 3200, sec: 3,
      locks: ['port', 'password', 'firewall'], req: { ram: 2, icebreaker: 1 },
      flavor: 'Every parcel has a route. Every route has a weak link.',
      report: 'Scanner: port, code, firewall. Three locks. Keep the trace under 100%.'
    },
    {
      id: 'clinic', name: 'Clinic Records Vault', host: 'vault.clinic', pay: 4200, sec: 3,
      locks: ['port', 'firewall', 'dump'], req: { ram: 2, proxy: 1, encryptor: 1 },
      flavor: 'Records that should have stayed private. Now they pay rent.',
      report: 'Scanner: open ports found. A firewall blocks the way to the vault. Then dump the loot.'
    },
    {
      id: 'harbor', name: 'Harbor Port Manifest', host: 'manifest.harbor', pay: 6500, sec: 3,
      locks: ['password', 'firewall', 'trace'], req: { gpu: 2, cpu: 2 },
      flavor: 'Ten thousand containers. One manifest nobody wants checked.',
      report: 'Scanner: code, firewall, then a Trace Race. In a race, type the phrase and press Enter.'
    },
    {
      id: 'bank', name: 'Regional Bank Node', host: 'node.regionalbank', pay: 9500, sec: 4,
      locks: ['password', 'firewall', 'trace'], req: { speed: 3, ram: 3, vpn: 1 },
      flavor: 'A regional bank. A very regional firewall. Your biggest payday yet.',
      report: 'Scanner: strong code, firewall grid, Trace Race. Use your tunnel if the bar climbs.'
    },
    {
      id: 'orbital', name: 'Orbital Weather Array', host: 'wx.orbital', pay: 13000, sec: 4,
      locks: ['port', 'dump', 'firewall', 'trace'], req: { speed: 4, gpu: 3, scrambler: 1 },
      flavor: 'Control the forecast, control the harvest. Four locks stand in your way.',
      report: 'Scanner: port, file stream, firewall, Trace Race. A long job. Pace your packets.'
    },
    {
      id: 'traffic', name: 'City Traffic Control', host: 'grid.citytraffic', pay: 21000, sec: 4,
      locks: ['port', 'trace', 'dump'], req: { speed: 4, vpn: 1, tunnel: 1, ghost: 1 },
      flavor: 'Green wave for every light in town. Or total gridlock. Your call.',
      report: 'Scanner: port, Trace Race, file stream. The city watches its own wires.'
    },
    {
      id: 'grid', name: 'National Power Grid', host: 'core.powergrid', pay: 55000, sec: 5,
      locks: ['port', 'password', 'firewall', 'trace', 'dump'], req: ALL_MAXED,
      flavor: 'The big one. Every lock, every tool, one night to switch the whole country on or off.',
      report: 'Scanner: all five locks, chained. Max gear needed. This is the endgame.'
    }
  ];

  var PORT_POOL = [
    { p: 21, s: 'ftp' }, { p: 22, s: 'ssh' }, { p: 23, s: 'telnet' }, { p: 25, s: 'smtp' },
    { p: 53, s: 'dns' }, { p: 80, s: 'http' }, { p: 110, s: 'pop3' }, { p: 143, s: 'imap' },
    { p: 389, s: 'ldap' }, { p: 443, s: 'https' }, { p: 445, s: 'smb' }, { p: 587, s: 'mail' },
    { p: 636, s: 'ldaps' }, { p: 993, s: 'imaps' }, { p: 1080, s: 'socks' }, { p: 1433, s: 'mssql' },
    { p: 1883, s: 'mqtt' }, { p: 3306, s: 'mysql' }, { p: 3389, s: 'rdp' }, { p: 4444, s: 'agent' },
    { p: 5000, s: 'upnp' }, { p: 5432, s: 'pgsql' }, { p: 5900, s: 'vnc' }, { p: 6379, s: 'redis' },
    { p: 7001, s: 'weblogic' }, { p: 8000, s: 'http-alt' }, { p: 8080, s: 'http-proxy' }, { p: 8443, s: 'https-alt' },
    { p: 9000, s: 'php-fpm' }, { p: 9090, s: 'ws' }, { p: 11211, s: 'memcache' }, { p: 27017, s: 'mongo' }
  ];

  var PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRTUVWXY23456789';

  var PHRASES = [
    'cut the link now',
    'ghost in the wire',
    'drop the packet',
    'kill the trace',
    'burn the bridge',
    'zero out the log',
    'pull the plug fast',
    'cold exit now',
    'slide out quiet',
    'wipe the trail',
    'lock the door behind you',
    'vanish in plain sight',
    'leave no trace behind',
    'close the tunnel now'
  ];

  var FILES = {
    LOOT: ['payroll_q4.xlsx', 'vault_keys.dat', 'client_list.csv', 'admin_hashes.db', 'ledger_2026.pdf', 'source_code.zip', 'patient_records.sql', 'camera_feeds.mov', 'salary_bands.xls', 'board_notes.docx', 'master_keys.pem', 'deed_archive.tar'],
    JUNK: ['readme.txt', 'thumbs.db', 'cat_photo_3.jpg', 'old_log_99.log', 'cache_tmp.bin', 'todo_list.md', 'sample_1.txt', 'desktop.ini', 'meme_lol.png', 'printer_driver.exe'],
    TRAP: ['passwords.txt', 'DO_NOT_OPEN.exe', 'free_money.pdf', 'click_here.lnk', 'honeypot.key', 'admin_login.html', 'invoice_overdue.doc', 'tracker_pixel.dat']
  };

  var TIERS = [
    { tag: 'TIER 0 · START', sub: 'Old beige CRT. One weak green glow. Bare walls.' },
    { tag: 'TIER 1 · UPGRADED', sub: 'Flat screen, laptop, warm lamp, a rug and a real bed.' },
    { tag: 'TIER 2 · MAXED', sub: 'Three screens, server rack, neon strips, glass tower, big bed, plant.' }
  ];

  var DATA = {
    VERSION: VERSION,
    CATEGORIES: CATEGORIES,
    UPGRADES: UPGRADES,
    UPGRADE_ORDER: UPGRADE_ORDER,
    PC_IDS: PC_IDS,
    LOCK_NAMES: LOCK_NAMES,
    TARGETS: TARGETS,
    PORT_POOL: PORT_POOL,
    PASSWORD_CHARS: PASSWORD_CHARS,
    PHRASES: PHRASES,
    FILES: FILES,
    TIERS: TIERS
  };

  root.GAME_DATA = DATA;
  if (typeof module !== 'undefined' && module.exports) { module.exports = DATA; }
})(typeof window !== 'undefined' ? window : globalThis);
