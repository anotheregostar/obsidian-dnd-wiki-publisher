# Obelisk — campaign wiki and Companion

**A player-friendly guide to your campaign's living history.**

[Open the campaign wiki](https://anotheregostar.github.io/obelisk/) · [Find a session](https://anotheregostar.github.io/obelisk/sessions.html) · [Search](https://anotheregostar.github.io/obelisk/search.html)

> **What's ready?** The online wiki is available now. This manual describes the tested [Companion v6 / publisher preview source](https://github.com/anotheregostar/obsidian-dnd-wiki-publisher/tree/wedge/obelisk-companion-20261225), not the publisher's older default branch. Companion and the local publisher tools are separate preview features. The bot has not been installed in Discord, and the wiki does not automatically publish whenever the campaign vault changes.

## 1. Start reading (no installation)

Open [Obelisk](https://anotheregostar.github.io/obelisk/) in any web browser, including your phone. You don't need Obsidian, a GitHub account, or the original campaign files.

![Vault Hub in Obelisk. Candlekeep and Waterdeep have large illustrated campaign cards, with the navigation bar across the top.](docs/user-guide/wiki-home.webp)

*The Vault Hub from the published website. Choose a campaign to begin, or scroll to the party and recent-session cards.*

1. Select **Candlekeep** or **Waterdeep**.
2. Open the campaign's recent session or party page.
3. Click a character, quest, item, location, faction or event to learn more.
4. Use **Campaign Wiki** in the upper left to return to the Vault Hub.

### What can I look up?

| You're looking for… | Where to go |
|---|---|
| What happened last game? | **Sessions** → choose a campaign → **Session summary** |
| More detail about the story | **Long summary**, or the campaign's chapter pages |
| Your character's history | Party page → character → **Player Journals**, **Timeline**, **Relationships**, **Backstory** |
| An NPC you remember | **Search** or the **NPCs** list in the campaign sidebar |
| Tasks, objectives and rewards | **Quests**; check the recorded status, objective checklist, promised and received rewards |
| Who has an item or where it was seen | **Items**; the stored holder is the recorded value, not necessarily real-time custody |
| Where the party has been | **Locations**, **Events**, and session timelines |
| People and their loyalties | **Factions** and relationship views |
| A portrait, location image or other artwork | Open the note's image gallery; use its arrows and **Expand** where offered |

The site is a **read-only** record of reviewed notes. It doesn't change the game or the original files when you open a page. Information is only as complete and current as the published notes.

## 2. Catch up before the next session

Click **Sessions** at the top. This opens the session archive.

![Session archive with Waterdeep selected in the Campaign filter, chapter and date controls, and session summary and long summary buttons.](docs/user-guide/wiki-session-archive.webp)

- Choose a campaign, then optionally a chapter or date range.
- Click **Session summary** to see highlights and key events.
- Click **Long summary** for the detailed story.
- Expand a session's **player journals** row for character perspectives.

Start with the session summary if you only have a few minutes. Use the long summary for the full recap, and a character's own journal to remember their perspective.

## 3. Search and explore

Click **Search**. Enter a name or a few words you remember. You can search titles and the text of rendered pages, not just exact note names.

![Searching for Dragonstaff in Obelisk, with campaign and page type filters and matching item, quest and event cards.](docs/user-guide/wiki-search.webp)

Narrow results using **Campaign** and **Page type**. Open a result and follow the coloured wikilinks to related notes. On wide screens, the left-hand campaign sidebar groups pages by type; use its title search to find a page within the campaign. The **On this page** section on the right jumps to parts of the open note.

Use **Save page** on pages you'd like to return to and **Saved pages** in the top navigation. Saved and recently visited pages are stored in your browser; they don't change the campaign, and aren't synced to other devices.

### Character pages and relationships

![A character's Timeline tab with dated scenes and expandable entries. Other tabs show Player Journals, Relationships and Backstory.](docs/user-guide/wiki-character-timeline.webp)

Open **Timeline** to see the character's recorded significant scenes. Expand a scene for its details. **Player Journals** initially shows the five most recent entries; show more where available. **Relationships** shows recorded relationships rather than guessed attitudes. The graph's controls let you explore connected characters, switch between graph and list, pan/zoom, select an entity and open its note. Different note types may have different available sections.

## 4. A few things worth knowing

- **Old information:** Check the release date in the header. If newer notes exist in the vault, wait for their reviewed wiki release; the update is not automatic yet.
- **Missing information:** The site contains the rendered, approved snapshot, not every file in the vault. A missing link, unsupported block, unknown status or incomplete history is not proof that something never happened. Tell Brian which page seems incomplete.
- **Mobile:** Use the navigation and search on smaller screens; large tables and relationship views may be easier on a wider display.
- **Spoilers:** This is currently a public website with the previously approved DM summaries included. Do not assume a page is private or link it to someone avoiding spoilers. A richer DM-only hiding workflow is planned, not currently guaranteed for every note.

---

# Obelisk Companion — Discord preview

**Status: tested locally, not live in Discord.** The [Companion preview branch](https://github.com/anotheregostar/obsidian-dnd-wiki-publisher/tree/wedge/obelisk-companion-20261225) contains the source and setup details. The version-matched public data pack still needs separate approval and deployment, followed by a private Discord test.

When enabled, Companion will answer questions in an authorized campaign channel using the published website. It uses the recorded notes first, not an outside story guide, and includes a link to the source. You don't need to know the exact wording of a question.

### What you can ask (after setup)

Type `/ask`, enter your question, and submit it. The response is private to you by default; select **share** only when you want it visible to the channel.

| Example | What the preview can show |
|---|---|
| What happened last session? | Latest recorded recap and key events |
| Give me a quick briefing before tonight's game | Recorded highlights, active quests and next steps |
| What quests are still active? | Quest cards, objectives and recorded statuses |
| What leads haven't we investigated? | Explicit open threads, not guessed missing clues |
| Who has the Dragonstaff? | Recorded holder and the relevant item note, with uncertainty if custody isn't verified |
| When did we last meet Jarlaxle? | Dated records and links |
| Show Cote's timeline | Published character-scene entries |
| Show me pictures of Trollskull Manor | Existing published artwork, not generated pictures |
| Show the key events renderer for last Waterdeep session | Published renderer rows as Discord cards |
| Show the quest checklist | A follow-up question asking which quest |

If Companion can't tell who or what you mean, it can show choices. Choose a number or add more context. You can use reviewed shorthand (such as “the Stone” in Waterdeep), common spelling mistakes, follow-up questions like “Who has it now?”, or “clear context” to start over. The short-lived context expires after ten minutes. If you change channels, campaigns or the release updates, you may need to repeat the subject.

### Shortcut commands

| Command | Use |
|---|---|
| `/ask` | Ask an ordinary question |
| `/who` | Look up a character, NPC or faction |
| `/quest` | Look up an objective and progress |
| `/recap` | Read the last or a specific dated session |
| `/relationships` | Find relationships toward or between entities |
| `/search` | Find related published records without AI |
| `/view` | List or select a published note's display sections |
| `/ob-status` | Check the wiki revision Companion is reading |

With `/view`, enter the note name first and leave the renderer field blank to list available views. Select one by name or number. Longer records use Prev/Next buttons, or ask “next page”. For interactive graphs and the complete page, follow the wiki link. Discord displays native cards, lists and images; it does not run the website's interactive controls.

**Example from an actual offline test (no Discord deployment):**

> **Question:** What level is Cote?  
> **Local preview answer:** Cote — Level: 5  
> **Source:** [Cote's published character page](https://anotheregostar.github.io/obelisk/n-843892b9ccdf516851621b9d.html)

This is a demonstration of the current indexed release, not a live bot screenshot.

### Privacy and limitations

The candidate deliberately excludes DM summaries, explicit private sections and separate real-player identity fields from the bot's index, even though the public wiki includes the currently approved DM summaries. It will not reveal unpublished vault material. It doesn't monitor ordinary Discord chat, edit notes or invent what wasn't recorded. A public source link is not proof that an answer is complete.

Optional AI assistance is **off by default** and not needed for most questions. If separately enabled later, complex questions may send a limited question and public excerpts to Cloudflare. It will have no paid fallback. Use `/search` or set `ai` to false on `/ask` to avoid optional synthesis.

The separate question-quality logging option is also **off by default**. If enabled in the future, players must be informed. It keeps bounded question and answer previews in private operator storage, with best-effort removal of recognizable sensitive details and a default 30-day retention. Ordinary chat is not captured. Please do not put personal information in campaign bot questions.

---

# For the campaign owner

You don't need these instructions to read the website.

## 5. What's the difference between the vault, publisher and website?

| Component | Purpose |
|---|---|
| Private campaign vault | The original Obsidian notes, templates and reviewed canon. Keep editing and reviewing here. |
| Wiki Publisher | Reads selected notes and creates a separate web-readable copy. It does not alter the vault. |
| [Obelisk hosting](https://github.com/anotheregostar/obelisk) | The approved generated website people open in their browsers. |
| Companion | Reads only an approved, matching published release and answers in Discord after setup. |

### Make a safe local preview

The publisher is a source-only tool. These steps apply to the tested [publisher/Companion preview branch](https://github.com/anotheregostar/obsidian-dnd-wiki-publisher/tree/wedge/obelisk-companion-20261225). It requires an installed Node.js 22 or later and a local checkout of that reviewed version. The Obsidian plugin is a desktop development preview, not installed by this guide; the packaged image-processing dependency also needs to be prepared for the target computer.

If the plugin is installed in a test vault, open **Settings → DnD Wiki Publisher**, choose the existing asset folder (`z-Assets` for this vault) and a separate output directory outside the vault. From Obsidian's command palette use:

- **Review Active Campaign Inventory** to count supported pages and notes needing review.
- **Preview Active Campaign (private DM)** to render a campaign locally for review.
- **Validate Wiki Export (active note, players)** to check one note without publishing.
- **Export Active Note (players)** or **Export Active Note (dm)** for a local copy of the open note.

A DM preview can contain spoilers and must stay private. These commands never publish online.

For a maintainer who already has the source checkout and Node installed, open a terminal in the publisher folder and run:

```powershell
npm ci
node --import tsx cli/main.ts --help
```

Then, for example, preview one reviewed campaign in a **new** folder outside the vault:

```powershell
node --import tsx cli/main.ts --vault "C:\path\to\DnD-Campaigns" --audience dm --campaign Waterdeep --campaign-preview --out ".local/core-preview/review-new"
```

Replace the sample vault path and choose an unused output folder. Inspect the rendered notes, missing or blocked pages, pictures and links. The preview server described in the project's existing README/source can serve an isolated local preview; it is not public hosting.

### Update the online site

1. Review and approve the vault changes first.
2. Build a new private preview from that exact reviewed version.
3. Check the rendered notes, links, pictures, search results and spoiler scope.
4. Run the release checks and test the web copy on desktop and mobile.
5. Deliberately approve publication of the checked files to the public hosting repository. Keep the last working site if checks fail.

The private vault's GitHub **Campaign wiki manual dry run** workflow currently verifies a pinned earlier snapshot and produces a private artifact only; it does **not** publish new vault commits. The public staging scripts intentionally restrict publication to their reviewed snapshot. Do not bypass those checks or copy an entire private vault into the hosting repo. Automatic deployment and general-purpose DM-only filtering still need to be configured and verified.

### Try Companion before deployment

The technical [Companion README](https://github.com/anotheregostar/obsidian-dnd-wiki-publisher/blob/wedge/obelisk-companion-20261225/companion/README.md) has the checked local indexing, QA, setup and private-test deployment steps. Use the source-only preview branch and a clean copy of an already-public approved generated release, never the original private vault or transcript folder. A local test uses no paid AI and doesn't install a Discord app.

The owner still needs to approve a version-matched Companion data release, configure a private Discord test channel and restricted application, set up the free-host endpoint and test commands with real hosting limits. Do not enter credentials in this guide, publish private logs or enable AI/logging until those separate decisions have been made.

## About the pictures in this guide

The four website screenshots were captured in a browser from the actual published site's matching public release (hosting commit `208af86`, December 25, 2026), not a mockup or private vault. Search, session filtering and character tabs were exercised. Companion examples are from the separate local preview; no Discord interface has been deployed.
