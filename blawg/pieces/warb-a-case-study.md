# Warb — A Case Study

If I could give one person a copy of [Warb](https://warbspace.com/), it would be Leonardo da Vinci.

I’d like to see his workspace after thirty years. I can imagine laying out his studies of birds in flight alongside successive designs for a flying machine. I have no idea what he’d have his agents doing by then.

Warb is a personal knowledgebase with a freeform canvas and a built-in assistant called **Wultron**. You can talk to Wultron about anything in your archive, give it a recurring job or have it organize a group of agents to work on a project together.

**Da Vinci mode** gives you room to pursue as many interests as you like. **Ohtani mode** takes a single ambition and builds eight areas of study and practice around it. I’ve set up workspaces for people doing assignments, lifting weights and training for a marathon.

Mine holds about ten years of material. It’s where I read the news, journal, study, write and do most of my software development. It’s largely replaced ChatGPT and Claude for everyday use.

The latest public build is available at [warbspace.com](https://warbspace.com/). Some of the experiments below run in private builds.

## How it came together

In [PokerAIO](https://pokeraio.com/), two players can enter exactly the same proportion of hands and play very differently depending on where they sit. Even a detailed profile of a player can be months out of date if they’ve been practicing. In [LIBXNDR](https://libxndr.com/), someone can save an entire book for a paragraph they’d like to send a friend.

Both projects kept leading me back to the same questions. What would you have to record to make a useful inference about someone? How would you know when to revise it? After years of using Obsidian, I had thousands of notes to try this on myself.

The first experiment took three folders and a coding agent. One folder held material from my vault, another held instructions for reading it and the third received the results. Changing a few lines in the second folder gave the agent an entirely different job on the same archive.

By then a good deal of my work was scattered across conversations with different models. I built a Chrome extension and an API to collect those conversations and messages from Telegram bots. They went into a personal data lake alongside emails, Google Docs, Word files, PDFs and images. A conversation started with one model could continue with another.

## A workspace of your own

Open Warb and you’ll see a ring of planets around a canvas. Each planet represents a **domain**, an area of your life or work with its own material and priorities. Music, mathematics and software engineering occupy three of mine.

Going through 427 of my notes yielded 26 recurring types, including sources, questions, principles, plans, practices and logs. Each domain can add types of its own. A music session might produce a recording, a few observations and a synthesizer patch. A custom Patch type could give you fields for the instrument, oscillator settings and effects chain.

You can put all three on the canvas, pull in a mathematics note on oscillators and save the arrangement as a **Formation**. Open it next week and the desk is laid out as you left it. If you corrected an equation in that note while working on a software project, the correction is there too. It’s the same note.

Each domain also has a **charter**. That’s where you describe what you’re trying to accomplish, which decisions you’ve settled and how you’ll judge the work. In my private build, writing a charter can be enough for Wultron to create an agent responsible for that domain. You can change its responsibilities as you go.

## Giving Wultron a job

Here’s an experiment I’d like to run across those three domains.

> Every Friday for a month, give three teams the same reference track. Have each team recreate the opening in Logic Pro. Let them keep everything they build from week to week. Give me the recordings without telling me who made which.

Wultron can assemble the teams, write their system prompts, assign tools and come back to me about the rules. Can they use samples? Does each team get the same compute budget? Can they borrow an instrument another team made last Friday?

One team might put a musician in charge and have a programmer build the tools it asks for. Another could give several agents the same passage to analyze independently. A **council** preserves each member’s answer alongside the synthesis, so you can see who heard a second instrument and who thought it was an effect on the first.

By the fourth Friday, I’d have twelve recordings to judge blind. I’d also have a month’s worth of patches, code, session notes and inference costs. I’d want to hear what the team that spent its first week building an instrument could do with it by week four.

I’ve had coding agents compete on separate Git branches to implement the same feature, supervise one another and review each other’s work. One of the more successful arrangements so far has been a religious institution presided over by a pharaoh.

## What an agent can do

Four agents work on PokerAIO. The agent studying how people use a feature can consult the original proposal, the iOS packaging history and the work of the agents handling releases and promotional posts.

Other jobs are small enough to specify in a sentence.

> Every Sunday, check arXiv for new papers on poker agents. Skip anything you’ve already sent me. Put the rest in my research notes with a short account of how each bot was evaluated.

A job like that needs a clock, access to arXiv and a record of what it’s delivered. It can spend the rest of the week idle. For work triggered by edits, one version of the scheduler waits ten minutes after you stop writing and ignores changes the agents make themselves. Otherwise an agent filing its findings can give itself another assignment.

Across builds, Warb has connectors for 27 services, including GitHub, Google Drive, Spotify, Zotero, Strava and YNAB. Its MCP client lets agents use tools exposed by other servers. Some connectors still need testing with live accounts. In personal builds, agents have monitored listings, bought rare Supreme pieces and executed stock trades.

A local program or web service can become a tool by giving the agent a way to call it and deciding what it’s allowed to do. Inside Warb, Wultron can append an entry you can undo, propose edits to your writing and read your journal for a daily report. It can’t write in your journal.

## What Wultron learns

Alongside the knowledgebase you maintain, Wultron builds one about you and another about its own performance. You can inspect and correct both under **You Knowledge** and **Harvest Knowledge**.

Request a daily report and Wultron consults recent conversations, journal entries, outstanding commitments and the priorities in your charters. You can mark an observation *Useful*, *Wrong* or *Didn’t care*. The last two deserve separate buttons. An observation can be entirely accurate and still be something you’d rather never hear about again.

I’d also like an assistant to be able to tell me when I’ve spent three weeks talking about making music and very little time making it. If the only evidence it has is our conversations, I can sound remarkably productive. Give it the session logs and recordings and it has a much better basis for an opinion.

That’s where the work on the data lake pays off. Grok has X. Meta can build integrations for Muse around Instagram and Facebook. Google has Gmail, Drive and Calendar. OpenAI and Anthropic have their chat apps and coding tools. Where I’d give my own setup the edge over an assistant like dots is in how much work I’ve already done to get my history out of all those places and organize it around me.

I can give a model released this morning access to work I did ten years ago.

## Developing Warb inside Warb

I once asked Wultron to go through my workspace and identify jobs I was already doing often enough to delegate. It came back with 35 candidates, evidence for each and an account of where it had stopped reading.

It could see only the last 30,000 characters of each conversation. It couldn’t open a domain’s charter. That day we gave it access to the charters, let it page through entire conversations and raised the reading budget from 480,000 to 1.6 million characters per turn.

Three agents can review a draft while you’re editing it. Warb records the revision each read and checks proposed edits against that revision. The SQLite desktop vault and the PostgreSQL server use the same TypeScript code to decide whether a change is valid. Both build the workspace from a history of accepted changes.

Giving every model everything on every turn gets expensive quickly. Warb supplies a catalogue of titles, types and IDs. For large assignments, **Study** can divide up to 40 million characters among less expensive models and return quoted passages with their locations. The main model can then open the surrounding text.

Even the clock was costing money. Putting the time near the beginning of each request kept changing the portion of the prompt the provider could otherwise cache. Moving it alongside the latest message let the provider reuse the instructions and reference material.

Warb tracks API costs by model and job. I’ve spent over $250 in some months and around $20 in others. I also run Qwen 4 locally. With the same material and assignment, I can change the model, system prompt, reading budget, available tools or review process and compare the results.

I’d take my setup over OpenClaw for experimenting with how agents work together. I can try a procedure from gstack, pstack or Matt Pocock’s skills on a separate branch of a familiar project. If it works, it can become part of a standing job. If a tool is missing, a coding agent can implement it in Warb’s own repository and submit a pull request.

I’d give xQc a build for his vibe coding streams. Let chat propose features for a game, give three teams of agents the same starting build and play all three versions on stream. Pick the controls from one and a mechanic from another. I’d watch the merge.

## What carries over

At work, requirements live in tickets and documents, implementation lives in Git and an increasing amount of engineering judgment lives in conversations with coding agents. The next time someone proposes a change, the most useful thing in the company might be the conversation in which another engineer tried it six months ago.

Pointer already extracts sessions from Cursor’s local database. I’d like to give developers a personal knowledgebase and let them contribute selected sessions to a shared one, linked to the relevant issues and branches. The equivalent of a note revision here is a commit. You could open the exact version of the code the engineer and the agent were discussing.

There’s a more personal use for the same separation. I’d like to be able to give someone my entire music workspace, complete with its charters, agents, tools and Formations, and let them supply their own recordings. I’d happily install someone else’s.

---

A week spent selling Warb is a week I could spend using it. Most of the ideas worth building have come from the latter.

One of the people I’ve given a private build to is coordinating dozens of agent swarms to turn experiments from the sandbox into features other people can use. He could use a hand. If you’d like to contribute, get in touch and I’ll introduce you.

I’m also happy to walk you through my workspace. Bring something you’re working on.
