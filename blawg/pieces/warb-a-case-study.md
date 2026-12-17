# Warb

Warb is a personal knowledgebase and an environment for running agents. It’s my primary coding environment and where I write, study and keep a journal. A project can have its own sources, model conversations and several agents working on different parts of it. They keep working between visits. Sometimes I’ll open Warb to talk through something that came up at work, mention a text or a calendar entry, and find that an agent has already spent time on it.

The public app contains a subset of the capabilities in my personal builds. [warbspace.com](https://warbspace.com/)

## Origin

The first experiment took three folders and a coding agent. One folder held material from my Obsidian vault, another held instructions for reading it, and the third received the agent’s work. Changing the instructions gave the same collection another use. There were thousands of notes to work with, accumulated over more than a decade.

Warb needed a custom data lake once the material extended to emails, PDFs, Google Docs, Word files, images and conversations across model providers. A Chrome extension and an API brought in model chats and messages from Telegram bots. A conversation could continue with another model, keep its history and sit alongside the project it concerned.

How to organize all of that became a standing job. One agent works on file organization and taxonomy. Another supervises it and presses for better proposals for the underlying data structures. They’ve taken to teasing each other over which of them has two jobs. One early pass through 427 personal notes yielded 26 recurring types. Those types carry different fields and instructions. An agent reading a poker hand needs the positions, stacks and bets. One reading a synth patch needs the oscillators, filter and envelope.

The interface started in a design gallery and developed on top of V1. Warb’s domains appear as planets. Pull a conversation and a document out onto the canvas and you can write beside them. An agent returning with a contribution can fly to the center while the draft is open. The browser version supports the same spatial editing interface as the desktop app. One private build also traded some account security for access in environments where the usual domain was blocked.

## Workspace

| Component | What it does |
|---|---|
| Planet and charter | A planet holds a domain. Its charter sets out what the domain is for and guides the agents assigned to it. |
| Canvas and Formations | Save an arrangement of documents, conversations, images and editable notes. Each Formation refers to the originals. A correction to a math note carries through to the music and software boards that use it. |
| Drafter and journal | Capture a thought before it has a title or a home. The Drafter can suggest how to split and file it. The journal gives an event and the later reflection on it their own dates. |
| Domain agents | Assign jobs, choose models, supply sources and grant tools. Agents can run on schedules, delegate work, form councils and contribute across domains. |
| Workspace assistant | Consults the vault and work already done by domain agents. It can alert the user to a dispute. Its profiles of the user and of its own conduct are both open to inspection and correction. |
| Agent hub | Shows active agents, token expenditure and remaining context. Ki and chakra inspired the health bars. |

## A day and a month in Warb

Setup begins with an interview about what the workspace should help with. In Da Vinci mode, music, mathematics and software can each have a charter and an ongoing body of work. Ohtani mode starts with one pursuit. A marathon runner can give training, nutrition and recovery their own domains under the same goal. A charter tells an agent why a particular collection exists. The same training log could serve a runner preparing for a race or a student studying physiology.

Consider the runner’s first week. The morning report draws on what the workspace has received so far. After a run, the runner can record the session and put a longer observation in the journal that evening. If a paragraph in the Drafter touches on both training and recovery, Warb can suggest where its parts belong. An agent already following recovery can contribute. A new agent can also form around a subject as it comes up.

A month in, the runner has enough history to judge the reports. Perhaps a daily summary is sufficient for mileage, but a weekly review of recovery needs the journal as well as the training log. Those are separate jobs. Each can have its own schedule, evidence, model and budget. The runner can rehearse the revised review, inspect what it brings back and then schedule it. Someone else could organize the same domains quite differently.

In my Da Vinci workspace, the philosophy domain runs a standing agora. Agents discuss principles from the reading and bring them up again when a decision elsewhere makes them relevant. The music domain works with mathematics and technology on reference tracks. One assignment may call for a function that approximates a sound, another for a procedure that can be followed in Logic Pro. A Formation can put the reference, the math, the patch and the recording together for the next session.

## The agent runtime

A job specifies what an agent is responsible for, what it can consult, what it can change and what it owes on delivery. Four agents work on [PokerAIO](piece:pokeraio-a-case-study), covering marketing and releases, iOS packaging, posts, and analytics and new features. A short-lived agent can take a brief assembled from several conversations and retire after delivering it. With Warb open on the PC and the Mac, an agent can spawn a copy on the other machine. That’s a shadow clone.

Agents can also be organized around disagreement. Council members can receive different sources, tools and budgets, write independently, then submit their work for synthesis. Their individual answers survive the final report. If the workspace assistant flags a fight, the user can open the arguments and see what each agent had to go on.

Some agents in the tech domain spend their entire lives looking for bugs in Warb and proposing improvements. They develop competing branches in Git worktrees, form factions and occasionally disobey direct instructions. Of the arrangements I’ve tried for coordinating Git work, the best results came from a religious institution presided over by a pharaoh.

There’s a practical reason to give these agents Warb’s own repository. Sometimes a job needs an operation the application has no way to perform. A coding agent can implement the missing capability and deliver a pull request. Once incorporated, that capability is available to the next agent with the same need. Deciding when a job needs [a change to the software](piece:what-did-ai-do-to-coding-are-swes-cooked-or-are-they-in-thei) is part of directing the agent. Across builds, Warb has connectors for 27 services and an MCP client. Some connectors still need live-account testing. The private build has traded stocks and bought rare Supreme pieces.

## What goes into a model run

Working on Warb changed how I prompt. A system instruction, a rule for the whole workspace, a job description and a memory all have different lifetimes and reach. A persona affects how an agent approaches an assignment. The job determines which material it gets for this particular run. A writing skill can carry an editorial preference across drafts. A script makes sense when the same mechanical operation needs doing every time.

Suppose a writing agent keeps choosing words its author would never use. For one sentence, edit the sentence. For a recurring habit, give the writing skill examples of the diction the author keeps and the diction they consistently cut. Putting that preference in global instructions would also give it to the agent filing PDFs. A capable model can get considerably worse inside a poorly assembled run. Knowing which part to change has been one of the more transferable results of building Warb.

Ordinary conversations start with a catalogue of note titles, types and IDs. The model opens the notes it needs. Writing mode also supplies the current draft and guide. Warb records the revisions consulted for an answer and can recover earlier conversations about a note after a rename. Study handles up to 40 million characters by distributing the reading across cheaper models. They return passages and source positions so the primary model can inspect the surrounding text.

API spend has been about $20 in some months and over $250 in others. Continuous jobs consume tokens even on days when the chat stays closed. Much of that work runs on Chinese models. Qwen 4 also runs locally. Spending is tracked centrally. Changing the model assigned to a job preserves the domain’s history, so the same books, instructions and earlier results are available for the next run. That’s how I [compare models](piece:ai-models-tier-list) for work they might keep doing.

## Architecture

The October 2026 build shared a TypeScript and React interface between Electron and the browser. Three.js and WebGPU render the spatial workspace. ProseMirror handles text editing on the canvas. SQLite holds the desktop vault, PostgreSQL holds the server vault, and a Node.js service running Hono on Cloud Run handles sync and model requests. Edits are recorded locally before sync. An agent’s proposed change carries the revision it read, so the application can check it against an edit made while the agent was working.

A review procedure from another stack can be tried on a change whose history is already in the vault. The reviewer can consult the original request, the implementation discussion and a previously rejected approach. If the procedure earns its place, it can become part of the standing job. References for this work include [gstack](https://github.com/garrytan/gstack), [pstack](https://github.com/cursor/plugins/tree/main/pstack), [Matt Pocock’s skills](https://github.com/mattpocock/skills) and [LLM Council](https://github.com/karpathy/llm-council).

## Further work

**A knowledgebase for software teams.** Teams already have most of the raw material for a shared Warb workspace. Requirements live in Jira and internal docs, implementation lives in Git, and an increasing amount of engineering judgment lives in coding-editor chats. Pointer already extracts coding-agent sessions from Cursor’s local database. A B2B version could connect sessions developers choose to share to the relevant issues, branches and requirements. Agents could then take standing jobs across the engineering environment. When a requirement changes, one could surface the earlier implementation discussion, identify the affected code and prepare a change for review. A new engineer inheriting an odd exception could recover who needed it and why it survived. WStack is the planned release of reusable runtime components for teams that want to assemble their own setup.

**A marketplace for chartered domains.** A sound designer could publish the charter, note types, agent assignments and starter Formations used to take a reference track into Logic. A musician installing the domain would supply their own tracks and practices. A coach could do the same for a season of training. What the buyer gets is someone’s working method, including the parts that can already be delegated. The hard part is figuring out how much of that method survives the handoff. A second musician should be able to open the Formation, hear what the procedure produced and use it on a track the author has never heard.

**Long-running experiments.** More compute and uninterrupted development time would let several versions of a domain work on the same material for weeks. Music is a good place to start because the results can be heard. Give the agents successive reference tracks and keep the functions, patches, procedures and recordings they produce. An instrument built for the first track might earn its keep on the fourth. A second arrangement of agents might spend far more and leave behind very little worth playing. That’s the experiment I’d fund. At the end there’d be a history of how each arrangement worked, what it cost, and the instruments themselves.
