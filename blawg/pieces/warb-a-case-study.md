[Open Warb](https://warbspace.com/)

Warb is a personal knowledgebase, a workspace for interacting with different models and an environment for running agents. It's my primary coding environment and where I write, study, journal and develop projects. I've used it to conduct research, develop software, trade stocks and buy rare Supreme pieces. Much of the infrastructure behind these operations is the same.

The public application contains a subset of the capabilities in my personal and experimental builds.

**Contents**

- Origin
- Workspace
- Wultron
- Agent Runtime and Integrations
- Models, Context and Inference
- Architecture
- Further Work

## Origin

The first experiment took three folders and a coding agent. One held material from my Obsidian vault, another held instructions for reading it, and the third received the agent's work. Changing the instructions gave the same collection of notes another use. There were thousands of notes to work with, accumulated over more than a decade.

I had to develop a data lake as the material extended to conversations across model providers, emails, Google Docs, Word files, PDFs and images. A Chrome extension and an API brought in model chats and messages from Telegram bots. A conversation started with one model could continue with another, retain its history and exist alongside the project it concerned.

PokerAIO and Libxndr had already given me reasons to explore how models could develop an understanding of somebody from their actions and the information they consume. Warb gave me a much broader collection of data to work with. There is some history to the former experiment in my PokerAIO case study.

## Workspace

Warb organizes knowledge into domains, represented spatially as planets. Each has a charter describing its purpose. Within a domain, objects have types that describe what they contain and how they should be interpreted. An early analysis of 427 of my notes yielded 26 recurring types. These include sources, concepts, principles, ideas, plans, practices, logs and artifacts. Types can have their own fields and instructions; a poker hand and a synthesizer patch warrant quite different representations.

The Drafter is a place to put something before deciding where it belongs. A model can separate several unrelated thoughts, classify them and suggest their destinations. The journal and living log provide a temporal view of the knowledgebase, distinguishing when something happened from when it was written about.

The space between planets is a canvas. A Formation can contain an editable draft, three conversations, two PDFs and an image, arranged however the user wants. Each object retains its identity. The same mathematics note can appear in a Formation for sound synthesis and another for software engineering without making copies of it. When the note changes, both arrangements reflect the change.

There are two approaches to setting up a workspace. Da Vinci mode accommodates the breadth of someone's pursuits; Ohtani mode organizes several domains around one pursuit. I've made workspaces for people organizing their assignments, lifting weights and training for a marathon. A marathon workspace might have domains for physiology, nutrition, training and recovery, with records of actual runs available to the agents concerned with each. My own workspace is organized around a much wider set of interests.

## Wultron

Wultron is the main assistant in Warb. You can open a conversation with it about anything, refer to material from any of your domains, or ask it to commission work from other agents. It can produce reports, conduct research and organize councils. You can also have conversations with other models independently of Wultron.

In addition to the knowledgebase you maintain, Wultron develops knowledge of its own conduct and knowledge about you. Harvest Knowledge and You Knowledge provide ways to inspect and correct that understanding. A correction to a factual observation, a preference about how it should approach a subject and a recurring mistake in its reasoning warrant different changes to what it retains.

The daily report gives Wultron an opportunity to examine the workspace without a specific question from the user. It can surface an observation, something worth investigating or a connection between things you've been working on. Feedback on the report informs subsequent ones.

Domains can develop specialized agents of their own. When a charter is established, agents can emerge around the work described in it. Their responsibilities can be adjusted as the domain develops. Wultron operates across these domains and can consult or commission their agents when a conversation calls for their expertise.

## Agent Runtime and Integrations

A job in Warb can run once or recur on a schedule. Its configuration determines what the agent does, what it has access to and what survives the run.

| Configuration | Purpose |
| --- | --- |
| Objective | What the agent is responsible for |
| Trigger and schedule | What initiates the work and when it recurs |
| Sources | What material the agent can consult |
| Rules | Instructions and constraints on its work |
| Integrations | Tools and external services available to it |
| Model | The intelligence responsible for execution |
| Deliverable | What the agent is expected to produce |
| Knowledge and destination | What to retain and where the resulting work belongs |

I have four agents working on PokerAIO: one on marketing and releases, another on iOS packaging, a third on posts and a fourth on analytics and new features. They have different responsibilities, sources and tools, but can work from the same collection of project conversations and documents. Another agent could be commissioned to examine a particular issue across all four areas and deliver its findings without becoming a permanent part of the project.

Across builds, Warb has connectors for 27 services and an MCP client. The same job infrastructure can be used to monitor a marketplace, work on a repository, collect literature or produce a report from financial data. Some integrations still require live-account testing. In my personal builds, agents have executed stock trades and purchased rare Supreme pieces. The difference between these jobs and one reviewing a collection of notes lies largely in the sources, tools and authority afforded to the agent.

An agent can also commission work from other agents. In a council, members can receive different sources, tools and budgets, work independently and submit their findings for synthesis. Their individual contributions can be retained alongside the resulting report. I've also experimented with agents working on separate Git branches, supervising one another and competing to develop implementations of the same feature. The arrangement that's worked best for some of my Git experiments has been a religious institution presided over by a pharaoh.

Giving agents access to the repository for Warb itself has been particularly useful. If a job requires an operation that Warb doesn't support, a coding agent can develop that capability and submit a pull request. Once incorporated, the operation is available to other agents. Much of my development of Warb now happens in the environment I'm developing.

## Models, Context and Inference

A model is one component of an agent. The rest of its behavior depends on how the run is assembled: system instructions, workspace rules, the agent's responsibilities, job-specific instructions, skills, conversation history, retrieved knowledge and available tools. These have different scopes and lifetimes. A rule governing an entire workspace may be relevant to every agent; the sources for a particular research assignment may only be relevant to that run. A skill can be shared across jobs, and a deterministic operation can be implemented as a script rather than repeatedly entrusted to a model.

Warb ordinarily supplies a catalogue of note titles, types and IDs rather than the entire knowledgebase. Models can open the objects they need, and the context for a writing session can include the draft, its editorial guide and the conversations that informed it. Reads are recorded against revisions of objects. Study can distribute the reading of up to 40 million characters across cheaper models, returning passages with their positions in the sources for the primary model to investigate. This is a way to examine a large body of material without fitting all of it into one context window.

There is a useful distinction between the cost of reading, reasoning and executing. A model that is good at synthesizing findings may be unnecessarily expensive for examining hundreds of documents. A local model may be sufficient for a recurring classification job. The same job can be assigned to another model without discarding its instructions, sources or accumulated knowledge. This gives me a way to compare models on the work I actually want them to do.

There have been months when my API expenditure exceeded $250 and months when it was around $20. Much of the work runs on Chinese models, and I also run Qwen 4 locally. Warb tracks API expenditure centrally. A scheduled agent consumes resources even if I never open its conversation. At a sufficiently large scale, deciding which model should do which part of a job, how much context to supply and how frequently it should run becomes a considerable part of the engineering.

## Architecture

The October 2026 build shares a TypeScript and React interface between Electron and the browser. Three.js and WebGPU render the spatial workspace, and ProseMirror handles text editing on the canvas. SQLite holds the desktop vault, PostgreSQL holds the server vault, and a Node.js service using Hono on Cloud Run handles synchronization and model requests.

The vault is event-sourced. Moving a note and having an agent append to one are both commands evaluated against the state of the vault. Changes are recorded as events from which that state can be reconstructed. An agent's proposed edit carries the revision it read, allowing the application to account for changes made while the agent was working. When the history of my vault reached roughly 56 MB, I introduced snapshot-based loading so the browser wouldn't have to replay the entire history on startup. The data exists independently of its spatial representation.

I've studied and experimented with gstack, pstack, Matt Pocock's skills and LLM Council, among other approaches to working with agents. Warb provides an environment in which I can try a procedure from another stack on a project whose requirements, implementation discussions and previous work are already in the knowledgebase. A useful procedure can become part of a standing job.

## Further Work

### A Knowledgebase for Software Teams

Requirements live in Jira and internal documents, implementation lives in Git, and an increasing amount of engineering judgment lives in coding-agent conversations. Pointer already extracts sessions from Cursor's local database. A shared workspace could connect the sessions developers choose to share to the relevant issues, branches and requirements. An agent examining a change could recover the original implementation discussion and the alternatives considered at the time. WStack is the planned release of reusable runtime components for people who want to assemble their own environments.

### A Marketplace for Working Methods

A sound designer could publish a domain containing its charter, note types, agent assignments, skills and Formations. Another musician could install it, supply their own reference tracks and use the same procedures to develop patches in Logic. A coach could publish the structure of a training workspace without sharing the records of their athletes. The value would lie in how much of somebody's method could be transferred and adapted to another person's work.

### Long-Running Experiments

I'd like to give several arrangements of agents the same objective and let them work for weeks. Music is a good place to start because the results can be heard. Give each arrangement successive reference tracks and retain the functions, patches, procedures and recordings it produces. An instrument developed for the first track might be useful on the fourth. Another arrangement might consume considerably more compute and produce less useful work. We could examine the histories, costs and artifacts of each.

I've accumulated years of personal data whose utility has changed with every generation of models. Notes I wrote before any of these tools existed can now inform research, software and decisions in ways I couldn't have anticipated. I want to see what can be done with decades of such material, particularly as the means by which we collect it develop.

As my understanding of music, mathematics and software develops, an agent concerned with sound synthesis could emerge at the intersection of those domains. It could develop knowledge of its own, conduct experiments, consult other agents and make instruments I could use. I'd like to see how far a workspace can develop its own division of labor and how computational resources can be allocated according to the usefulness of that work.

I want the software I use to develop alongside the things I'm trying to do with it.
