# UX: one page

**Who comes.** Someone in the head office of a franchise. They have brand rules, a list of locations and a pile of texts those locations published. They have no time to read about a project.

**Two tasks**
1. *One text, now.* "Is this post all right?" Under 20 seconds, no set-up.
2. *All locations.* "What do we have to fix, and where?" Three short steps, then an overview.

**The shape.** A desktop work tool, not a website: a tracker's shell and lists for the many texts, a writing assistant's editor for the one text. People who use such tools know what a row, a filter chip or an underline does.

## Measurements

| Part | Built as |
|---|---|
| Shell | Sidebar 244 px on a grey ground. The work area is an inset panel: 8 px margin, 1 px line, 8 px radius. It fills the window, only lists scroll |
| Sidebar | Entries 30 px high, 16 px icons, 13 px medium. Top: set-up name with its menu, search, add a text. Foot: about, language, appearance, fold away |
| Page head | 48 px: icon, name or path, round tabs with counts (28 px), actions on the right. Below it a 44 px filter bar |
| List | Group heads 36 px, sticky, tinted, with icon and count. Rows 40 px: bars for weight, round status icon, name, short result, chips, amount, date |
| Panels | 380 px beside the list for one text, rule or location. 288 px for the properties of a location |
| Editor | Text column up to 700 px, 17 px on a 1.8 line. Lines under words 2 px. Beside it 380 px with two tabs of 44 px |
| Cards | One line of 44 px, or open with a 3 px edge in the colour of its underline |
| Type | Inter. 13 px in the frame, 15 to 17 px to read, inputs 16 px on phones. Weights 400, 500 to 600 |
| Colour | Neutral greys, near-black for the one main button. Brick only for what must be fixed, amber for should, blue for a question to a person, green for done. Always with an icon, a word or a number |
| Corners, lines | 6 px controls, 8 to 12 px panels, 1 px lines. Shadows only on what floats |

**First screen, exact words.** Editor: *Paste a text one of your locations published, or write one.* Below: *Or open an example*, three rows. Beside it *What should be checked?* with *Words to avoid / Names, spelled right / Most words in a sentence / German texts say / Tone, in one sentence (optional)*. Button: **Check text**. Under it the remaining requests and what is sent.

**How it behaves**
- Exact rules run while somebody types. The button checks the fields, moves to the suggestions and starts the tone check if there is a tone rule. Later tone checks have their own button.
- The cursor in marked words opens their card. A click on a card highlights its words. **Accept** puts the new words in, with undo. **Dismiss** puts the remark away, and it can come back.
- Remarks about tone move along with their words. If those words change, the remark is gone.
- A location opens as `/overview#id`, a rule as `/rules#id`, a text as `/texts#id`. Back closes it.
- Ctrl or Cmd K finds pages, actions, locations and texts.

**States**

| State | What the visitor sees |
|---|---|
| Loading | Grey rows until the browser storage was read |
| Empty | Icon, one sentence, the button that begins, and the example |
| Running | Real steps with a count ("Request 2 of 3"), and Stop |
| Result | Number of points first, then one open card |
| No result | "No problems found in this text", which rules looked at it, and whether the tone was read |
| Nothing checked, too little to judge | Two answers of their own. Never shown as "no problems found" |
| Error | Next to the field, with what to do. Input stays |
| Limit reached or tone off | One line. Everything except tone keeps working, and so do the examples |
| Example open | A strip on every page: everything made up, with the way back |

**Smaller screens.** Under 1100 px the panels cover the page and close again. Under 1024 px the sidebar is a drawer. Under 900 px the suggestions come as a sheet from below, opened by a tap on marked words or by the bar at the bottom. On phones rows have two lines and controls are at least 40 px high.

**What we leave out.** No score, no ranking of locations, no percentage of "compliance", no invented activity. Within a group, locations are in alphabetical order. Results of the test sets are on "How it works".
