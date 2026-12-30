# The layout

For everyday changes, start with [Business settings](SETUP.md#business-settings) in the setup assistant.
Use this guide to edit the layout by hand or supply a complete replacement.

A layout tells the shop app what an industry looks like: its words, its colours, the stages work goes through, the screens, and
the points of a checklist. It is one JSON object. It holds no code, and the app has no word of any industry in it.

There are two kinds:

- **Changes** to a layout that a pack brings. Most shops need only these. They name what they change, so an update of the
  pack brings what is new and the shop's own changes stay.
- **A whole layout**, for an industry no pack has one for. It starts with `"layout": 1` and has a `name` and its own `screens`;
  every other part can be left out. In `words` it names only what differs from the list at the end.

**How to put one in place.** In Recued, run "Change the layout" to save it as a draft. Then open the app at `#/draft`: it
draws every screen of the draft with made-up data, or says what is wrong with it. Then publish the draft with the same
recipe. Every screen in the shop follows within a minute. The same recipe brings back the one before.

## Changes to a pack's layout

Every part can be left out. The changes are one object and replace the earlier changes as a whole, so keep what should stay.

```json
{
  "name": "Harbour Bikes",
  "words": { "thing": "bike", "things": "bikes", "customer": "rider", "offer": "estimate" },
  "look": { "accent": "#1c7c54", "corners": "round", "font": "rounded", "spacing": "normal" },
  "fields": { "plate": { "label": "Frame number", "capitals": true } },
  "stages": [
    { "id": "received", "name": "In the yard" },
    { "id": "washing", "name": "Washing", "after": "approved" },
    { "id": "inspected", "hide": true }
  ],
  "checklists": {
    "inspection": {
      "rename": { "Front pads": "Brake pads, front" },
      "hide": ["Leaks"],
      "add": [{ "group": "Brakes", "points": ["Lever travel"] }]
    }
  },
  "screens": [
    { "id": "cars", "name": "The yard" },
    { "id": "receive", "hide": true }
  ],
  "pictures": { "keep_video_days": 30, "papers": { "invoice": "Bill" } }
}
```

- **`stages`**: name a stage of the pack by its `id` to rename or hide it. Any other `id` is a stage of your own: say which of
  the pack's stages it comes `after`, and it follows that stage's rules. The pack's stages keep their order. A hidden stage
  still shows while something is in it.
- **`checklists`**: name the points as the pack does. A renamed point keeps its history. `rename` works for a group too.
- **`screens`**: by `id`. What you give replaces that part of the screen, so give a list as a whole.
- **`pictures`**: `keep_video_days` (90 if not said) and `keep_photo_days` (0, which means for good). They count from the day
  the thing leaves the board. `papers` gives those of the pack another heading, by the names the pack has for them. They are kept for good.

### Staff forms and starting screens

Business settings saves extra choices in a screen’s `guidance` object. This Queue Desk example gives staff a clearer
prompt and asks them to check their entry before issuing a ticket.

```json
{
  "screens": [
    {
      "id": "give",
      "guidance": {
        "labels": { "need": "Reason for visit" },
        "required": ["need"],
        "confirm": true
      }
    }
  ]
}
```

Use only the fields offered for that form. Omit a choice to use the usual behaviour. Extra checks apply at staff
entry time and leave the recipe, saved field names and original requirements intact. Keep labels within 60 characters
and leave out braces. One eligible staff screen can have `"first": true`. In Customer Desk, use `"tab": "Contacts"`
on the office screen or `"tab": "My jobs"` on the field screen to set different starting tabs.
The app still checks the person's access and device.

## The parts

**`words`** are what the app says. `thing`, `things`, `customer` and `offer` are used inside the others. The whole list is at
the end; with all of them the app speaks another language. `lang`, such as `"es"`, sets how dates and numbers are written. What a
recipe answers is not the app's to say, so it stays as the pack wrote it: the word after a tap, a reason to refuse, and what was
done. The pages before anybody is signed in, and a customer's link that opens nothing, use the first layout's words and look.

**`look`**: `accent` (a colour, as `#` and six digits), `corners` (`square`, `soft`, `round`), `font` (`system`, `serif`,
`rounded`, `mono`), `spacing` (`tight`, `normal`, `roomy`), and `colors` with `light` and `dark`, each with a `background`, a
`text` and an `accent`. The app makes the other colours from these and refuses two that cannot be read on each other. With
`"logo": true` it shows the file `logo.svg`, `logo.png` or `logo.jpg` that lies beside its settings.

**`fields`** say what a recipe's fields are called and how they are typed, by the field's name in the recipe. Either the
words alone, or an object: `label`; `help`, a sentence under it (the recipe's own if you give none, `null` for no sentence at
all); `long`, a box of several lines; `capitals`; `money`, an amount, written with its cents; `keyboard`, `tel` or `email`;
`options`, other words for the values of a list; `choices`, a recipe whose rows, each with an `id` and a `name`, are what can be chosen, and what a thing has already
stays among them, named by its fact of the same name; `times`, a recipe that gives free times, to pick a day and a time from.
With `times` go `of`, the field that says what the time is for, and `over`, a checkbox that lets a full one be chosen.

**`stages`**, in order, each with an `id` (small letters, digits, hyphens) and a `name`. `"by_hand": false` marks one that is
reached in another way, such as by a customer's answer or by a recipe of its own, so nobody is offered to move there. A stage
needs no button. `tells` is what the customer reads on their page while the thing is there. A stage of your own without it
says what the pack's stage before it says. The last `tells` of all, that it is ready, is left out while the customer still
has an offer to answer. The names of the stages are never shown to a customer.

**`pictures`**, if the industry takes any: `runs`, the recipe that records a picture, and `changes`, the one that changes or
removes it. `papers` names what is read rather than looked at, such as a bill: `{ "invoice": "Invoice" }`, the word its pictures have in `of`
and the heading they stand under. A page of a paper is a photo or a PDF of up to 20 MB. It is shown apart from the other pictures, never goes
along with an offer, and is kept for good.

**`checklists`**, by name, each a list of groups: `{ "group": "Brakes", "points": ["Front pads", "Rear pads"] }`.

## Screens

Every screen has an `id`, a `name`, a `block`, and mostly `on`: the sizes it is for, out of `phone`, `desk` and `wall`. A person
sees a screen only if their key can run its recipes, and a button only if it can run that one. `from` is the recipe a screen
reads, `runs` the one it writes with. Name a recipe by its id, without its publisher.

| Block | What it is | Has to say | Can say |
|:--|:--|:--|:--|
| `board` | Cards in a column for each stage | `from` | `card`, `opens`, `stages`, `every`, `counts`, `empty` |
| `form` | What to fill in, with the camera | `runs` | `from`, `groups`, `pictures`, `button`, `keeps`, `opens` |
| `page` | One thing: its details, what was found, what can be done next | `from` | `actions`, `answers`, `link` |
| `checklist` | Points to mark, with a reading, a note and pictures | `from`, `runs`, `checklist`, `marks` | `pictures`, `then` |
| `lines` | Work, parts and prices, and what the customer is sent | `from`, `runs`, `kinds` | `words`, `taxes`, `sends`, `emails`, `records`, `follow`, `remove` |
| `message` | One customer to write to or call, with the shop's message filled in | `from`, `runs` | `emails`, `carries` |
| `offer` | The customer's own page, behind a link | `from`, `runs` | `asks`, `changes`, `times` |
| `book` | The page where anybody books a time | `from`, `runs`, `groups` | `fields` |
| `album` | People, picture review or personal delivery | `lists`, `from`, `view` | `creates`, `registers`, `changes`, `records`, `closes`, `reviews`, `dismisses`, `suggests`, `scans`, `savesScan`, `contacts`, `publishes`, `emails`, `library`, `profile`, `addsProfile`, `replacesProfile`, `retiresProfile`, `enrols`, `roster`, `directory`, `addsStaff`, `editsStaff`, `leavesStaff`, `returnsStaff`, `staffEvents` |
| `register` | Customer and work records for the office or a field worker | `from`, `view` | [Office and field actions](#customer-and-work-registers) |
| `shortlist` | Shared public questions for a named staff member | `member` | `connection`, `requirement` |
| `service` | A private visit page with customer replies | `from`, `runs` | |
| `signup` | An opt-in form behind a shared link | `from`, `runs` | |
| `gallery` | Approved pictures behind a personal link | `from` | |
| `number` | One big number for a wall | `from` | |

- **`shortlist`** uses the staff sign-in recipe in `member` to determine screen visibility.
  Only a kit with a review contract can request data. `connection` and `requirement` are plain setup hints.
  The layout cannot specify a campaign, a key, a URL to fetch or a decision. Previews stay offline.
  See [Marketing Desk](../industries/marketing-desk/README.md).
- **`opens`**: the `id` of a `page`, `checklist`, `lines` or `message` screen, or of a `form` with `from`. On a board it is what a card opens. On a form it is what is
  opened once it is saved, on the thing whose `id` the recipe answered with; without it, the person sees only the recipe's `say`
  for a moment and stays on the form. Those show one thing, so they get no tab of their own.
- **`from`** of a form: the recipe that reads a thing, the same as its page's. The form is then about that one thing: a button opens it, it starts
  with the thing's `facts` and `values` of the same names, sends the `id` along, and ends on the thing's page. Without `from` a form makes something new.
- **`stages`** and **`every`** of a board: its own columns, where it shows something else than the layout's stages do (a list as above; what
  the board opens goes by the same), and how many seconds one reading of it does, for a board that changes seldom (what people do with its own things is on it at once). A stage with `"hide": true` is
  there only while something is in it.
- **`counts`** and **`empty`** of a board: the name of a field that is `true` in each row that waits for somebody, so the tab says how many there
  are; and what the board says when there is nothing to do.
- **`card`**: names of fields in the board's rows: `title`, `lines` (a list), `alert` (shown as a warning when it is not empty),
  `due` (a date) and `since` (a time).
- **`groups`** of a form: `{ "name": "The driver", "fields": ["customer_name", "customer_phone"] }`. Without them the form has
  every field of its recipe; with them, only the fields they name. A group with `"needs_one": true` asks for at least one of its fields. `button` is the button's name, and `keeps` lists fields that
  stay filled in for the next one. `pictures` is a word that says what pictures taken here show, such as `"reception"`. With the name of
  a paper there, the form takes photos and PDFs, and asks whether the customer may see them.
- **`actions`** of a page, each a button: a `name` and `runs` or `opens`, another screen of the same thing. With both, the button runs the recipe and
  then opens the thing it answered with on that screen. `stages` are
  the stages it is shown in (all of them if left out), `main` the ones where it comes first. `until` is the name of a fact: once the thing has it, the button
  is gone. `once` is the other way round: the button comes with it. Both also look at what the thing `has`. A thing that is over has only the buttons with `"closed": true`, and none once it was cancelled. `stage` is sent to a recipe that
  asks for a `stage` to move to; `"stage": "next"` sends the next one and names the button after it. A recipe that moves the
  thing by itself needs none. `fields` are asked first (`[]` for none; left out, all the recipe has), `sets` are values sent
  along, `confirm` is a question before it is done, and `quiet` puts it at the bottom: `true` for everybody, or a list of recipes, for whoever may run
  one of them, because they do the same in another way. `about` goes with `opens` where what is opened has an id of its own: `"about": "invoice.{id}"`, with `{id}` for the thing's.
- **`answers`** of a page: the button under a customer's question, `{ "runs": "…", "sets": { … } }`, with a `name` for the button and a `title` over
  the question if the app's own words do not fit.
- **`link`** of a page: the words that go with the customer's link when somebody at the shop sends it, with `{link}` and perhaps `{shop}` in
  them. It gives the page a button, for whoever may make such a link.
- **`fields`** of a `book` screen: other words for its fields there, since a customer reads "Your name" where the shop reads "Customer".
- **`emails`** of a `message` or of `lines`: the recipe that sends it by email. Text message and WhatsApp need none: the phone opens them with the words
  already in them, and the person sends it. `runs` is the recipe that notes what was done, for everybody.
- **`carries`** of a `message`: the recipe that sends it by email with its `files` in it, for whoever may run that. Where the customer has a page to open them on,
  the person can leave the files out, and then `emails` sends it. Recued fetches each file over the connection `shop-app`, which the setup makes:
  `GET /recued/<the pack's layout>/<the picture's id>?of=<the form's word>&name=<such as its number>`. It arrives as a file called by what
  `pictures.papers` says that word is, and that `name`. Only papers come that way, and `GET /recued` alone says whether the app is there.
- **`marks`** of a checklist: `{ "value": "now", "name": "Now", "tone": "danger" }`. The tones are `success`, `warning`, `danger` and
  `info`. Points with a mark other than `success` are shown on the page and suggested as lines. `then` is the button at the end:
  `name`, `runs`, `stage`, `stages`.
- **`kinds`** of lines: `{ "value": "work", "name": "Work", "fields": ["what", "hours", "price"] }`. `words` is a recipe that writes the
  lines in the customer's words, `taxes` the one that sets another tax for this one thing than the shop's usual, `sends` the one that sends the offer, `emails` the one that emails its link, `records` the one
  that takes an answer given by phone. `remove` is the value of `do` that takes a line off. `follow` are the steps of a line once
  it is agreed: `{ "do": "ordered", "name": "Ordered", "states": ["accepted"], "kinds": ["part"] }`.

## For a new industry: what its recipes take and answer

The app only calls recipes. It asks by itself who uses a phone, the first time, so "Set up this phone" needs no screen. It fills
in these fields by itself when a recipe has them: `id` (which thing), `seen` (the `revision` the person had on the screen),
`tap` (an id for this tap, so a tap sent twice is done once), `line`, `check`, `clear` (names of fields the person emptied), `link` (the
fingerprint of the customer's link, for the thing with this `id` or the one this `tap` makes), and those of pictures and offers below. A recipe answers with one JSON object.

- **A change** answers `{ "done": true, "id": "…", "say": "…" }`; `say` is shown to the person. When somebody else changed the thing
  since `seen`, it changes nothing and answers `{ "done": false, "why": "first", "who": "Ben", "what": "…", "at": …, "revision": … }`. A
  reason to refuse is the recipe's own error message.
- **A board** answers `{ "rows": [{ "id", "stage", "revision", … }] }` with the fields its `card` names, or as a table section. It has to
  give everything that is open: what is missing counts as gone, and its videos are deleted when their time is over. A row can also
  say `waiting` and `agreed`, as a page does: a card with `"agreed": false` says that the customer said no.
- **A number** answers `{ "number": "12", "at": "Counter 2", "before": ["11", "10"] }`.
- **Free times** answer `open` (false while nothing can be booked), `today`, `clock` (the time in the shop, `2026-12-23T14:05`), `days_before` and
  `days_ahead` (the first and the last day a customer can book), `days` and `rows`. A day has `day`, `away` (how many days from today), `times` (`["08:30"]`),
  `full` (those that are taken), `left` (places on that day), `closed` and `why`. The rows are what can be booked: `id`, `ref` (how a booking names it), `name`, `help`, `price`,
  `price_from` (the price is the lowest one), `until` (its last time of a day), `full` (days without a place for it) and `asks_first`. Beside them `note`,
  `confirms` (the shop confirms each booking), `books` (false where only the shop books: customers are shown none of this), `currency`, `plus` (the tax that comes on top of a price, by its name, where there is one), `shop` and `phone`. Everybody can read it, so it names nobody. When it takes `link`, that booking's
  own place counts as free.
- **A booking** is made with a day and a time as one text, `2026-12-28 08:30`, and with `tap` and `link`. When the place is gone, the recipe answers
  `{ "done": false, "why": "full", "say": "…" }`; `why` can also be `closed`, `time`, `until`, `past`, `soon`, `late`, `service` for what is not offered any more, `offline` where customers do not book by themselves or, for too many of one customer, `enough`.
  The same `tap` again answers the booking it made, with `"already": true`. A customer can type 200 characters in a field, and 2000 in one that is `long`.
- **A page, a checklist and lines** read the same recipe, by `id`. It answers `id`, `title`, `stage`, `revision` and, as far as the
  industry has them: `counts_as` (the pack's stage that the shop's own one follows), `closed`, `cancelled`, `text`, `question`, `waiting` (the customer
  has an offer they have not answered), `agreed` (what they said last), `lines_revision` (a number that any change to the lines raises);
  `facts` (`name`, `label`, `value`); `marks` (`id`, `checklist`, `point`, `label`, `mark`, `note`, `reading`, `by`, `revision`); `lines` (`id`,
  `kind`, `what`, `words`, `part`, `hours`, `quantity`, `price`, `total`, `tax` (what of the total is tax), `state`, `promised`, `of`, `revision`); `pictures` (`id`, `kind`, `of`,
  `caption`, `seconds`, `shown`, `by`, `revision`; a list with nothing in it too, where some can be taken); `offers` (`id`, `version`, `state`, `total`, `currency`, `valid_until`, `lines`, `shown`, `chosen`,
  `chosen_total`, `sent_by`, `sent_at`, `answered_by`, `how`); `story` (`who`, `what`, `at`); `before` (`visits`, `lines`); `has` (what a button's `until`
  or `once` asks for and is no fact, each `true` or `false`); `money`
  (`currency`; `tax`: its `name`, and `added`, which is true where a customer sees prices before tax and the tax as a line of its own at the end; `taxes`, for the recipe of that name: the `field` of it that
  sets each one, its `percent` here and the shop's `usual` one); `values`, what a form about it starts with where that is not a fact. Times are milliseconds, a day with a time `2026-12-28 08:30`, plain dates `YYYY-MM-DD`, amounts text with a point. A line's `state` is `open`, `offered`,
  `accepted`, `declined`, `ordered`, `done`, `returned` or `kept`.
- **A message** is read by `id` and answers `id`, `title`, `stage`, `revision`, `phone`, `email`, `facts`, `text` (the shop's words, with names in
  braces), `values` (what the names stand for; the app adds `{link}`, the page of the thing that `about` names, `{book}`, the page where anybody books,
  and `{shop}` where there is none; `"books": false` leaves `{book}` out), `about` (`screen` and `id`: which thing it is about, and the screen that shows it), `files` (`id`, `kind`, `caption`:
  what the message is about and the customer opens on their page, so without a page only an email that `carries` them is sent), `offer` (true for one that a
  customer can say they want no more of), `told` (`who`, `what`, `at`, once somebody did it) and `closed` with `say` (its reason is over, and which). A line
  of the text is left out when it names something there is none of. What was done is noted with `id` and `how`: `text`, `whatsapp`, `call`, `skip`
  (nothing to send), `never` (no more offers) or `undo` (back on the list). A message with a `stage` the board does not have is on no list: a button of a
  page opens it, and leads back there. `emails` and `carries` get `id`, `to`, `subject` and `body`. `carries` looks the files up itself.
- **Another tax** for one thing is set with `id`, `seen` and the fields that `taxes` names, as percentages; one that was left empty is not sent, and means the usual. The recipe works the lines out again, and a line that was sent is `open` once more.
- **A checklist** is saved a point at a time: `id`, `checklist`, `point`, `label`, `group`, `mark`, `note`, `reading`, `seen`. The answer has
  `id`, `revision`, `mark`, `note` and `reading`.
- **A picture** is recorded with `id`, `picture`, `file`, `fingerprint`, `kind` (`photo`, `video` or `pdf`), `of` (`checklist/point`, or the form's word), `caption`,
  `bytes`, `seconds` and `shown`, and changed with `id`, `picture`, `seen` (the picture's own `revision`), `caption`, `shown` or `remove`.
  An answer with `gone: true` lets the app delete the file, so a recipe refuses to remove a picture that a customer was sent. A recipe that takes off
  a whole paper answers `gone` with a list, the `id` of each of its pictures.
- **An offer** is sent with `id`, `seen`, `lines_seen` (the `lines_revision` on the screen, so no line goes out unseen), `tap`, `pictures`,
  `note`, `valid_until` and `link`, a fingerprint of the customer's link.
  The customer's page is read by `link` alone and answers `offer`, `version`, `state`, `title`, `customer`, `lines`, `total`, `currency`,
  `valid_until`, `over`, `changing`, `extra`, `closed`, `chosen`, `chosen_total` and `shown` (`pictures`, `note`, `shop`, `phone`, and `tax` as it was when this was sent). The answer
  comes back as `link`, `offer`, `yes`, `chosen`, `total` and, if the recipe has it, `name`, which the customer types; a question of up to 500 characters as `link`, `offer` and `question`.
  The same recipe can also answer `shop`, `phone`, `booking` (`state`, which can be `asked` or `cancelled`, `open`, `when`, `starts_at` in milliseconds, `service`, `ref` (its row of the free times), `price`, `price_from`, `plus`, `currency`, `wrong`) and `visit`
  (`stage`, `counts_as`, `promised`, `closed`, `cancelled`), and `papers` (`of`, `number`, `total`, `currency` and `files`: `id`, `kind`, `caption`), with `offer` null while nothing was sent, and `"books": false` where a customer can cancel and not move. The page then shows the booking, how far the thing is, and the
  offer, whichever there is. `changes` takes `link`, `do` (`move` or `cancel`), `when` and `was`, the time that was on the page: when the shop has moved the booking since,
  it changes nothing and answers `"why": "first"`. `times` gives the free times for it.

An industry's own layout can be handed over by a recipe whose id ends in `-layout` and that answers with it.

### Customer and work registers

A `register` screen reads a staff member's data with `from`. Its `view` is `office` or `field`. When a person has both
grants, the office screen includes **My jobs**. Use [Customer Desk](../industries/customer-desk/layout.json)
as the reference layout. The register uses its own data contract and expects the corresponding recipes.

- Office reads include `clients`, `items`, `files`, `notes`, `preferences`, `mine`, `shared` and `who`. The server adds
  the selected setup preset and staff names and IDs. `creates` and `edits` write contacts. `adds` and `changes`
  write linked work. A manager uses `settings` for shared choices, `merge` to combine a reviewed pair of contacts
  and `history` for the team log. The export route reads the office screen again with the caller’s key.
- An office recipe with `register_part`, `register_cursor`, `register_order` and `register_prefix`
  supports server-side search. Its `directory` read must include all contacts, even archived ones.
  Each activity must reference a stored contact. An `items` read accepts the start of a contact ID
  and returns a continuation for the same filter. Records are archived in place. Workshop reads
  newest edits first and reuses older rows only after passing all edits at the last known timestamp
  and matching an unchanged ID and revision. The staff key and layout scope each in-memory copy.
- Field reads return only the caller's jobs, their saved views, the shared field settings and their ID.
  `opensJob` checks assignment before returning the contact details for a job.
  An opted-in phone keeps draft notes and reports by layout, staff key, job and customer.
  Only explicit submissions enter the outbox. Delivery rechecks the current assignment and
  uses the original tap ID, occurrence time and job revision. Background delivery and the
  open app share a lock for each register. A draft signature requires fresh acceptance.
- Both views use `progress` to save a visit stage and a dated note together. They also use `saves`, `notes`,
  `attach` and `download`. Use a separate permission check for each view.
  The file handler checks the download recipe for every original and thumbnail. Field recipes check the caller
  and current job on every request. Personal bookmarks store views or the staff member’s time zone.

An office register with `shareJob` can issue, replace and close an expiring visit link. A `service`
screen uses the customer key. Its `from` recipe returns the public description, time, stage, optional
price and completion report. Its `runs` recipe records customer replies against the same job and page
revisions. The server derives the link fingerprint and checks any customer photo before saving it.
Customer requests leave the office schedule unchanged.

### Albums and private links

An `album` tab has one of three views. `lists` gives `albums` with an `id`, `title`, `open` flag and revision
`seen`. Given the selected `album`, `from` returns `open`, `seen`, `people` and `pictures`. Each row has an `id` and
`seen`. A person has a `name`, `reference` flag and optional `notice` and `marked` time. A picture has `state`
(`new`, `held` or `approved`), `updated`, `caption`, a suggested id in `suggestion`, confirmed ids in `recipients`
(`|id|id|`) and a `blocked` flag. `suggests` can add `photos` by file name and `matches` by photo reference and person id.

- `people` uses `creates` for albums, `registers` to add a person, `records` to record a picture, `changes` for a
  shot note and `closes` to close signup. Each album gets separate picture and reference folders.
- The organiser's optional `library` lists reusable profiles and event membership. `profile` checks the current
  revision and picture. `addsProfile`, `replacesProfile` and `retiresProfile` manage library records.
  `enrols` makes a separate attendee after permission for an open album. Only this event copy enters matching.
  `roster` is a separately granted read of active IDs, names and contacts for import.
- `directory` reads staff and other profiles without an album. `addsStaff` saves an employee without a photo.
  `editsStaff` records details, `leavesStaff` clears reusable references and `returnsStaff` requires new permission.
  `staffEvents` lists albums and active attendee IDs. Workshop resolves only event IDs derived from the selected
  profile and uses `contacts` to withdraw each selected check-in. Setup alone manages account links and revocation.
- Local matching needs `records`, `scans` and `savesScan` on the same tab. Given the album, `scans` returns
  the revision `seen` and two lists of ids, `people` with active references and `photos` awaiting review.
  The server runs the fixed local command and gives `savesScan` the album id, revision, tap and a `scan` JSON
  pointer to the local result. Staff reads resolve this pointer or a previous inline result. The read returns
  `scanned` and the result, with a `matches` map from picture id to proposed person ids and
  lists of unusable references (`excluded`), photos with no detected face (`blank`) or an unfamiliar face (`unknown`).
  Optional `regions` maps each picture id to detections. Each has `box` (left, top, width and height as fractions
  of the upright photo), `people` (candidate ids) and `check` (individual review required).
  An unnamed face can have a `group` number within a scan. `anchors` associates an active guest with a
  confirmed source photo id and box. Naming requires the organiser's `creates`, `registers` and `closes`
  in addition to scanning. Only a tab with `creates` can also use or watch the camera folder configured by the owner.
  Cleanup needs closed check-in and the organiser's delivery tab. An expired event no longer accepts scans.
- A `share` tab with `publishes` can prepare a ZIP. Its `from` result must include current recipient lists,
  active guests, revisions, approval states and explicit `blocked` flags. The download checks the selection again.
- `review` needs `reviews`. It takes the picture id, version seen, chosen recipient ids, caption and approval.
  Each selected portrait is reviewed separately with `scan_seen` for the album revision displayed. Group photos
  and uncertain or unlocated matches require individual review. Optional `dismisses` takes `album`, `id`, `seen`,
  `scan_seen`, `tap` and `guest`. The staff read returns `dismissed` ids (pipe-delimited) to suppress those
  suggestions even after a new scan. Confirmed recipients always take precedence.
- `share` reads a separate `from` with email, released selection, release id and send status. `contacts` corrects
  an address or withdraws a person. `publishes` checks the exact revisions in the preview before making a personal
  link. `emails` sends that link to the saved address.

The customer key alone runs `signup` and `gallery`. The former takes a name, email, opt-in and reference image
at `/join/<link>`. Its `from` returns only an album id and title. The latter takes a separate `/gallery/<link>`
and its `from` returns only the released pictures, checked again for every download. The layout's `fields` supply
the album label, creation prompts, invitation, consent text, confirmation, welcome and scan instructions.
When local scans and the Python helper are enabled, the join page advertises `selfieCheck`. After consent the
page posts only `photo`, `tap` and `consent` to `/join/<link>/check` for a quality result. The server requires
the same check on the exact submitted bytes before it saves a guest reference.

## The words

Values in braces are put in by the app, so keep them. `{thing}`, `{things}`, `{customer}` and `{offer}` are your own words.

<!-- words -->
```json
{
  "lang": "",
  "thing": "item",
  "things": "items",
  "customer": "customer",
  "offer": "offer",
  "back": "Back",
  "close": "Close",
  "cancel": "Cancel",
  "save": "Save",
  "more": "More",
  "change": "Change",
  "remove": "Remove",
  "wait": "One moment…",
  "try_again": "Try again",
  "copy": "Copy",
  "copied": "Copied",
  "choose": "Choose",
  "send": "Send",
  "missing": "Fill in: {what}",
  "not_an_email": "“{what}” is not an email address.",
  "not_a_number": "{what} is not a number.",
  "missing_one": "Fill in one of these: {what}",
  "today": "today",
  "tomorrow": "tomorrow",
  "yesterday": "yesterday",
  "just_now": "just now",
  "paused": "Recued is paused.",
  "behind": "The newest is still on its way.",
  "seen_at": "What you see is from {time}.",
  "silent": "Recued does not answer.",
  "offline": "No connection to the shop’s computer. Points and pictures are kept on this phone and sent later.",
  "board_off": "The board cannot be read. Tell the owner to look at the app’s own key.",
  "to_send": "{count} still to send",
  "storage_unavailable": "This device cannot keep work after closing. Stay connected and save before leaving.",
  "storage_low": "Storage is running low. Send waiting work and free up space before adding files.",
  "storage_temporary": "This browser may remove saved work. Sync soon and keep the original files.",
  "storage_protected": "Browser storage protection is on. Clearing site data can still erase work.",
  "draft_saved": "Saved on phone · Draft",
  "draft_failed": "Draft could not be saved. Keep this page open.",
  "asked": "Waiting for the owner: {what}",
  "asked_first": "The owner is asked the first time you do this. You can go on working.",
  "problem_off": "This is not turned on for you. Ask the owner.",
  "problem_level": "A pack may only read in Recued, so nothing was changed. Tell the owner: in Recued, install the packs this app works with again, with “Read + write”.",
  "problem_paused": "Recued is paused, so nothing was changed. Try again once the owner starts it.",
  "problem_silent": "No answer came. Tap again: it is not done twice.",
  "problem_offline": "No connection, so nothing was changed. This cannot wait on the phone, because someone else may change it first.",
  "problem_busy": "Too much at once. Try again in a moment.",
  "problem_no_address": "The {customer}’s page has no address on the internet yet, so nothing was sent. The owner can give it one in the app’s setup.",
  "problem_ai": "The AI gave no answer that can be used. Try again, or write it yourself. If it goes on, tell the owner.",
  "problem_no": "The owner said no.",
  "problem_moved": "Someone else changed this at the same moment. Look again.",
  "problem_account": "The service this goes to does not let the shop in. Tell the owner: it is connected again in Recued, under “Connections”.",
  "problem_unsure": "It was sent, and no answer came back, so it may be done already. Look there before you try again.",
  "problem_there": "The service this goes to did not do it, and gave no reason. Try again later. If it goes on, tell the owner.",
  "problem_unreached": "Recued could not get the files from this app, so nothing was sent. Tell the owner: in the app’s setup, turn off what sends files by email, then turn it on again.",
  "file_gone": "One of the files is not on the shop’s computer any more, so nothing was sent. Take it off, and add it again.",
  "problem_app": "The app could not do this. Try again.",
  "was_first": "{who} was first",
  "look_again": "Look again",
  "signed_out": "This device is signed out",
  "signed_out_help": "Ask the owner for a new code and scan it with the camera, or paste its link here.",
  "paste_link": "The link",
  "signing_in": "Setting up…",
  "bad_key": "This code does not work any more. Ask the owner for a new one.",
  "who_are_you": "Who uses this device?",
  "your_name": "Your name",
  "name_help": "Your changes are kept under this name.",
  "start": "Start",
  "nothing_on": "Nothing is turned on for this key yet. The owner turns recipes on in Recued, on this person’s contract.",
  "all": "All",
  "nothing_now": "No {things} here now.",
  "find": "Find",
  "not_found": "Nothing matches.",
  "came": "since {time}",
  "due": "for {day}",
  "late": "was for {day}",
  "move_to": "Move to “{stage}”",
  "facts": "Details",
  "what_happened": "What happened",
  "found": "Found",
  "pictures": "Pictures",
  "before": "Here before",
  "before_no": "Said no to",
  "before_done": "Done before",
  "closed": "This is finished.",
  "question": "{customer} asks",
  "answered": "Answered",
  "waiting_answer": "With the {customer}: no answer yet",
  "said_yes": "The {customer} said yes",
  "said_no": "The {customer} said no",
  "picture_take": "Take a picture",
  "picture_choose": "Choose from this device",
  "photo": "Photo",
  "video": "Video",
  "take": "Take",
  "record": "Record",
  "stop": "Stop",
  "done": "Done",
  "light": "Light",
  "camera_off": "The camera cannot be opened. Allow it for this page, or choose pictures from this device.",
  "camera_none": "This device has no camera the page can use.",
  "picture_failed": "The picture was not kept. Take it again.",
  "picture_large": "This picture is too large. Take it with the camera in the app.",
  "picture_format": "This picture is in a format the shop’s computer cannot open. Take it with the camera in the app.",
  "picture_unknown": "This file is not a picture or a video the app knows.",
  "picture_missing": "A part of this did not arrive. Take it again.",
  "picture_gone": "This video was deleted after its time.",
  "picture_waiting": "Waiting to be sent",
  "picture_pdf_large": "This PDF is too large. It can have up to 20 MB.",
  "picture_held": "This goes out once you save.",
  "pdf": "PDF",
  "pdf_open": "Open the PDF",
  "file_choose": "Choose a file",
  "paper_help": "A photo of each page, or a PDF.",
  "video_not_here": "This device cannot record video in the page. Choose one from the device.",
  "phone_full": "This device has no room left. Send what waits, then go on.",
  "kept_here": "{count} kept on this phone",
  "shown": "The {customer} may see it",
  "times_when": "Day and time",
  "times_day": "Day",
  "times_time": "Time",
  "times_more": "More days",
  "times_full": "full",
  "times_closed": "closed",
  "times_none": "No time is free here now.",
  "times_gone": "That time is not free any more. Choose another one.",
  "times_unread": "The free times cannot be read now.",
  "marked": "{count} of {all}",
  "note": "Note",
  "reading": "Reading",
  "write": "Add a reading or a note",
  "not_marked": "{count} points have no mark yet",
  "send_first": "What you filled in is still being sent. One moment.",
  "keep_theirs": "Keep theirs",
  "use_mine": "Use mine",
  "theirs": "{who} marked this: {mark}",
  "lines_none": "No lines yet.",
  "line_add": "Add: {kind}",
  "from_checks": "From the check",
  "add_again": "Declined last time",
  "total": "Total",
  "before_tax": "Before tax",
  "tax_within": "including {amount} {tax}",
  "tax_change": "Change the tax",
  "tax_of": "{tax} for this {thing}",
  "tax_usual": "The usual is {percent}.",
  "tax_own": "{tax} for this {thing}: {taxes}",
  "tax_instead": "{percent} instead of {usual}",
  "no_price": "no price",
  "lines_unpriced": "{count} without a price",
  "hours": "{n} h",
  "decided": "Decided",
  "versions": "What was sent",
  "state_open": "not sent",
  "state_offered": "sent",
  "state_accepted": "yes",
  "state_declined": "no",
  "state_ordered": "ordered",
  "state_done": "done",
  "state_returned": "sent back",
  "state_kept": "kept",
  "words_write": "Write it for the {customer}",
  "words_busy": "Writing…",
  "offer_send": "Send the {offer}",
  "offer_send_again": "Send the new version",
  "offer_pictures": "Pictures the {customer} sees",
  "offer_note": "A word to the {customer}",
  "offer_until": "Valid until",
  "offer_link": "The {customer}’s link",
  "offer_share": "Share",
  "offer_text": "Text message",
  "offer_whatsapp": "WhatsApp",
  "offer_email": "Email",
  "offer_email_to": "Email address",
  "offer_message": "Here is your {offer} from {shop}: {link}",
  "offer_subject": "Your {offer} from {shop}",
  "offer_body": "Hello {name},\n\nHere is your {offer}. You can choose what you want and answer on the page:\n\n{link}\n\n{shop}",
  "offer_scan": "Or let them scan this:",
  "offer_nowhere": "The {customer}’s page has no address on the internet yet, so no link can be opened. Tell them the {offer} yourself, then write down their answer here. The owner can give the page an address in the app’s setup.",
  "message": "Message",
  "message_called": "I called",
  "message_skip": "Nothing to send",
  "message_never": "No more offers",
  "message_never_sure": "Send this {customer} no more offers? They still hear about what is here or booked.",
  "message_undo": "Put it back on the list",
  "message_again": "Send it again",
  "message_next": "Next: {what}",
  "message_open": "Open “{screen}”",
  "message_subject": "{shop}: {title}",
  "message_subject_name": "Subject",
  "message_no_link": "Lines with a link are left out: the {customer}’s page has no address on the internet yet. The owner can give it one in the app’s setup.",
  "message_nowhere": "The {customer}’s page has no address on the internet yet, so nobody can open this there. The owner can give it one in the app’s setup.",
  "message_nowhere_email": "The {customer}’s page has no address on the internet yet, so this goes by email, with the files in it.",
  "message_attach": "Attach the files ({count})",
  "message_attached": "Files that go with it: {count}",
  "answer_record": "Record the answer",
  "answer_yes": "They said yes",
  "answer_no": "They said no",
  "answer_choose": "What did they say yes to?",
  "version": "Version {n}",
  "version_sent": "sent",
  "version_replaced": "replaced",
  "version_accepted": "yes",
  "version_declined": "no",
  "hello": "Hello {name}",
  "offer_yes": "Yes, go ahead",
  "offer_no": "No, thank you",
  "offer_no_sure": "Say no to all of it?",
  "offer_left": "{count} left out",
  "offer_valid": "Valid until {day}",
  "offer_over": "This {offer} is no longer valid. Ask the shop for a new one.",
  "offer_changing": "The shop is changing this {offer}. The new one comes at this same link.",
  "offer_closed": "This is finished. Call the shop if you have a question.",
  "offer_ask": "Ask a question",
  "offer_question": "Your question",
  "offer_held": "Your answer is with the shop. They confirm it in a moment.",
  "offer_not_taken": "The shop did not take this answer. Please call them.",
  "offer_asked": "The shop has your question.",
  "offer_not_asked": "Your question may not have reached the shop. Please call them.",
  "offer_accepted": "You said yes.",
  "offer_declined": "You said no.",
  "offer_thanks": "Thank you.",
  "offer_bad_link": "This link does not open anything",
  "offer_bad_link_help": "It may have been cut off on the way. Ask the shop to send it again.",
  "offer_later": "The shop’s computer does not answer now. Try again in a few minutes.",
  "offer_extra": "This is on top of what you already agreed to.",
  "call": "Call {shop}",
  "book_title": "Book a time",
  "book_send": "Book this time",
  "book_ask": "Ask for this time",
  "book_other": "Something else",
  "book_confirms": "The shop confirms each booking first.",
  "book_confirms_this": "The shop confirms this one first.",
  "book_closed": "The shop takes no bookings here now. Please call.",
  "book_enough": "There are several bookings from here already. Please call the shop.",
  "book_no_more": "The shop does not offer this any more. Choose something else.",
  "book_private": "What you write here goes to the shop’s own computer, and to nobody else.",
  "price_from": "from {price}",
  "price_plus": "plus {tax}",
  "price_open": "The price depends on the {thing}.",
  "field_full": "No more than {most} characters fit here.",
  "booking_booked": "You are booked.",
  "booking_asked": "The shop has your request and confirms it soon. This page will say so.",
  "booking_cancelled": "This booking is cancelled.",
  "booking_over": "This booking is over.",
  "booking_calendar": "Add to my calendar",
  "booking_move": "Choose another time",
  "booking_moved": "Your booking has a new time.",
  "booking_move_waits": "You asked for {when} instead. The shop confirms it soon.",
  "booking_cancel_waits": "You asked to cancel this booking. The shop confirms it soon.",
  "booking_first": "The shop has moved this booking meanwhile. Nothing was changed.",
  "booking_enough": "This booking was changed many times already. Please call the shop.",
  "booking_not_taken": "The shop did not confirm this. Please call them.",
  "booking_cancel": "Cancel the booking",
  "booking_cancel_sure": "Cancel this booking?",
  "booking_keep": "Keep the link to this page. It shows your booking, and later how your {thing} is doing.",
  "calendar_title": "Take the {thing} to {shop}",
  "way_step": "Step {n} of {of}",
  "way_promised": "It should be ready: {day}.",
  "visit_cancelled": "This visit was cancelled.",
  "number_none": "–",
  "number_before": "Before",
  "draft": "Draft",
  "draft_none": "No layout has a draft now.",
  "draft_good": "This draft can be used. It is shown here with made-up {things}. Publish it in Recued with “Change the layout”.",
  "draft_bad": "This draft cannot be used yet:",
  "draft_published_bad": "What was published cannot be used, so every screen still shows the one before:",
  "draft_format": "Copy the format for your AI",
  "draft_copy": "Copy this for your AI"
}
```
<!-- /words -->
