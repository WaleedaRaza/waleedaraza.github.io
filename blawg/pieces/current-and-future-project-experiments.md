# Current and Future Project Experiments

If I had access to a Hyperbolic Time Chamber, I'd probably make everything I own myself. I'd take the time to understand those things from first principles, experiment with their constituent parts and make them better or more suited to me. That extends from the computer I'm writing this on to the clothes I'm wearing.

If you asked me what I've been up to lately, I might tell you I've been learning to draw. We could have a fairly lengthy conversation about drawing without my ever mentioning that I ended up writing image-processing software to make my own references. Depending on who you are, I may very well have omitted the only part you'd have been interested in.

I wonder how often we do this to one another.

I particularly enjoy what taking up a new pursuit does to my conversations with people I've known for years. Take somebody I've been exchanging music with for years. We might have discussed a song a dozen times before it occurred to me to ask them what the hell is going on with the bass four seconds in, how they'd go about recreating it and whether they'd mind showing me.

I'd like you to have some idea of what I'm working on whilst you can still have a bearing on what becomes of it. In some instances I'd love to work with you. In others you could probably save me a month by telling me what something's called.

I've included things I've made, things I've tried and things I'd love to make. Some would occupy an afternoon and others would occupy an entire company. Feel free to skip to whatever interests you.

## What I'm working on

### [Warb](https://warbspace.com/)

Warb is the workspace I open every day. I journal, read the news, work on projects and have conversations with different language models in the same environment in which I've accumulated years of notes, files and data from other applications. In putting this site together I've had agents go through that material and return passages with their original locations. I can go looking for the first time an idea occurred to me and see what else I was working on at the time.

I've made workspaces for people organizing their assignments, lifting weights and training for a marathon. I'd love to spend some time with somebody who's kept meticulous records of a pursuit I know absolutely nothing about and see what we can make of them.

### [PokerAIO](https://pokeraio.com/)

I wanted somewhere to play Texas Hold'em with my friends. I'm now in a position to sit two bots down, deal them several thousand hands, switch their seats and deal them the same cards again. Somewhere in between I decided I'd like to do for poker what Chess.com did for chess.

I've developed a Rust engine compiled to WebAssembly, multiplayer tables, a simulation environment, interactive lessons and several kinds of opponents. I trained one of them to play heads-up poker through Monte Carlo counterfactual regret minimization. I'm interested in building a curriculum around the decisions somebody makes in their own games. If I can identify a situation you consistently misplay, I can also arrange for you to encounter it as often as you'd like.

### Libxndr

I'm curious how good we could get at delivering people things they'd love to read given the ingenuity we've demonstrated in delivering people things they'll spend hours scrolling through.

Libxndr began as my own Library of Alexandria. I've experimented with sourcing books and running local language models over them to identify sections, themes and ideas whilst retaining their locations in the original text. I'd like you to be able to describe something you're contemplating and be taken to a particularly worthwhile treatment of it in a book you didn't know existed. I'm equally interested in doing this with the books you already own.

## Products and markets

I'd love to recreate aspects of the dot-com boom. Pick a category of software, acquaint yourself with the circumstances under which it developed and reconsider how much of its present form makes sense given what's possible today. I'm particularly interested in communities small enough that making exceptionally good software for them has historically been a poor commercial proposition.

| Experiment | What I'd like to try |
|---|---|
| Contract bridge | Give two people a record of the hands on which they misunderstood one another's bids. Let them replay the auctions independently and compare what each thought the other was communicating. Build a platform around playing, studying and competing as a partnership. |
| Enthusiast products | Find out how much of the work behind PokerAIO I can reuse for another game. I'm curious where the common infrastructure ends and a fairly intimate understanding of the game becomes indispensable. |
| Personal discovery | Give it a photograph of a NIGO-era BAPE zip-up. Find the collection it belonged to, contemporary magazine spreads, variations of the garment and somebody selling it in my size. I'd appreciate a comparable degree of specificity in my discovery of music, literature and events. |
| NewsNet | Revisit an idea I had for following events through time. Pull up a developing story, see which accounts contradict one another and trace a claim back to the earliest source we can find for it. |
| Apprenticeship | Start with something somebody's trying to make. Examine their attempts, figure out where they're stuck and teach them enough to get a little further. I'd be my first customer for the music version. |
| Research workspaces | Keep a record of the questions, sources, experiments and competing explanations behind a conclusion. When a source is corrected, show me which of my conclusions I ought to revisit. |

