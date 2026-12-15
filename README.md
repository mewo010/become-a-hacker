# Become a Hacker

A free browser game. You start with $0 and an old beige CRT in a bare room. Pick a job, crack the locks in a terminal, get paid, buy better gear, and watch your room turn into a neon hacker den. The last job is the **National Power Grid** ($55,000, security 5, all five locks chained).

No install, no login, no backend, no ads. Everything runs in your browser and saves to `localStorage`.

**Play now:** https://mewo010.github.io/become-a-hacker/

## How to play

1. **Job Board** – pick a target. Each card shows the pay, security level, locks, a scanner report and the gear you need. Locked jobs tell you what to buy.
2. **Terminal** – the job opens a terminal. Solve 1–5 locks in a row while the trace bar rises. Finish every lock before the trace hits 100% or the timer runs out.
3. **Get paid** – a win pays money. A first clear pays in full, a repeat pays 35%. A failure costs a small fine and adds heat.
4. **Upgrade Shop** – spend money on **PC** (CPU, RAM, GPU, SSD), **Internet** (Speed tiers 1–5, Proxy, VPN, Tunnel) and **Stealth** (Encryptor, Ghost, ICE Breaker, Signal Scrambler, Auto-Inject). The 3D room changes at once: new parts appear, and your PC upgrades move the room from tier 0 to tier 1 to tier 2.
5. **Bigger jobs** – better gear unlocks jobs that pay more, up to the National Power Grid.

### The five locks

| Lock | What to do | Safe command |
| --- | --- | --- |
| Port Scan | Find the open ports (they glow green). | `scan <port>` or tap a port |
| Password Crack | Type the highlighted code letter by letter before each letter timer ends. | type the letters, or tap the keys |
| Firewall Bypass | Send packets to weak nodes only. You have a limited number of packets. | `send <node>` or tap a node |
| Trace Race | The trace bar fills fast. Type the phrase exactly and press Enter. | type the phrase |
| Data Dump | Files scroll past. Dump `LOOT`, skip `JUNK` and `TRAP`. | `dump` / `skip`, or tap the buttons |

### Trace and heat

- The trace bar runs from 0% to 100%. It rises by itself during a job, faster on harder targets, and jumps when you make a mistake. At 100% the connection drops and the job fails.
- **Heat** stays between jobs. Every 10% of heat adds about 3% to the trace you start the next job with. Heat cools on its own while you wait, or you can pay for **Cool Down** in the hub or in the shop (Stealth tab).
- **Tunnel** (shop, Internet tab): once per job, press **T** or the tunnel button to cut 30% trace and freeze the trace for 6 seconds.

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Run a command | Type, then **Enter** | Tap the line, then **RUN COMMAND** |
| Command history | **↑** / **↓** | – |
| Autocomplete a command | **Tab** | tap a command button |
| Abort the job | **Esc** | **ABORT JOB** button |
| Emergency tunnel | **T** (when the command line is empty) | **USE TUNNEL** button |
| Minigames | type, or click | every minigame has big tap buttons |

Other commands you can type in the terminal: `help`, `status`, `clear`.

## Run it locally

There is no build step. The game is plain HTML, CSS and JavaScript, and Three.js r128 is vendored in `vendor/three.min.js`.

```bash
# any static file server works, for example:
python3 -m http.server 3000
# then open http://localhost:3000/
```

Opening `index.html` straight from disk also works in most browsers.

## Checks

```bash
node --check js/app.js && node --check js/engine.js && node --check js/room3d.js && node --check js/data.js && node --check js/audio.js
node tests/balance.mjs   # proves all 13 jobs can be cleared from $0 without deadlock
```

`tests/e2e.js` is a browser script that resets progress and plays all 13 jobs from $0 to the win screen through the normal game flow. Run it from the browser console on the game page:

```js
const s = document.createElement('script');
s.src = 'tests/e2e.js';
s.onload = () => window.__runE2E().then(console.log);
document.body.appendChild(s);
```

## Project layout

```
index.html               all screens (hub, job board, terminal, shop, overlays)
css/style.css            look, glow, scanlines, responsive layout
js/data.js               targets, upgrades, minigame vocabulary
js/audio.js              WebAudio sound effects (no audio files)
js/room3d.js             Three.js r128 cutaway room, three tiers, upgrade props, dust, flicker
js/engine.js             job engine: terminal, commands, trace, heat, the five minigames
js/app.js                state, save/load, screens, shop, overlays
vendor/three.min.js      Three.js r128 (local copy, no CDN at runtime)
tests/                   balance check and browser end-to-end script
.github/workflows/       GitHub Actions workflows (Pages deploy, Three.js vendoring)
```

## Save data

Progress is stored in `localStorage` under `become-a-hacker-save-v1`: money, upgrades, heat, cleared jobs, best times, total earned, sound setting and the win flag. **RESET** in the top bar clears it after you confirm.

## Credits

- Room mockup, palette, materials, screen canvases and camera: the approved `room3d.html` look mockup by the project owner.
- Terminal layout and colours: the approved `mockup.html` look mockup.
- [Three.js](https://threejs.org/) r128 by three.js authors, MIT license.
- Fonts: system monospace fonts (Consolas, DejaVu Sans Mono).
- All art is made from code. All sounds are made with WebAudio. No external assets, no tracking.
