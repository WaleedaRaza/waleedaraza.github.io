# LIBXNDR — A Case Study

I’ve been a reader since I was young, but the way I read has changed considerably.


I still spend weeks, sometimes months, reading a few works of fiction at a time. With scifi, historical or philosophical fiction, fantasy and manga, part of the enjoyment is how long I get to spend in those worlds.

With nonfiction, I’m usually reading about something or seeking a specific piece of knowledge or perspective, so I tend to go through it much faster than fiction. It could be a technical problem, a market, a person or a question about human behavior. I’ll skim several books on the subject, read a few sections closely and mark others to come back to. By the time I do, I usually have better questions.

[LIBXNDR](https://libxndr.com) is an app I built to make finding, reading and sharing books easier and more fun for my friends and me. With recent implementation centered around a way to search the entire library with a question and get back specific passages from several books.

## Origin

My dad gave me a Kindle Scribe for my 19th birthday. While digitizing my library, I built a tool to find PDFs online and import them onto the Kindle using the DuckDuckGo API, some good old-fashioned web scraping and a browser-to-terminal pipeline.

The first website was a dashboard of a few hundred links. At a friend who I frequently argue/debate withs suggestion, the sourcing tool became part of the site. Anyone could now build a personal collection and contribute copies to the shared library.

That’s where the name LIBXNDR came from. In Ancient Egypt, the Ptolemies set out to collect every book they could get their hands on, assembling one of the largest libraries of the ancient world in Alexandria. Books carried aboard incoming ships were taken ashore and copied. Their owners got the copies. The library kept the originals and catalogued them under [“From the Ships.”](https://api.pageplace.de/preview/DT0400.9780191549212_A23535049/preview-9780191549212_A23535049.pdf#page=28)

On LIBXNDR, contributions are voluntary(lol), but shared accumulated knowledge and the words actually on readers eyes filling the library are the goal. It remains to be told if both Libraries share a similar fate


## LIBXNDR

**The library** has over 400 books to browse. Some entries link to external PDF sources. Others have copies you can read or download directly. You can save books to your own collection and contribute your finds to the shared library.

**The Finder** searches the web for PDFs of up to 50 books at a time. Paste your reading list under the eye icon. For each title, it ranks the files by checking the author, title and page count against known editions.

**The reader** supports highlights, annotations and conversations about the text. You can ask a book a question and open it to the relevant page, or select a passage and discuss it in the context of your notes. **Flow**, or *brain rot mode* as we call it, is based on those words-per-minute tests on YouTube. You can read one word or several at a time, set the pace or listen along with synchronized narration.

**Public annotations** give you a way to discover other readers. Follow one back to the person who wrote it and you can browse their shelves and see how they fared in **Name Ten Books**, named after the viral “Name 10 Books” clips (shout out Matan Even, ily).

Submit ten books and a council of language models weighs in on your taste. You get a verdict, badges and an eleventh recommendation. Part of the scoring comes from how unusual the 45 pairs on your list are, given each book’s popularity. You could pick ten bestsellers and still be the first person to put two of them together.

## Why Don’t You Read?
A lot of people have told me they wish they read more, usually attributing their inability to do so to a deteriorating attention span.

I'm curious how much of that is a consequence of what's available to them.

Between Instagram Reels, TikTok and YouTube, an extraordinary amount of computational power goes toward understanding your interests and delivering media that appeals to them. Recommendation systems like ByteDance's Monolith algorithm have access to incredibly rich representations of both the individual and the content they consume.

Imagine having that infrastructure dedicated to literature.

There are entire fields of study dedicated to things you might have taken a passing interest in, historical accounts of circumstances you find yourself in today, and authors who have spent their lives articulating thoughts you've struggled to communicate.

How much of that literature are you likely to encounter?

Making books readily available is relatively easy. Developing an understanding of their contents, their relationships to one another and their relevance to an individual is where much of the experimentation behind LIBXNDR has taken place.
## Data, Taxonomy and Retrieval

Ask ChatGPT about a book and it may know the reviews, chapter summaries and Reddit discussions better than the book itself. Unless the model has access to the text, it can’t check its answer against what the author actually wrote.

**Talking to a book.** LIBXNDR uses retrieval-augmented generation (RAG). Local models, including Qwen 4, process books in advance, organizing passages by subject and speaker and linking claims to their source pages. When you ask a question, the assistant uses that structure to retrieve the parts it needs. You can check its answer against the original pages without loading the entire book into the model’s context.

**Searching across books.** The aim is to ask one question and open several books to the sections that answer it. One experiment on my RTX 4080 Super involved generating questions for 7,101 passages across 40 books. That took about 4.4 hours. Matching questions to questions helps when the reader and the author use different terminology.

**Comparing authors.** Of 200 proposed connections between books reviewed by hand, 94 held up. The most common error was treating two authors discussing the same subject as if they were making the same argument.

## The Potential

A student can paste a semester’s reading list into the Finder and look for free copies of every textbook on it. The Finder checks whether a PDF matches what's likely to be the book, and will provide you either to a link where someone's hosting it, or a 'fair use' copy. Read anything you can use the tool to find, share a worthwhile read to the library and any notes you find meaningful, and I'm happy with you as a user.

For readers, recommendations could get as specific as a single paragraph. A friend could pin a book to their profile with a note about why they recommend it. Open the note and you’re on the page they marked.

## A Personal Library

The original library ran on a web search, a PDF parser, a ranking algorithm and somewhere to store the results. It’s a fairly simple project to recreate. The experiments with local models came later.

[LIBXNDR](https://libxndr.com) is deliberately niche. It spreads by word of mouth, and a few submissions have been turned down to preserve the quality of the library. If you have a reading list you’d like to contribute, send me the link. 

Questions about the technology, how the books are sourced or the legal and ethical implications of are fully welcome.

The Library of Alexandria is probably best remembered for [the fire](https://www.history.com/articles/library-of-alexandria-destroyed). Maybe this one burns down too.

Most of the books could be found again. What I’d miss are the notes people left in the margins, the pages they bookmarked, the badges they earned and the reasons they gave for recommending a book to someone else.

If there’s a book you’d like to bring to the library, leave a note in it.