## Software engineering

### What did the last engineer figure out?

If I were to start a company around one of my ideas for developer tools, this is the one I'd pursue first.

Consider everything you discuss with a coding agent in the course of resolving a single issue. Where the relevant code lives, which of the requirements turned out to contradict one another, why the first implementation failed and how you managed to reproduce a bug that only ever seems to occur on somebody else's computer. The next engineer has access to the six lines you committed. Depending on how good you are about documenting things, good luck to them figuring out the rest.

With Pointer I experimented with extracting sessions from Cursor's SQLite databases and detecting recurring patterns of ineffective work. I'm interested in what an engineering organization could learn from the last thousand problems its developers resolved. What do they continually have to explain to their agents? Where have six people independently figured out how to do the same thing? Which of the instructions everybody's been supplying their agents with for the last six months actually help?

I'd build a command-line tool and a shared workspace that work across editors and model providers. A developer could opt in to recording a session, keep their notes private and contribute a finding to a repository or team. I'd want to trace a finding back to the original requirement in Jira, the revision in Git and the test that substantiated it. There's quite a bit I'd enjoy investigating here, from indexing repositories with syntax trees and language servers to tracing agent activity with OpenTelemetry.

Give two agents the same problem in the same revision of an application. Give one of them access to what the last engineer learned working on it. How often does that save time? How often have I just supplied it with a particularly convincing explanation of a bug it doesn't have?

### Tools I'd use across projects

| Experiment | What I'd like to try |
|---|---|
| Data SDK | Stop rewriting the parts of my applications that ingest, normalize, label and reconcile data from different sources. Experiment with Arrow, Parquet, Polars and DuckDB. |
| Profile engine | Find out how much of the machinery I use to characterize somebody's play in poker has an application in understanding how they read or practice an instrument. |
| Context compiler | Given a question, a body of knowledge, permissions and a token budget, assemble what a model gets to see. Let me inspect why one passage made it in and another didn't. |
| Skill bank | Version and test reusable agent skills against real tasks. Run the same tasks without the skill before congratulating myself on how useful it is. |
| Agent diagnostics | Trace repeated corrections, unnecessary calls and circular work back to the instructions, tools and information available at the time. |
| Software design kit | Extract the components and design decisions behind my interfaces into a kit I can use with coding agents on the next application. |
| Game engines | Separate rules, legal actions, state transitions, simulations and replays from the application presenting a game. Try the resulting libraries on a second game. |
| My own editor | Design an environment around a person working with several agents. I'd like to see when two of them are about to make incompatible decisions well before they edit the same file. |

## Artificial intelligence

I've experimented with agents that have responsibilities of their own, agents that commission the work of other agents and councils whose members can arrive at conclusions independently before examining one another's work. Given the compute, I'd love to put thousands of them to work investigating a single problem. I have a few questions I'd like answered before I get the bill.

| Experiment | What I'd like to find out |
|---|---|
| Engineering benchmarks | How do different combinations of models, tools, instructions and context fare on the same engineering problems? Measure correctness, regressions, time, inference cost and human intervention. |
| Agent architecture | Describe a problem and draw up a graph of responsibilities, tools and communication channels. Which parts warrant an agent of their own and which could I accomplish with a function? |
| Agent societies | When does a hierarchy outperform a council or a collection of independent investigations? At what point does communicating a result become more expensive than arriving at it independently? |
| An intelligence economy | Give agents budgets, let them solicit one another's work and allocate further resources according to the usefulness of the results. What behavior does the way I measure usefulness incentivize? |
| Specialized intelligence | Suppose I accumulate years of work in music, mathematics and software. Could an assistant recognize the need for a specialist in sound synthesis, equip it with the relevant material and have it make instruments for me? |
| Personal data | What could I learn from thirty years of my own reading, conversations, exercise and creative output? How spectacularly wrong could a model be about me given that much evidence? I'd want to inspect and correct the inferences myself. |

