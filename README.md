# The Shortcut That Slows Everyone Down

An explorable draft about **Braess's paradox**: adding a fast new road can make everyone's trip slower. Follow city delivery drivers through the day a one-minute shortcut opened — and travel times jumped from 65 to 81 minutes.

**Status: DRAFT.** The author must rewrite all copy in their own words and review/edit all code before this can be submitted.

## Stages (playable-post upgrade)

1. **Predict.** Hook: "We built a 1-minute shortcut. Everyone got 16 minutes slower." The open button stays locked until you lock in a prediction.
2. **Open it yourself.** Press the button and watch drivers migrate live as the average ticks 65 → 81. Instant Before/After flip under the map for comparison.
3. **Your city (sandbox).** Design the network: driver count (1000–6000), share dispatched via shortcut, shortcut speed (1–20 min), toll (0–20 min of your time), close/open the road. Buttons: "Let everyone choose freely" (animates to selfish equilibrium) vs "Dispatch for the best average" (animates to system optimum). Challenge: average under 66 with the shortcut open; hunt the optimum (~64.8 at ~10%).
4. **The twist.** One short paragraph + quiz: ripping the shortcut out drops 81 → 65.

## How the model works

- **Two kinds of road segments.**
  - Crowded segments (streets): travel time = flow / 100 minutes, so more drivers means slower.
  - Fixed segments (bridges): a constant 45 minutes no matter what.
  - The shortcut itself: a fixed 1 minute.
- **Shares.** Drivers split into three groups: upper route, lower route, and a zigzag route using the shortcut.
- **Equilibrium.** Found by iterative best response: repeatedly move each group of drivers toward whichever route is currently fastest, until nobody can improve. With the shortcut closed this gives 65 minutes at N = 4000; open, it gives 81 minutes.
- **System optimum.** Found by grid search over possible shares. For 4000 drivers it's about 64.8 minutes — better than the old equilibrium — at roughly 10% shortcut use. Individually rational choices miss it; the sandbox lets you find it.
- **Sandbox levers.** `routeTimes(N,u,l,z,{shortcutMin,tollMin})`: shortcut speed and a toll counted in minutes of driver time both add to the zigzag route; equilibrium/optimum respect them. Defaults (1, 0) reproduce 65/81/64.8 exactly.

## Simplifications

- One origin and one destination; nobody rides partway.
- All drivers are identical and use the same routes.
- Congestion is linear (doubling flow doubles time).
- No traffic signals, accidents, or time-of-day variation.

## Run it

No build step, no dependencies.

Either open `index.html` directly in your browser, or serve the folder:

python3 -m http.server

then visit the printed local address.

## Files

- `index.html` — structure
- `styles.css` — layout and visuals
- `app.js` — model, stages, and interactivity

## What to notice

Braess's paradox isn't a bug or bad driving — it's a real feature of selfish routing. The lesson generalizes: in networks where everyone picks their own best option, removing an option can improve everyone's outcome.