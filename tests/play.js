/* Plays the game without graphics and reports how it went.
   node tests/play.js [idle|teach|ring|sail|stand] [island numbers, comma separated]
   idle:   nobody touches the islands. Most people should be lost to the Great Tide.
   teach:  a simple player gets through the first chapter. Nearly everybody should live.
   ring, sail, stand:  the same player goes through all three chapters and tries for one of the endings. */
for (const f of ['world', 'life', 'people', 'sea', 'hands', 'story', 'adopt']) require(`../src/sim/${f}.js`);
const { Sim, YEAR } = globalThis.TB,
  player = require('./player.js');
const aim = process.argv[2] || 'teach',
  seeds = (process.argv[3] || '1').split(',').map(Number),
  whole = !['idle', 'teach'].includes(aim);

let failed = 0;
for (const seed of seeds) {
  const s = new Sim(seed),
    turn = aim === 'idle' ? () => {} : player(s, aim),
    began = Date.now();
  let before = 0;
  while (s.story.ending === 'none' && s.t < (whole ? 22 : 9.02) * YEAR) {
    s.step();
    s.events.length = 0;
    turn();
    if (s.t < 8.05 * YEAR) before = Math.max(before, s.people.length);
    if (s.t % 500 === 0 && (s.H.some(h => !isFinite(h)) || s.people.some(p => !isFinite(p.x + p.z + p.hp))))
      throw new Error(`island ${seed} broke at tick ${s.t}`);
  }
  // a saved game has to come back exactly as it was
  const copy = Sim.load(structuredClone(s.save()));
  const same =
    copy.t === s.t &&
    copy.people.length === s.people.length &&
    copy.story.ch === s.story.ch &&
    copy.villages.length === s.villages.length;
  const years = (s.t / YEAR).toFixed(1),
    pace = ((Date.now() - began) / s.t).toFixed(1),
    n = s.people.length;
  if (
    !same ||
    (aim === 'idle' && n > before * 0.75) ||
    (aim === 'teach' && n < before * 0.75) ||
    (whole && !['ring', 'sail', 'stand'].includes(s.story.ending))
  )
    failed++;
  console.log(
    `${aim}, island ${seed}: ` +
      (whole
        ? `ended with "${s.story.ending}" in year ${years}, ${n} people on the islands and ${s.story.sailed || 0} sailed away`
        : `${before} people before the Great Tide, ${n} after it`) +
      `. ${s.stats.answered} prayers answered, ${s.story.done.length} goals reached, ${pace} ms a tick.${same ? '' : ' THE SAVED GAME DIFFERS.'}`,
  );
}
process.exitCode = failed ? 1 : 0;
