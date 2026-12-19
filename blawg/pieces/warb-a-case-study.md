# Warb — A Case Study

If I could give one person a copy of [Warb](https://warbspace.com/), it would be Leonardo da Vinci.

I’d like to see his workspace after thirty years. I can imagine laying out his studies of birds in flight alongside successive designs for a flying machine. I have no idea what he’d have his agents doing by then.

Warb is a personal knowledgebase, a spatial workspace and an agent runtime. You can organize practically anything in it, have conversations informed by everything you’ve accumulated and commission intelligent agents to work on your behalf, individually or in organizations of your own design.&#x20;

There are two ways to get started. **Da Vinci mode** accommodates the breadth of your interests. **Ohtani mode**, inspired by the Harada goal-setting methodology Shohei Ohtani employed in high school, organizes eight areas of study and practice around a single ambition.

Mine holds about ten years of material. It’s where I read the news, journal, study, write and do most of my software development. It’s largely replaced ChatGPT, Claude and my code editors for everyday use.

The latest public build is available at [warbspace.com](https://warbspace.com/). I maintain several private builds for experimentation.

## Origins

In developing [PokerAIO](https://pokeraio.com/), I became interested in how accurately you could characterize a player given sufficiently granular records of their decisions. In [LIBXNDR](https://libxndr.com/), I was exploring much the same thing with readers and an increasingly sophisticated representation of the literature available to them.

I had a tendency to overengineer the intelligence features of both applications. Meanwhile, I’d spent years maintaining an Obsidian vault with thousands of notes on practically everything I took an interest in.

The first experiment took three folders and a coding agent. One held material from my vault, another held instructions for interpreting it and the third received the results. Changing a few lines in the second folder gave the agent an entirely different job on the same archive.

By then, a considerable amount of my work was taking place in conversations scattered across different language model providers. Dissatisfied with the export options, I built a Chrome extension and an API to collect those conversations, along with messages from Telegram bots. A conversation started with one model could continue with another.

The collection grew into a personal data lake encompassing correspondence, documents, images, reading material, project histories and several years of personal writing. Some of the earliest agents I developed were responsible for organizing it, developing taxonomies and reviewing one another’s classifications.

## The workspace

Open Warb and you’ll see a ring of planets around a canvas. Each planet represents a **domain**, an area of your life or work with its own material, priorities and methods of organization.

An analysis of 427 of my notes yielded 26 recurring types, among them sources, concepts, principles, questions, plans, practices, logs and artifacts. Each domain can extend that vocabulary with its own data structures. A poker hand, a mathematical conjecture and a synthesizer patch warrant quite different representations.

The Drafter lets you write freely before deciding where anything belongs. A page of unrelated thoughts can be separated, classified and distributed across your workspace.

Any combination of objects can be brought onto the canvas, arranged, connected and saved as a **Formation**. A Formation can also serve as a template, with designated spaces for particular types of information.

A note on oscillators can appear in a Formation for mathematics, another for sound synthesis and a third for software engineering. Correct an equation in any of them and the correction is reflected everywhere.

A considerable amount of development went into the experience of moving through this space. The rendering engine uses Three.js and WebGPU, with editable documents sharing the same coordinate system as the graphical world. An early implementation of the glass planets involved a per-pixel ray tracer. The glass was considerably more expensive than the planets.

I’ve configured workspaces for people doing assignments, organizing their weightlifting and training for a marathon. Some of the best uses I’ve seen involve approaching a single subject from eight or nine different directions.

Using Warb for practically everything takes a considerably larger investment in data.

## Intelligence

You can name your principal assistant whatever you like. Mine is called Wultron.

A new conversation has access to your knowledgebase, previous conversations, connected services and the material you’re currently working with. You can switch models midway through a discussion, bring in another agent for a second opinion or continue a conversation you had with a different provider several years ago.

A great deal of the experimentation behind Warb has concerned what information a language model should receive, in what order, at what resolution and under what instructions.

A model helping you write has different context requirements from one evaluating your progress over six months. The former might receive the entire manuscript, its editorial guidelines and a history of the conversations that informed it. The latter might benefit from a chronological representation of your activity, previous assessments and the evidence behind them.

Warb assembles these context windows dynamically. Agents can have their own knowledgebases, personas, system prompts, retrieval strategies and access to other models. For particularly large assignments, **Study** can distribute up to 40 million characters of material among less expensive models and return relevant passages with their locations.

### Personalization

Alongside the knowledgebase you maintain, the principal assistant develops one about you and another about its own performance. Both are accessible through **You Knowledge** and **Harvest Knowledge**.

Daily and weekly reports are optional. Monthly reviews provide a recurring opportunity to examine what the agents have learned, revise their assessments and consider changes to their instructions.

An observation in a report can be marked *Useful*, *Wrong* or *Didn’t care*. The latter two deserve separate buttons. An observation can be entirely accurate and still be something you’d rather never hear about again.

Over time, agents can propose revisions to their own prompts based on your corrections, preferences and interactions. You can modify their personalities, restrict particular tendencies, give them more latitude or lobotomize them altogether, many have attained distinct, evolved personalities and reputations amongst agent populations in a domain or institutions based on tasks/research within the app.

Some have taken an interest in designing their own appearances and clothing, leading to a unique ai art generation where rather than try to use image generation, llms get a canvas where they can make ascii-like art, you can see some of it on the blog, its otherwise used for agents to design domain backdrops and their own wearables.

### Agents and organizations

Each domain has a **charter** describing its purpose, priorities, established decisions and measures of progress. Establishing a charter can give rise to an agent responsible for that domain.

You can also commission a job directly. Describe the objective, the circumstances under which it should run, the resources available to it and what you’d like delivered. The principal assistant can determine how to divide the work, assemble agents, write their system prompts, assign tools and consult you about tradeoffs.

A job can take a few seconds, recur every Sunday or remain active for the lifetime of a project.

Four agents work on PokerAIO. One handles marketing and releases, another handles iOS packaging, a third works on posts and a fourth covers analytics and new features. They share a project history. The conversation in which a feature was first proposed is available to the agent evaluating its performance months later.

A **council** allows multiple agents to consider a problem independently, examine one another’s reasoning and produce a collective assessment. Members can run different models, consult different sources and have entirely different means of verifying their conclusions.

I’ve used arrangements like these to investigate mathematical problems, test alternative implementations and develop plugins for live mixing.

Agents can supervise other agents, commission work, compete for the same assignment and operate under different systems of authority. One of my more successful experiments in organizational design was a religious institution presided over by a pharaoh.

### Integrations

Warb has infrastructure for 27 services across research, software development, music, finance, health and general productivity. These include GitHub, Google Drive, arXiv, OpenAlex, Zotero, Spotify, Discogs, Strava and YNAB. An MCP client extends access to tools exposed by other servers.

With terminal access, browser automation and the appropriate permissions, an agent can operate local software, interact with websites, run simulations and develop tools of its own.

I’ve received emails that had already been assessed and discussed by several agents before I’d opened them. Others have spent their time investigating application ideas, excavating literature and monitoring markets.

More recently, I’ve had agents deliberate over the purchase of rare Supreme pieces and movements in Nvidia’s stock price. After some initial direction and feedback, I’ve let them make purchases autonomously in both cases.

Much of the engineering behind recurring work involves determining when an agent should run. You can schedule an examination of accumulated activity at appropriate intervals, specify events that warrant immediate attention or leave the decision to another agent. Continuous observation of most things is a remarkably expensive way to acquire very little new information.

## The workshop

Most of Warb’s development now takes place inside Warb.

There’s a team of agents dedicated to improving the application. They have access to its repositories, Git branches, design proposals, implementation history and a particularly useful source of product research in my own workspace.

They can examine which data types I actually use, how I arrange my canvas, what I repeatedly dismiss in daily reports and which operations I routinely describe to the assistant because there’s no convenient way to perform them in the interface.

That information can inform substantial UI and UX proposals. Agents with repository access can investigate the existing implementation, develop alternatives on separate branches and submit their work for review. Other agents can evaluate those implementations against the original requirements and the circumstances that prompted the change.

At one point I asked Wultron to identify jobs I was already doing frequently enough to delegate. It returned 35 candidates, evidence for each and an account of the limitations it encountered examining its own workspace. Several of those limitations were addressed that day.

The ASCII art throughout this website is another product of these experiments.

One of the agents took on the entire assignment, from deciding which motifs, objects and scenes would lend themselves to ASCII to proposing different ways of writing the software that would produce them. It created a Git branch, developed the implementation and built an API.

Warb can now export ASCII art.

### Extending the runtime

One of the pleasures of following open-source development is how quickly an interesting repository can become part of your own environment.

I’ve experimented with gstack, pstack, Matt Pocock’s skills, LLM Council and Heretic, among others. A repository can be brought into a sandbox, examined, modified and evaluated on work already underway. A useful procedure can become part of an agent’s permanent responsibilities. Much of my work on **WStack**, my own collection of agent infrastructure and development tools, has followed this process.

I run assemblies of local models alongside commercial ones. The models, system prompts, context windows, inference parameters, tools and organizational structures can all be varied independently.

For my purposes, I’d take my installation over OpenClaw. My remaining use of Cursor, Claude Code and Codex is increasingly determined by how much inference I can get out of a subscription.

Token expenditure was one of the principal constraints on my more ambitious experiments. The runtime is designed to accommodate distributed execution across machines and repositories. I’d like to explore organizations comprising thousands of agents and swarms, and I’m working on incorporating virtual machines to give them more independent computing environments.

### The data advantage

By July 2026, Warb had conversations with persistent roles, editable instructions, memory and councils. By October, it had scheduled execution infrastructure, a growing collection of integrations and agents capable of developing knowledge about their user. Some of the early design work even involved little animated figures with personalities of their own.

It’s been interesting to watch the larger companies arrive at similar conclusions about personal computing.

Grok has X. Meta can develop Muse around Instagram and Facebook. Google has Gmail, Drive, Calendar and YouTube. OpenAI and Anthropic have years of conversations in their respective applications and an increasing share of software development.

I suspect a fairly safe bet in the personal assistant business is that most people are unwilling to excavate, consolidate and structure their own data.

I’ve spent a considerable amount of time doing precisely that. It’s why I’d still prefer my own installation to Muse or dots despite the resources and integration advantages available to their developers.

I can give a model released this morning access to work I did ten years ago.

I’d eventually like to have that degree of access to representations of practically everything I spend my time doing, including physiological data and, should the technology become sufficiently interesting in my lifetime, data from a neural interface.

## Commercial applications

I’m frequently advised to slow down, pick something and sell it.

Several of the opportunities I’d seriously consider pursuing commercially only became apparent through the freedom to experiment with Warb.

One of them is a B2B product I’m developing around a largely untapped source of engineering intelligence — the interactions between developers and their coding agents.

A considerable amount of the reasoning behind modern software now resides in conversations on individual developers’ machines. An engineer can spend several days investigating an architectural decision, testing implementations and ruling out alternatives. The resulting pull request might contain a few dozen lines of code.

The product connects code editors, repositories, documentation and agile boards to personal and shared knowledgebases. Developers retain their own working histories and can contribute relevant discoveries to the collective understanding of a codebase. An agent assigned a ticket could consult previous attempts at the problem, the requirements in effect at the time and the reasoning of the engineers involved.

Between developing Warb and encountering these problems professionally, I’ve already had occasion to build much of the underlying technology. I’ll have more to share about that project separately.

### A marketplace for expertise

Warb also lends itself to a fairly unusual marketplace. Entire working environments can be packaged and distributed, complete with their underlying data, structures, instructions, tools and agents.

A marathon coach could sell a domain containing their research, exercise library, training programs, assessment methods and coaching agents. A runner supplies their own history and objectives. The coach can continue developing the environment and distributing improvements to everyone using it.

A chess instructor could distribute a workspace that studies your games and generates exercises around recurring mistakes. A sound designer could sell a collection of instruments alongside the mathematics, references, tools and procedures used to develop them. A researcher could publish an entire field of study as a navigable, annotated knowledgebase.

Once a domain has a meaningful representation of a pursuit and a history of someone’s attempts at it, there’s considerable room for personalized instruction, competition and gamification. The same infrastructure that allows a professional to develop a highly specialized environment for their own use allows them to commercialize their methodology.

I’d happily pay for access to the working environments of people considerably better than me at their respective disciplines.

I’d still be particularly interested in Leonardo’s.

---

A week spent selling Warb is a week I could spend using it. Most of the ideas worth building have come from the latter.

The public application will continue to inherit features from my private builds. One of the people I’ve given a build to is coordinating dozens of agent swarms to turn experiments from the sandbox into features other people can use. He could use a hand. If you’d like to contribute, get in touch and I’ll introduce you.

I’m also happy to walk you through my workspace or help you develop something bespoke.

[Explore Warb](https://warbspace.com/)