### An Algorithm for When You Die

I've experimented with this idea before. Suppose you've spent forty years making things, some of which you'd like to remain accessible, some of which you'd like somebody else to continue and some of which you'd be absolutely mortified to see published.

I want to leave instructions alongside the work itself, designate who can carry them out and retain the ability to revise or revoke those arrangements. With their authority verified, the people I've chosen could use the software to locate what they need, preserve or release particular works and hand projects over to their successors. I'm especially interested in what it would take to keep a piece of software useful for years after the person who understood it best is gone.

## Computing and physical engineering

I've built three PCs, experimented with local inference, rented GPUs and made little handheld computers for people. My current desktop has a Ryzen 9 7950X, an RTX 4080 Super and 64 GB of G.Skill DDR5 in a Corsair 5000D Airflow. I'd quite like to spend some time around the people who make the components I know how to assemble.

| Experiment | What I'd like to try |
|---|---|
| Servers and clusters | Build a multi-GPU server, then compare running a model on it with distributing the work across several machines. Get acquainted with the economics of storage, networking, power and cooling in the process. |
| Custom GPUs | Visit Huaqiangbei in Shenzhen and learn from people who specialize in board rework. Investigate which alternative VRAM configurations the board layout, memory controller and firmware would accommodate. |
| A keyboard from scratch | Choose the layout, proportions, switches and enclosure, design the PCB in KiCad and write the firmware using QMK. |
| Cyberdecks | Build a computer around one person's use for it. Raspberry Pi, Linux, a display, a battery, unconventional inputs and a 3D-printed enclosure. |
| A physical assistant | Give something resembling a Tamagotchi a persistent memory and access to the computation available through my other devices. |
| Little robots | Make a Jetson-based robot that carries my phone around and interacts with my software. Try fetching and delivering things with small robots and civilian drones in controlled environments. |
| Home automation | Let an assistant operate devices in my home locally. Find out how many of my preferences I can describe adequately and how many I'll discover the first time it gets them wrong. |

### My own 3D printing stack

One of the more amusing things I'd love to make is a modular rail system around my room with little machines capable of moving things along it. I suspect I'd derive considerably more pleasure from making it than from whatever convenience it eventually afforded me.

Suppose I change the diameter of a rail. I'd like the dimensions of every part I've designed to fit around it to change accordingly. I'd also like the fit to take into account what my printer actually produced the last time I asked it for something of that diameter.

I'd start with parametric geometry in CadQuery and Open CASCADE, bring the parts into a CAD environment, experiment with slicing and toolpaths and use Klipper and Moonraker to investigate what I can learn from the printer during a job. Eventually I'd like to build the printer as well. I did say everything.

## Music

There are a few seconds in certain songs I could spend an entire evening listening to. Occasionally I'll entertain the prospect of recreating them and discover that I have several months' worth of things to learn.

I've made techno in LMMS, worked in Logic Pro with an Akai MIDI controller, played piano and experimented with Desmos, Strudel and generating audio through Python. I've explored recreating parts of *Touch* by Cigarettes After Sex, *Veridis Quo* by Daft Punk, *Amor* by Charlotte de Witte, *Red Armour* by Niki Istrefi, *Paranoid* by Kanye West and *Nights* by Frank Ocean.

One of the things I appreciated about watching Colin Benders play was how much variation he could derive from relatively few sounds. There are pieces of techno in which I'm perfectly content listening to the same sequence for several minutes whilst somebody acquaints me with the extraordinary number of things that can be done to it.

### Things I want to hear

| Experiment | What I'd like to try |
|---|---|
| Acid techno | Synthesize a bass sound from scratch. Keep the sequence fixed and see how far I can take it with resonance, envelopes, glide, accents and distortion. |
| Ambient and ethereal house | Let a sound linger long enough to become a constituent of the next harmony. Change the bass beneath a recurring piano phrase and see how many different ways I can get you to hear it. |
| Industrial techno | Record a machine going about its business. See how much of a track I can make out of the textures and rhythms it's already producing. |
| Sampling | Isolate the half second I keep going back to in a song and give it an entirely different musical context. |
| Composition and performance | Write around a voice, arrange harmonies for different instruments and accumulate enough of my own sounds and loops to play a set for friends. |

