# Tidebound

You are the weather over a small group of islands. You can't speak to the people who live there, but they read meaning into everything you do, and they teach it to their children. The sea is not going to stay where it is.

The story has three chapters and several endings, and takes about 20 island years.

![A village on a sandy bay, with forest and rock behind it and gulls over shallow teal water](docs/islands.jpg)

## Play it

**[vlmd99.github.io/tidebound](https://vlmd99.github.io/tidebound/)** always has the newest version. Every push to `main` is online a minute or two later (see `.github/workflows/pages.yml`).

## Run it yourself

Open `index.html` in a browser, or run `npm start` (needs Node.js). There is no build step. three.js 0.160 and the fonts load from the web, so you need to be online.

- Add `?seed=42` to the address to pick a set of islands. This starts a new game.
- The game saves by itself in your browser. When you start new islands, the ones you leave are kept, and the menu has a button to go back to them. A save from the previous version carries on: the old island becomes the home island of the new map.
- If it runs slowly, choose a lower picture setting in the menu. On Automatic it adjusts itself.

## Where things are

| Folder or file | What it holds |
| --- | --- |
| `src/sim/` | The world. No graphics, so it also runs in Node, and in the browser it runs in a worker. |
| `src/sim/world.js` | Making the islands, wind, rain, rivers, the sea, erosion, plants, fire and the volcano |
| `src/sim/life.js` | Deer and foxes, which evolve |
| `src/sim/people.js` | People and villages: beliefs, work, building, crafts, moving house |
| `src/sim/sea.js` | Boats, exploring, the five bells and the Sleeper |
| `src/sim/hands.js` | Your tools, what they cost, and the discoveries |
| `src/sim/story.js` | The clock, the three chapters, their goals and the endings |
| `src/sim/adopt.js` | Brings in a save from the previous version |
| `src/sim/host.js` | Runs the world in the worker and sends what happened to the page |
| `src/view/` | Everything you see, drawn with three.js. It never changes the world. |
| `src/ui/` | Tools, panels, map, tutorial, scenes and saving |
| `src/sound.js` | All the sound, made on the spot. There are no recordings. |
| `tests/` | A simple player that plays the game without graphics, and a speed test |

## How the world fits together

- **Air:** wind bends round mountains, carries heat and cloud, and drops rain where it rises.
- **Water:** rain soaks in, creeps downhill, comes back as springs and carves the land. The sea follows the story.
- **Plants:** trees and grass respond to moisture, salt, soil and temperature. Seeds and fire travel on the wind.
- **People:** each person credits or blames whatever they were doing when a sign appeared (`sign()` in `src/sim/people.js`). Talking spreads beliefs, children inherit them, and beliefs change what people do and where they settle.
- **Crafts:** hardship teaches. Floods teach stilts, hunger teaches granaries, cold teaches hearths, fishing teaches boats.
- **The Sleeper:** it teaches people too, with signs of its own.

## Check the balance

`npm test` compares islands nobody touches with ones a simple player looks after. The first should lose most of their people to the Great Tide, and the second should keep nearly all of them. It takes about two minutes.

`npm run story` plays all three chapters three times, trying for a different ending each time. It takes about five minutes.

## Check the speed

`npm run speed` opens the game in Edge or Chrome without showing a window, and times how fast it draws at each picture setting. It takes about two minutes and needs Node.js 22 or newer.

## Easy things to change

- `YEAR`, `GREAT` (how high the first tide comes) and `N` (map size) are at the top of `src/sim/world.js`.
- Tool costs are in `TOOLS` in `src/sim/hands.js`.
- Goals, what they need and what they unlock are in `src/sim/story.js`.
- Picture settings are in `TIERS` in `src/view/gfx.js`.
