# PokerAIO — Why I Built My Own Poker Site

*Most of the PokerAIO lore is here. The same Rust engine my friends and I play on lets me plug in a solver and simulate millions of hands. I've included how I built the multiplayer game, how I trained the bots and the results of playing them against one another.*

*Quite a bit of what I developed for PokerAIO has been useful to me elsewhere. The interface became the basis for a design kit I use on other projects. My experiments with player profiles influenced how I built memory into [warb](piece:warb-a-case-study). I now have four agents in Warb working on PokerAIO.*

[PokerAIO](https://pokeraio.com/) is a free platform for playing and learning Texas Hold'em. You can host a private table with friends, play against bots, work through interactive lessons and review every hand you play. You don't wager real money.

You can play in your browser now. The iOS version is coming soon.

- [Poker All In One](#poker-all-in-one)
- [The Rust engine and simulator](#the-rust-engine-and-simulator)
- [Teaching machines to play](#teaching-machines-to-play)
- [Designing the experience](#designing-the-experience)
- [What the data affords](#what-the-data-affords)
- [PokerAIO and Warb](#pokeraio-and-warb)
- [Where I want to take it](#where-i-want-to-take-it)

## Poker All In One

I wanted somewhere my friends and I could play poker for free. I studied Poker Now, Monopoly Poker, the WSOP and WPT apps, among others. There were things I liked about each. I'd rather play on PokerAIO than on any of them.

If you took real money out of poker, how much of the game would you still be interested in?

In my case, practically all of it. I can spend the better part of an evening discussing a hand that took thirty seconds to play.

## The Rust engine and simulator

I wrote PokerAIO's engine in Rust and compiled it to WebAssembly. It runs independently of the website. I can plug a solver into it and simulate millions of hands. If a single hand interests me, I can play through it in a terminal, action by action.

The engine takes the state of a hand and a player's action and returns the new state. It determines which actions are legal, derives the main and side pots from each player's commitments and evaluates all 21 five-card combinations when a player has seven cards to choose from.

I use the same server-side `Table` in the simulator and in a live game. I replace the clock so the simulation can advance through a hand without waiting for timers to expire or animations to finish.

In one run on a laptop I simulated 10,000 six-player hands in 35 seconds. The run involved 85,266 commands and over 2,400 disruptions, including rebuys, players sitting out and players leaving the table. I checked that every chip was accounted for throughout the run.

When I rewrote the multiplayer application in October, I kept almost the entire Rust engine. Previously, a table's state lived in six places and the clients reconstructed the game from roughly 38 kinds of events. Now the server processes actions in order and sends each player a snapshot of the table containing only what they're entitled to see. The browser derives the animations from the differences between snapshots. When a player reconnects, the server sends them the current snapshot.

## Teaching machines to play

I started with fairly simple heuristics and subsequently used Monte Carlo simulation to estimate equity. A bot can sample plausible opponent hands and possible remaining cards, evaluate the resulting hands and estimate its share of the pot across those outcomes. The current equity-based bots account for position, pot odds, board texture and observations of opponents' behavior. I can vary their styles and introduce different kinds of mistakes rather than simply give a weaker bot a worse hand.

Shark, in heads-up play, uses a strategy I trained through external-sampling Monte Carlo counterfactual regret minimization (MCCFR). The idea is to repeatedly explore possible play and update the relative frequencies of actions according to how much better or worse alternatives would have performed. The space of possible cards and bet sizes is enormous, so I represent similar hands and selected bet sizes within a smaller game tree. I trained a 100-big-blind heads-up strategy over 244 million iterations in 45 minutes using five Node worker threads on an M2 laptop. At runtime the bot locates its position in that tree and samples an action from the learned strategy. At tables with more than two active players it uses the equity-based approach instead.

To compare bots, I can deal the same cards twice and swap their positions, reducing the influence of luck on the comparison. Over 12,000 hands per matchup, the new heads-up strategy won roughly 39 to 52 big blinds per 100 hands against three of my earlier bot policies. Those results are specific to the three opponents I tested. Experiments applying the heads-up strategy to multiway play have been inconclusive. I'd like to study other approaches to computational poker and eventually participate in competitions myself.

## Designing the experience

A table seats 2–10 players, including you. On a desktop I scale the entire table as a unit. On a phone in portrait mode I calculate the position of each seat from the space available around the board. I test both for overlapping seats and for clearance around the community cards.

I tend to judge an interface by how quickly I can [stop thinking about it](piece:think-about-the-tool-until-you-think-through-it). I want to be able to glance at the table and know who raised, how much they have left and who still has to act.

The animations vary with the significance of what happened in the hand. Even the sounds are synthesized in the browser.

I took the work I'd done on PokerAIO's interface and made a design kit I now use when I'm [building software with coding agents](piece:what-did-ai-do-to-coding-are-swes-cooked-or-are-they-in-thei).

The current platform has six interactive lessons with 41 graded exercises, a placement quiz, a glossary, hand replays, statistics, friends and clans. The replayer lets you see the bots' cards and their explanations for decisions after the hand.

## What the data affords

I built a system to record every interaction a player had with PokerAIO, both at the table and elsewhere in the app. From the hand history alone I could reconstruct what cards were visible to each player when it was their turn to act, what everybody before them had done and how much of their stack they were willing to commit.

In an earlier version I also built a progression system with 27 ranks, weekly challenges and cosmetics you could unlock. It gave people [an incentive to come back and play](piece:meaningful-vs-meaningless-startups-tools-and-companies-worth). Over a few hundred hands you begin to get a much better idea of how much of what you saw had to do with the player and how much of it had to do with the cards they were dealt.

Two of the statistics you can see on PokerAIO are how often you voluntarily put money in the pot before the flop (VPIP) and how often you raise preflop (PFR). Suppose you and I both put money in voluntarily a quarter of the time. You might be considerably more selective than I am when you're one of the first people to act, and play considerably more hands than I do when you're last. We'd have the same VPIP.

If I consistently play too many hands from early position, I'd like PokerAIO to give me a few exercises on which hands to play from there, let me practice against a suitable bot and see what I do the next few hundred times I'm in that position. You could build an entire curriculum around the way somebody actually plays poker. Some of the exercises could be hands they've already played.

## PokerAIO and Warb

I experimented with using large language models to reason about player profiles. One problem with keeping a lifetime record of somebody's mistakes is that they may have corrected them months ago. A player could have a perfectly reasonable range from early position today and still look far too loose in their lifetime statistics.

I kept recent observations separate from longer-term assessments and gave the models a way to revise the latter as more hands came in. It occurred to me that very little of the software responsible for that needed to know anything about poker.

I stepped away from PokerAIO for a while to develop [warb](piece:warb-a-case-study). I was curious how well an agent could come to know my work if I gave it as much to go on as I had about somebody's poker game. In Warb I can decide which of my notes, tools and previous work each agent has access to and what it should retain from one assignment to the next.

I now run PokerAIO as a one-person, multi-agent company. One of my agents in Warb handles marketing and releases. Another is packaging PokerAIO for iOS and rewriting parts of the application to run better on the phone. A third works on posts and a fourth on LLM analytics and new features. I'd like to run more of them locally as my GPU budget permits.

I've tried modeling the relationships between my agents on communism, colonialism and medieval fealty, among other things. The arrangement that's worked best with Warb's Git integration so far is a religious institution presided over by a pharaoh.

## Where I want to take it

As of December 2026, a couple hundred people have used PokerAIO, around fifteen of them quite extensively. I'm holding off on advertising until the iOS build is available on the App Store.

I'd like to bring back the progression system and the public table directory, introduce ranked play and tournaments, and give people better tools for analyzing their own decisions.

I'd also love to let you bring your own bot to the table. Much of what I'd need for that already exists in the simulation environment. You could play thousands of hands against Shark, study the ones you lost, make a few changes to your strategy and have me deal you the same cards again.

[Play PokerAIO](https://pokeraio.com/play) · [Learn poker](https://pokeraio.com/learn) · [Privacy](https://pokeraio.com/privacy)

If you'd like to work on PokerAIO, there's a contribution form under **Contact**. If you're interested in acquiring it, you can reach me there too.

If you'd like access to private builds or any of the underlying technology before release, contact me directly.
