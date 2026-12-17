
[Play PokerAIO](https://pokeraio.com/)

PokerAIO is a free platform for playing and learning Texas Hold'em. You can host private tables with friends, play against bots of varying difficulty, work through interactive lessons, review your hands and develop a statistical understanding of how you play. No real money is wagered.

The same engine that runs the multiplayer game can be used to simulate hands, test strategies and evaluate poker bots against one another.

The web version is available now. The iOS version is coming soon.

**Contents**

- Poker All In One
- The Rust Engine and Simulator
- Teaching Machines to Play
- Designing the Experience
- What the Data Affords
- PokerAIO and Warb
- Where I Want to Take It

## Poker All In One

I wanted somewhere my friends and I could play poker for free. I spent quite a bit of time studying PokerNow.club, Monopoly Poker, the WSOP and WPT apps, among others. There were things I liked about each, but none gave me the kind of experience Chess.com provides for chess players. Chess.com gives people an entire platform around the game: different ways to play, lessons, analysis, puzzles, competition and a community of people interested in getting better at it.

If you took real money out of poker, how much of the game would you still be interested in?

In my case, practically all of it. I can spend the better part of an evening discussing a hand that took thirty seconds to play. I'd like poker to have a platform that does justice to the game of statistics and psychology that it is.

## The Rust Engine and Simulator

After months of rewrites in JavaScript and TypeScript, I began specifying the rules, permissions and possible state transitions of poker independently of the application. PokerAIO's engine is written in Rust and compiled to WebAssembly, allowing the same implementation to run in a browser sandbox and on the server. A hand can also be played through in a terminal, action by action.

The engine takes the state of a hand and a player's action and returns the new state. It determines which actions are legal, derives the main and side pots from each player's commitments and evaluates all 21 five-card combinations when a player has seven cards to choose from.

The simulator and live multiplayer games use the same server-side `Table`. A virtual clock allows the simulator to advance through hands without waiting for players, timers or animations.

**Six-player simulation on a laptop**

| Metric | Result |
| --- | ---: |
| Hands simulated | 10,000 |
| Elapsed time | 35 seconds |
| Commands processed | 85,266 |
| Disruptions | 2,400+ |
| Chip conservation | Maintained throughout |

Disruptions included rebuys, players sitting out and players leaving the table.

The October rewrite of the multiplayer application retained almost the entire Rust engine. Previously, a table's state lived in six places and the clients reconstructed the game from roughly 38 kinds of events. Now a single server-side `Table` owns the state, processes actions in order and sends each player a snapshot containing only what they're entitled to see. The browser derives animations from the differences between snapshots. When a player reconnects, the server sends them the current snapshot.

## Teaching Machines to Play

Unlike chess, poker is a game of imperfect information. A bot has to make decisions without knowing its opponents' cards or the cards yet to be dealt. The earliest PokerAIO bots used fairly simple heuristics. Subsequent generations use Monte Carlo simulation to estimate equity: sample plausible opponent hands and possible remaining cards, evaluate the resulting hands and estimate the bot's share of the pot across those outcomes. The current equity-based bots account for position, pot odds, board texture and observations of opponents' behavior. Their styles and the kinds of mistakes they make can be varied independently of the cards they're dealt.

Shark, in heads-up play, uses a strategy trained through external-sampling Monte Carlo counterfactual regret minimization (MCCFR). The idea is to repeatedly explore possible play and adjust the relative frequencies of actions according to how much better or worse alternatives would have performed. Similar hands and selected bet sizes are represented within a smaller game tree. A 100-big-blind heads-up strategy was trained over 244 million iterations in 45 minutes using five Node worker threads on an M2 laptop. At runtime, the bot locates its position in the tree and samples an action from the learned strategy. In multiway play it uses the equity-based approach instead.

To compare two bots, the simulator deals identical cards twice, with the bots exchanging seats for the second hand. This reduces the influence of the cards on the comparison.

**Shark: heads-up evaluation**

| Opponent | Hands played | Net big blinds per 100 hands |
| --- | ---: | ---: |
| Rookie | 12,000 | +46.7 |
| Regular | 12,000 | +51.7 |
| Previous Shark | 12,000 | +39.4 |

These results are specific to the opponents tested. Experiments applying the heads-up strategy to multiway play have been inconclusive.

Computational poker is something I'd like to pursue independently of the platform, both to study other approaches and eventually to participate in competitions myself.

## Designing the Experience

On desktop, the table scales as a unit, preserving the spatial relationships between seats, cards, bets and controls. On a phone in portrait mode, the position of each seat is calculated from the space available around the board. Both layouts are tested for overlapping seats and clearance around the community cards. Animations vary with the significance of what happened in the hand, and the sounds are synthesized in the browser.

The design kit developed for PokerAIO has since become part of my workflow for building other applications. See *Building Software with Coding Agents* for the broader workflow and *Think About the Tool Until You Think Through It* for how I approach interfaces.

The platform has six interactive lessons with 41 graded exercises, a placement quiz, a glossary, hand replays, statistics, friends and clans. The replayer lets you step through a hand and see the bots' cards and their explanations for decisions after it concludes.

Earlier versions also had a progression system with 27 ranks, weekly challenges, unlockable cosmetics and a public table directory. Much of that was set aside while the multiplayer application was rebuilt. The immediate priority was getting a reliable game into people's hands and developing the rest of the platform with their feedback.

## What the Data Affords

An earlier analytics system recorded player interactions both at the table and elsewhere in the application. From a hand history alone, it's possible to reconstruct what cards were visible to a player when it was their turn to act, what everybody before them had done and how much of their stack they were willing to commit. Over a few hundred hands, it becomes easier to distinguish the tendencies of a player from the effects of the cards they were dealt.

Two of the statistics available in PokerAIO are how often a player voluntarily puts money in the pot before the flop (VPIP) and how often they raise preflop (PFR). Suppose you and I both put money in voluntarily a quarter of the time. You might be considerably more selective than I am when you're one of the first people to act, and play considerably more hands than I do when you're last. We'd have the same VPIP.

If a player consistently plays too many hands from early position, PokerAIO could give them exercises on which hands to play from there, let them practice against a suitable bot and examine their decisions the next few hundred times they're in that position. An entire curriculum could be developed around the way somebody actually plays poker. Some of the exercises could be hands they've already played.

## PokerAIO and Warb

I experimented with using large language models to reason about player profiles. One problem with keeping a lifetime record of somebody's mistakes is that they may have corrected them months ago. A player could have a perfectly reasonable range from early position today and still look far too loose in their lifetime statistics.

In those experiments, recent observations were kept separate from longer-term assessments, with a mechanism for the models to revise the latter as more hands came in. Very little of the software responsible for that needed to know anything about poker. I was curious how well an agent could come to understand my work if I gave it as much to go on as I had about somebody's poker game. That was one of the experiments that led to Warb.

I now have four agents in Warb working on PokerAIO. One handles marketing and releases, another is packaging the application for iOS and improving its mobile experience, a third works on posts, and a fourth on analytics and new features. Each has its own responsibilities, sources and tools. The infrastructure behind their work is covered in [Warb — A Case Study](piece:warb-a-case-study).

## Where I Want to Take It

As of December 2026, a couple hundred people have used PokerAIO, around fifteen of them quite extensively. I'm holding off on advertising until the iOS build is available on the App Store.

I'd like to bring back the progression system and the public table directory, introduce ranked play and tournaments, and give people better tools for analyzing their own decisions. The playing and learning experiences should develop together.

I'd also love to let you bring your own bot to the table. Much of what I'd need for that already exists in the simulation environment. You could play thousands of hands against Shark, study the ones you lost, make a few changes to your strategy and have the simulator deal you the same cards again.

[Play PokerAIO](https://pokeraio.com/)

If you'd like to work on PokerAIO, there's a contribution form under Contact. If you're interested in acquiring it, you can reach me there too.

If you'd like access to private builds or any of the underlying technology before release, contact me directly.
