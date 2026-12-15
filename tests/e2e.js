/* Browser end-to-end check. Load it from the page console or tests:
   const s = document.createElement('script'); s.src = '/tests/e2e.js'; s.onload = () => window.__runE2E().then(console.log);
   It resets progress, then plays every target from $0 through the normal game flow. */
window.__e2eRun = function () {
  window.__e2eLog = [];
  window.__e2eDone = false;
  window.__runE2E().then(function (text) { window.__e2eLog = text.split('\n'); window.__e2eDone = true; }, function (err) { window.__e2eLog.push('E2E ERROR: ' + err); window.__e2eDone = true; });
  return 'e2e started';
};
window.__runE2E = async function () {
  const D = window.GAME_DATA, bh = window.__bh, eng = () => bh.engine();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const input = document.getElementById('termInput');
  const log = [];
  window.__e2eLog = log;
  window.__e2eDone = false;
  window.__errs = [];
  window.addEventListener('error', (e) => window.__errs.push(String(e.message)));

  const click = (sel) => {
    const el = document.querySelector(sel);
    if (!el) { log.push('MISSING ' + sel); return false; }
    el.click();
    return true;
  };
  const typeCmd = async (text) => {
    input.value = text;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await sleep(45);
  };
  const typeChars = async (text) => {
    for (const ch of text) {
      input.value = ch;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await sleep(28);
    }
  };
  const lvl = (id) => bh.state().upgrades[id] || 0;
  const unlocked = (t) => t.req.ALL
    ? D.UPGRADE_ORDER.every((id) => lvl(id) >= D.UPGRADES[id].max)
    : Object.keys(t.req).every((id) => lvl(id) >= t.req[id]);

  /* 1. Reset through the UI. */
  click('#btnReset');
  await sleep(80);
  log.push('reset overlay open: ' + !document.getElementById('overlayReset').hidden);
  click('#resetConfirm');
  await sleep(150);
  log.push('after reset: money=' + bh.state().money + ' upgrades=' + JSON.stringify(bh.state().upgrades));

  let totalFails = 0;
  let jobRetries = 0;

  for (const t of D.TARGETS) {
    /* 2. Buy gear for locked targets through the shop UI. */
    if (!unlocked(t)) {
      click('#btnShop');
      await sleep(90);
      const ids = t.req.ALL ? D.UPGRADE_ORDER : Object.keys(t.req);
      for (const id of ids) {
        while (lvl(id) < (t.req.ALL ? D.UPGRADES[id].max : t.req[id])) {
          const tabIndex = D.CATEGORIES.findIndex((c) => c.id === D.UPGRADES[id].cat) + 1;
          click('.tab:nth-child(' + tabIndex + ')');
          await sleep(45);
          const before = lvl(id);
          click('[data-buy="' + id + '"]');
          await sleep(70);
          if (lvl(id) === before) {
            log.push('BUY FAILED ' + id + ' for ' + t.name + ' (money ' + bh.state().money + ')');
            break;
          }
        }
      }
      if (!unlocked(t)) { log.push('STILL LOCKED: ' + t.name + ' missing=' + JSON.stringify(Object.keys(t.req).filter((id) => lvl(id) < (t.req[id] || 9)))); break; }
    }

    /* 3. Play the job (retry at once if the script ever fails). */
    let cleared = false;
    for (let attempt = 0; attempt < 3 && !cleared; attempt++) {
      const first = !bh.state().completed[t.id];
      bh.startJob(t);
      await sleep(130);
      if (!eng().active) { log.push('JOB DID NOT START: ' + t.name + ' screen=' + bh.screen()); break; }
      let tunnelDone = false;
      let guard = 0;
      while (eng().active && guard++ < 800) {
        const lock = eng().curLock;
        if (!lock) { await sleep(25); continue; }
        const type = lock.type;

        /* one deliberate wrong action per lock type to prove trace reacts */
        if (type === 'firewall' && !lock.__wrongDone) {
          lock.__wrongDone = true;
          if (!(lock.ice && lock.freeUsed)) {
            const cells = Array.from(document.querySelectorAll('#mgArea [data-act="send"]')).map((b) => lock.find(b.getAttribute('data-val')));
            const bad = cells.find((c) => !c.weak && c.state === '');
            const t0 = eng().trace;
            await typeCmd('send ' + bad.label);
            await sleep(35);
            log.push((lock.ice ? 'ICE free wrong pick' : 'wrong pick') + ' @' + t.id + ': trace ' + t0.toFixed(1) + ' -> ' + eng().trace.toFixed(1) + ' packets=' + lock.packetsLeft);
            if (!eng().active) break;
            continue;
          }
        }
        if (type === 'trace' && !lock.__wrongDone) {
          lock.__wrongDone = true;
          const t0 = eng().trace;
          await typeCmd('definitely wrong words');
          await sleep(35);
          log.push('trace race wrong @' + t.id + ': trace ' + t0.toFixed(1) + ' -> ' + eng().trace.toFixed(1));
          if (!eng().active) break;
          continue;
        }
        if (type === 'dump' && !lock.__wrongDone) {
          lock.__wrongDone = true;
          const f = lock.cur();
          const t0 = eng().trace;
          const cmd = f.tag === 'LOOT' ? 'skip' : 'dump';
          await typeCmd(cmd);
          await sleep(35);
          log.push('dump ' + cmd + ' ' + f.tag + ' @' + t.id + ': trace ' + t0.toFixed(1) + ' -> ' + eng().trace.toFixed(1) + ' dumped=' + lock.dumped);
          if (!eng().active) break;
          continue;
        }
        if (!tunnelDone && !document.getElementById('btnTunnel').hidden) {
          tunnelDone = true;
          const t0 = eng().trace;
          click('#btnTunnel');
          await sleep(90);
          log.push('tunnel @' + t.id + ': trace ' + t0.toFixed(1) + ' -> ' + eng().trace.toFixed(1) + ' freeze=' + eng().info().tunnelFreeze.toFixed(1) + 's');
          continue;
        }

        if (type === 'port') {
          const cells = Array.from(document.querySelectorAll('#mgArea [data-act="scan"]')).map((b) => lock.find(b.getAttribute('data-val')));
          const open = cells.find((c) => c.open && !c.found);
          if (!open) { await sleep(25); continue; }
          await typeCmd('scan ' + open.label);
        } else if (type === 'password') {
          const rest = lock.code.slice(lock.pos);
          if (!rest.length) { await sleep(25); continue; }
          await typeChars(rest[0]);
        } else if (type === 'firewall') {
          const cells = Array.from(document.querySelectorAll('#mgArea [data-act="send"]')).map((b) => lock.find(b.getAttribute('data-val')));
          const w = cells.find((c) => c.weak && c.state === '');
          if (!w) { await sleep(25); continue; }
          await typeCmd('send ' + w.label);
        } else if (type === 'trace') {
          const phrase = Array.from(document.querySelectorAll('.trace-phrase .tch, .trace-phrase .tspace')).map((e) => e.classList.contains('tspace') ? ' ' : e.textContent).join('');
          await typeCmd(phrase);
        } else if (type === 'dump') {
          const f = lock.cur();
          if (!f) { await sleep(25); continue; }
          await typeCmd(f.tag === 'LOOT' ? 'dump' : 'skip');
        } else {
          await sleep(25);
        }
        await sleep(30);
      }
      await sleep(180);

      const winOpen = !document.getElementById('overlayWin').hidden;
      const failOpen = !document.getElementById('overlayFail').hidden;
      if (winOpen) {
        cleared = true;
        log.push((first ? 'CLEAR ' : 'REPEAT ') + t.name + ': win=yes money=' + bh.state().money + ' title=' + document.getElementById('winTitle').textContent + ' trace=' + eng().trace.toFixed(1) + ' heat=' + bh.state().heat.toFixed(1));
        click('#winContinue');
        await sleep(100);
      } else {
        totalFails++;
        log.push('FAILED ' + t.name + ': failOpen=' + failOpen + ' reason=' + document.getElementById('failReason').textContent + ' fine=' + bh.state().money);
        if (failOpen) {
          click('#failRetry');
          await sleep(150);
          jobRetries++;
        } else break;
      }
    }
  }

  const s = bh.state();
  log.push('DONE: won=' + s.won + ' jobsCleared=' + Object.keys(s.completed).length + '/' + D.TARGETS.length + ' failOverlays=' + totalFails + ' retries=' + jobRetries + ' finalMoney=' + s.money + ' pageErrors=' + JSON.stringify(window.__errs));
  window.__e2eDone = true;
  return log.join('\n');
};