### Instruments I'd like to make

| Experiment | What I'd like to try |
|---|---|
| Graph-to-sound | Draw a function, hear it, manipulate its parameters with a physical controller and play the resulting instrument in Logic. Explore Web Audio, AudioWorklets and WebAssembly. |
| Musical programming | Make a library in which expressing a variation on a phrase is as enjoyable as playing it. Experiment with rhythm, polyphony and harmony in code. |
| Plugins | Turn sounds and effects I keep trying to reproduce into my own Audio Units. Learn more about digital signal processing through Faust and JUCE. |
| Sample discovery | Find a sound by approximating its attack, texture and decay. I'd appreciate being able to find the damn thing before I know what it's called. |
| Reverse-engineering taste | Investigate recurring rhythmic, harmonic and spectral characteristics across music I love. See whether what I find helps me make something I like. |
| Learning through recreation | Let me isolate a passage I'm trying to recreate, compare my attempt with it and investigate whether the discrepancy is in the notes, the performance, the sound or the mix. |

## Games and worlds

One of the games I'd love to make would involve people across different periods of human history confronting different species of dragons.

I'd be particularly interested in what centuries of coexistence with such creatures would've done to the development of a civilization. What would its architecture look like? What would become of its mythology, commerce and political institutions? How differently would two civilizations develop given entirely different species indigenous to their respective geographies?

I'd want to encounter a creature in one period of history, acquaint myself with the circumstances under which it lived and subsequently encounter a rather flattering and historically inaccurate representation of it in the religious art of a civilization a thousand years later.

Each era would have its own technologies, combat systems, musical identity and storylines. I'd love to spend months on any one of those things independently.

| Experiment | What I'd like to try |
|---|---|
| Worldbuilding | Make an instrument for tracing the genealogy of a fictional world. Change the course of a river and see which settlements, trade routes and historical events I've just rendered implausible. |
| Adaptive composition | Write a melody you first encounter as a folk song and hear again centuries later in a ceremonial arrangement. Have the score reflect what actually transpired in your game. |
| Persistent characters | Give characters limited knowledge, memories, dispositions and ambitions. Let two of them tell you incompatible accounts of the same event in perfectly good faith. |
| Modding | Make an Unreal Engine plugin through which I can describe a modification, inspect the proposed changes, play through them and keep iterating. |
| Minecraft agents | Give an agent a building project, have it show me what it intends to make and work alongside it on the parts I enjoy. |
| Computational poker | Let people submit bots to compete against one another, replay interesting hands and investigate which strategies hold up against unfamiliar opponents. |
| Commercial games | Make and distribute games on Roblox. I'm curious what I'd learn about the economics of making games if I deliberately set out to sell one. |

### Simulating institutions

What happens to an institution when the interests of the people administering it begin to diverge from the purpose for which it was conceived? I'd like to experiment with different arrangements for representation, resource allocation and decision-making, varying the information available to each participant. I'd draw on historical data and economic models where I could compare the behavior of a simulated institution with an actual one.

I'd be particularly interested in discovering which of my assumptions about human behavior were doing all the work in a particularly compelling simulation.

## Drawing, art and garments

I've been learning to draw by blocking in forms with pencil. To make my own references I wrote Blocks, a tool for reducing photographs to a few tones. I ended up working on perceptual color conversion, segmentation, region merging and vectorization. I'd still like to get considerably better at drawing.

I'm particularly fond of NIGO-era BAPE, Supreme, Number (N)ine and Rick Owens. There are garments I love almost everything about with the exception of one proportion, the weight of the fabric or some particularly unfortunate decision somebody made regarding the back of it.

I'd love to have the means of being that particular about everything I wear.

| Experiment | What I'd like to try |
|---|---|
| Drawing | Work in charcoal on larger sheets, study anatomy and light and experiment with references that isolate negative space and underlying form. |
| Garment reconstruction | Take a garment I love, reconstruct its pattern and sample the same silhouette in different weights, weaves and washes. |
| An original shirt | Reinterpret *The Creation of Adam* through cybernetic anatomy. The hands extend across the front of the shirt and the mechanical structures continue around the back. |
| Production | Take the shirt from a drawing through Illustrator, Photoshop and CLO to a tech pack a manufacturer can sample. Compare the results of printing and embroidering the same detail. |
| Computational art | Take a mathematical form through ASCII, generative typography and physical sculpture. |
| Furniture | Make a desk and chair around the way I draw, play music and use three monitors. Figure out where the hell the piano goes. |

