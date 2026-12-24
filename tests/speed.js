/* Times how fast the game draws on this computer, in Edge or Chrome, without showing a window.
   node tests/speed.js [width] [height] [pixel ratio]
   It needs Node 22 or newer. Set BROWSER to the path of another Chromium browser to use that one. */
const { spawn } = require('child_process'),
  fs = require('fs'),
  os = require('os'),
  path = require('path'),
  { pathToFileURL } = require('url');

const [width = 1920, height = 1080, ratio = 1] = process.argv.slice(2).map(Number),
  root = path.resolve(__dirname, '..'),
  wait = ms => new Promise(done => setTimeout(done, ms));

const browser = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(p => p && fs.existsSync(p));

/* Islands that have been lived on for a few years, so there are people, houses and fields to draw. */
function livedIn(years) {
  for (const f of ['world', 'life', 'people', 'sea', 'hands', 'story', 'adopt']) require(`../src/sim/${f}.js`);
  const { Sim, YEAR } = globalThis.TB,
    s = new Sim(1),
    turn = require('./player.js')(s, 'teach');
  while (s.t < years * YEAR) {
    s.step();
    s.events.length = 0;
    turn();
  }
  // typed arrays do not survive JSON, so they travel as text
  return JSON.stringify(s.save(), (k, v) =>
    ArrayBuffer.isView(v)
      ? { as: v.constructor.name, b64: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64') }
      : v,
  );
}

/* Everything below runs inside the game's page. */
async function load(text) {
  const until = async test => {
    for (let i = 0; i < 600 && !test(); i++) await new Promise(done => setTimeout(done, 100));
    if (!test()) throw new Error(document.querySelector('#load').textContent || 'the game did not start');
  };
  await until(() => window.TB && TB.game && TB.game.loaded && TB.game.S.villages.length);
  const took = performance.now() / 1000;
  const data = JSON.parse(text, (k, v) =>
    v && v.b64 !== undefined ? new window[v.as](Uint8Array.from(atob(v.b64), c => c.charCodeAt(0)).buffer) : v,
  );
  TB.game.info = null;
  TB.game.S.villages = [];
  TB.game.link.post({ k: 'load', data });
  await until(() => TB.game.info && TB.game.loaded && TB.game.S.villages.length);
  TB.game.start(false);
  return took;
}

async function measure(seconds) {
  const G = TB.game,
    view = G.view,
    gfx = view.gfx,
    v = G.S.villages[0],
    setTier = view.setTier.bind(view),
    draw = view.frame.bind(view),
    rest = s => new Promise(done => setTimeout(done, s * 1000)),
    frame = () => new Promise(done => requestAnimationFrame(done));
  let busy = 0;
  view.frame = (...a) => {
    const t = performance.now();
    draw(...a);
    busy += performance.now() - t;
  };
  // time every frame for a while, and give the middle, the slowest one in twenty, and the work done by the page itself
  const time = async s => {
    const list = [];
    let last = performance.now(),
      on = true;
    busy = 0;
    const tick = () => {
      const t = performance.now();
      list.push(t - last);
      last = t;
      if (on) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await rest(s);
    on = false;
    const n = list.length,
      sum = list.reduce((a, b) => a + b, 0);
    list.sort((a, b) => a - b);
    return { ms: sum / n, slow: list[Math.min(n - 1, Math.floor(n * 0.95))], page: busy / n, frames: n };
  };
  const views = {
    'the whole map': { x: 128, z: 128, dist: 300, pitch: 0.9, yaw: 0.6 },
    'the usual view': { x: v.x, z: v.z, dist: 60, pitch: 0.55, yaw: 0.6 },
    'close to a village': { x: v.x, z: v.z, dist: 20, pitch: 0.4, yaw: 0.6 },
    'rain at night': { x: v.x, z: v.z, dist: 60, pitch: 0.55, yaw: 0.6, night: true },
  };
  const out = { gpu: G.gpu, chosen: gfx.tier, rows: [] };
  view.setTier = () => {};
  for (const tier of ['low', 'medium', 'high']) {
    setTier(tier);
    gfx.fixed = 1;
    for (let i = 0; i < 6; i++) await frame(); // the first ones wait for the graphics driver
    for (const [name, c] of Object.entries(views)) {
      view.set(c);
      view.dayLock = c.night ? 0.02 : 0.42;
      const rain = c.night && setInterval(() => G.cmd('hold', { tool: 'rain', x: v.x, z: v.z, dx: 0, dz: 0 }), 100);
      await rest(1.5);
      out.rows.push({ tier, name, size: `${gfx.w} x ${gfx.h}`, ...(await time(seconds)) });
      clearInterval(rain);
    }
  }
  // and now as it is played: the game picks the setting and the size of the picture by itself
  view.setTier = setTier;
  view.dayLock = undefined;
  setTier(out.chosen);
  gfx.fixed = 0;
  view.set(views['the usual view']);
  await rest(16);
  out.auto = { tier: gfx.tier, scale: gfx.scale, size: `${gfx.w} x ${gfx.h}`, ...(await time(seconds)) };
  return out;
}

(async () => {
  if (!browser) throw new Error('No Edge or Chrome found. Set BROWSER to the path of one.');
  if (!globalThis.WebSocket) throw new Error('This test needs Node 22 or newer.');
  console.log('Playing the first five years, so that there is something to look at ...');
  const save = livedIn(5),
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'tidebound-speed-')),
    app = spawn(
      browser,
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${home}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--mute-audio',
        '--ignore-gpu-blocklist',
        '--disable-gpu-vsync', // draw as fast as it can, instead of waiting for the screen
        '--disable-frame-rate-limit',
        ...(process.env.BROWSER_ARGS || '').split(' ').filter(Boolean),
        'about:blank',
      ],
      { stdio: 'ignore' },
    );
  try {
    const file = path.join(home, 'DevToolsActivePort');
    for (let i = 0; i < 150 && !fs.existsSync(file); i++) await wait(200);
    await wait(300);
    const port = fs.readFileSync(file, 'utf8').split('\n')[0].trim(),
      pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(),
      socket = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl),
      open = new Map();
    await new Promise((done, fail) => ((socket.onopen = done), (socket.onerror = fail)));
    socket.onmessage = e => {
      const m = JSON.parse(e.data);
      if (open.has(m.id)) open.get(m.id)(m);
      open.delete(m.id);
    };
    let id = 0;
    const send = (method, params) =>
      new Promise(done => {
        open.set(++id, done);
        socket.send(JSON.stringify({ id, method, params }));
      });
    const run = async (f, arg) => {
      const m = await send('Runtime.evaluate', {
          expression: `(${f})(${JSON.stringify(arg)})`,
          awaitPromise: true,
          returnByValue: true,
        }),
        bad = m.error || m.result.exceptionDetails;
      if (bad) throw new Error((bad.exception && bad.exception.description) || bad.message || bad.text);
      return m.result.result.value;
    };
    await send('Emulation.setDeviceMetricsOverride', {
      width: Math.round(width / ratio),
      height: Math.round(height / ratio),
      deviceScaleFactor: ratio,
      mobile: false,
    });
    await send('Page.navigate', { url: `${pathToFileURL(path.join(root, 'index.html'))}?seed=1` });
    await wait(1500);
    const took = await run(load, save);
    await wait(3000);
    console.log('Timing each view ...');
    const r = await run(measure, 3),
      a = r.auto,
      line = (...c) => console.log(c.map((x, i) => (i < 3 ? String(x).padEnd([9, 21, 14][i]) : String(x).padStart(15))).join('')),
      ms = x => `${x.toFixed(1)} ms`,
      rate = q => Math.round(1000 / q.ms);
    console.log(`\n${r.gpu || 'Unknown graphics'}\nReady to play ${took.toFixed(1)} seconds after opening the page.\n`);
    line('setting', 'view', 'picture', 'frames/second', 'one frame', 'slowest 5%', "page's share");
    for (const q of r.rows) line(q.tier, q.name, q.size, rate(q), ms(q.ms), ms(q.slow), ms(q.page));
    console.log(
      `\nAs played, on Automatic: "${a.tier}" at ${a.size}, ${rate(a)} frames a second, slowest 5% ${ms(a.slow)}. ` +
        `The picture is at ${Math.round(a.scale * 100)}% of the size that setting allows.`,
    );
    socket.close();
  } finally {
    app.kill();
    await wait(800);
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
})().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