## Film and speech

Consider how many different faculties you can exercise through the production of a film. You can spend years acquainting yourself with a period of history, write a character who might've inhabited it, conceive of the environment they lived in, design the things they wore, compose the music through which we experience their circumstances and subsequently determine how much of any of this the audience needs to see.

| Experiment | What I'd like to try |
|---|---|
| Geopolitical essays | Examine the histories of Haiti and El Salvador through maps, archival footage, economic data and competing accounts of the decisions that shaped their institutions. |
| Psychological fiction | Let an audience become intimately acquainted with somebody's motives before revealing how that person explains their own behavior. |
| Philosophical films | Explore absurdity, freedom and identity through the decisions a character has to live with. I'd particularly enjoy scoring one of these. |
| Technological films | Let somebody see what happens inside a piece of software whilst they're using it. I have a fairly elaborate answer to the question of what happens when you fold a hand of poker. |
| Musical films | Compose a piece of music and edit a film around one another. See what I end up changing about the music once I have a sequence of images I'm particularly attached to. |
| Interviews and speech | Spend time with people who've developed unusual capabilities and try to convey what the world looks like to them. I'd like to get better at eliciting the particulars of how somebody does something whilst they're doing it. |

In the course of making these I'd like to become proficient in DaVinci Resolve and learn more about cinematography, screenwriting, motion graphics, sound design, narration and color.

## Experiments on myself

Suppose I spent a month trying to recreate a different passage of music every evening and another month making variations on a single passage. I'd be interested in which month yielded more music I liked. I'd be even more interested in sitting down on the first of the following month with a piece I'd never heard and seeing what I knew to do with it.

I'd like to keep better records of my creative practice, exercise, nutrition and physical environment, write the software through which I examine them and become better acquainted with the statistical limitations of conducting experiments on a population of one.

## Earlier projects

Quite a few of my projects have ceased to exist independently whilst the things I learned through them have found their way into subsequent ones.

| Project | How far I got |
|---|---|
| HandCuts | Built a way to use hand gestures in place of keyboard shortcuts with OpenCV, MediaPipe and PyTorch. |
| DataDepth | Built modular pipelines, an API and a command-line interface for extracting entities, sentiment and topics from CSV, JSON, PDF and text files. |
| StockScouter | Combined LSTM time-series models with language-model analysis using GPT-4 and LangChain. |
| MMAmania | Built a platform around mixed martial arts with Flutter, FastAPI, Ray and natural language processing over data from hundreds of events. |
| NewsNet | Designed a system of timelines, knowledge graphs and conversations attached to individual stories. |
| AgentYeager | Built persistent local agents configured in YAML with SQLite, Redis, retrieval and Ollama. |
| Paths | Designed a LangGraph system for decomposing ambitions into milestones and tasks that specialized agents could help administer. Some of those ideas found their way into Warb. |
| Pointer | Built a Cursor session extractor and nine detectors for recurring patterns of ineffective work. |
| This website | Built the hexagonal reader, an editor, a system of relationships between pieces and a little language for administering the site. |

## Things I'd like to make with people

I'd love to spend a day with somebody who's been doing something for years, make them a tool, see how they use it and subsequently make it better. There are things I'd learn through doing this with a hundred different people that I wouldn't learn through making a single application for a hundred thousand.

I'd also be quite happy to be the subject of somebody else's experiment. If you make instruments, I can give you a fairly exhaustive account of what it's like to spend an evening trying to approximate a sound you can't name. If you make clothes, I have a few grievances I'd be happy to illustrate.

Eventually I'd love to have a studio in which people with very different capabilities can undertake things together. Some of what's on this page I'd make myself. Some I'd gladly commission, fund or spend years developing as companies.

In the meantime, if we know one another, I'm curious what you've been up to lately.

Feel free to go into an unreasonable amount of detail.
