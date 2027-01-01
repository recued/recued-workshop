# Developing Recued Workshop

[Workshop overview](../README.md) · [Installation and setup](../app/SETUP.md) · [Layout format](../app/LAYOUT.md)

## Browser demo

Run `npm run demo` with Node 24 to create `demo/index.html`. Open the file directly or
serve it as a static HTML page, including under a subdirectory. No build dependencies,
recurring service, sign-in or connection to Recued are required. Rebuild after changing
sample modules or practice photos. Add `#customer-desk`, `#marketing-desk`, `#auto-repair`,
`#queue-desk` or `#event-photos` to the URL to open one example directly.

The builder embeds only approved ES modules and both practice photos. Keep new sample
code free of storage, live APIs and credentials. A stricter hosting policy needs to allow
the document’s generated hashes and embedded data modules. Run
`node --test test/shop/demo.test.mjs` to check Chromium and WebKit offline.

Shared practice starts only from local setup. An explicit request opens a
temporary listener for one guest on the selected private interface. Keep its
asset list and the fixed steps in `shared/sample/together.js` separate from
the solo book and live services. The offline HTML file can explain how to start
but cannot host this listener. Run `node --test test/practice-room.test.mjs test/shop/together.test.mjs`
for turn ownership, expiry and two-device coverage.

The weekly Manager report uses confirmed action labels from the same validated
local logs as the daily dashboard. The first week starts with a successful
install. Preserve that timestamp through backup and restore. Run
`node --test test/dashboard.test.mjs test/shop/first-week.test.mjs` for calendar
boundaries, partial history, dismissals and refresh.

## Repository map

| Folder | Contents |
| --- | --- |
| `industries/` | Each industry’s pack, layout, setup choices, add-ons and tests |
| `industries/customer-records/` | Shared directory recipes and app-specific customer links. This pack has no standalone app. |
| `app/` | The shared browser app and Workshop server |
| `shared/` | The **Shop App** pack, shared recipe definitions and build tools |
| `test/` | App tests and the temporary shop used for integration tests |

## Run from source

Use [Node.js 24.x](https://nodejs.org/dist/latest-v24.x/) with npm. In the repository root, run
`npm ci` and `npm start`. On Windows PowerShell use `npm.cmd ci` and `npm.cmd start`.
Use `npm.cmd` for other npm commands in PowerShell as well.
To test the Windows installer with a checkout’s files, run `.\install.ps1` from the checkout.

Use `npm run manager` for the owner home, `npm run setup` for the first app’s settings and `npm stop` to stop Workshop.
Before the first install, either owner command opens the guide.
For the Windows installer’s commands see [Start or stop Workshop](../app/SETUP.md#open-setup-again-start-or-stop).

## Tests and generated files

| Command | Purpose |
| --- | --- |
| `npm test` | Run the standalone app tests and check the pack files. |
| `npm run test:packs` | Exercise the packs on a temporary Recued instance and run Recued’s pack checks. |
| `npm run test:shop` | Run browser tests in Chromium and WebKit against a temporary shop. |
| `npm run packs` | Regenerate the JSON after changing a pack source. |
| `npm run packs -- --check` | Check generated files without writing them. |
| `npm run caddy 2.12.0` | Example of updating the pinned Caddy version after verifying its files. |

The standalone tests work after installing dependencies. The pack and shop integration suites need
a full Recued development checkout with its marketplace packs, tests and dependencies.
Set `RECUED_SOURCE` to that folder. The [public Recued repository](https://github.com/recued/recued)
contains only part of that source. The suites use temporary copies and leave the installed Recued alone.

### Marketing Desk checks

The Workshop screen pack uses the common layout version floor and requires
`recued-core/marketing-audience-growth` version 5 separately. Recued 27.1.1 is the first release
that has it, as version 6. For an upgrade, remind owners
to review and save Setup, restart desired schedules and share each campaign again.

Use a Recued development checkout with Marketing & Audience Growth v6 for these combined tests. Run
`npm run test:packs -- marketing-desk` to install the packs, grant named contracts and
exercise the public review and the v6 company recipes through MCP with a fictional campaign.
The test withdraws sharing during approval, checks a fresh decision and hands off one company
to a separately paired Customer Desk manager. It checks the state after each approval.

- `node --test test/shortlist.test.mjs test/prospects.test.mjs test/prospect-inbox.test.mjs test/marketing-results.test.mjs "industries/marketing-desk/test/*.test.mjs"`
  covers the Workshop boundary, offline practice and paired staff screens in local browsers.
- `node --test test/shop/prospects.test.mjs` runs separate staff browsers in one Workshop.
  It uses a fictional sample service and real Customer Desk recipes on a disposable Recued.
  It exercises withdrawal of access, the manager inbox, switching linked accounts,
  a replacement sample, a follow-up assigned to staff, corrected evidence and a quotation
  through customer approval, invoicing, a partial payment and a linked receipt.

### Customer Desk scale checks

Set `WORKSHOP_SCALE=1` for either command below. In PowerShell use
`$env:WORKSHOP_SCALE = '1'` and run `npm.cmd` for the npm command.

- `node --test test/register-search.test.mjs` measures Workshop queries and response sizes using
  an in-memory fixture. These timings exclude network and Recued reads.
- `npm run test:packs -- customer-desk/scale` seeds a disposable Recued store with 50,000
  contacts and 100,000 activities. It reads through an office contract, checks every ID, tests
  totals and search, then saves another activity and refreshes. Allow several minutes.

The test measures reads on that distribution. File import limits still apply. Recued limits
each indexed scan to 100,000 candidates. Very uneven activity histories under a single contact
ID prefix or more than 100,000 contacts can still exceed that limit.

## Build the desktop downloads

On macOS, choose a **new** destination for each build. Linux can build the Windows folders. For example, build a Windows x64 folder with

```sh
npm run desktop -- win32-x64 "../Recued Workshop"
```

Other targets are `win32-arm64`, `darwin-arm64` and `darwin-x64`. The builder verifies the Node.js archive,
installs the target’s locked production dependencies and creates what a double-click starts: `Open Workshop.cmd`
on Windows, and `Recued Workshop.app` on a Mac. It also writes the standalone demo as `Try Workshop.html` next to them.
Zip the whole Windows folder. For repeat builds, set `WORKSHOP_BUILD_CACHE`
to the directory containing the unmodified Node.js archives. The optional photo scanner downloads on request.

The Mac app needs Apple’s command line tools. `shared/mac/app.mjs` puts it together, and `shared/mac/main.m` is the program
that a click starts: it runs the app with the Node.js inside and keeps it open from the Dock. An app that you build runs on your
own Mac. **For other Macs it must be signed with a certificate from Apple and checked by Apple**, with all programs and libraries in
it. A browser marks what it downloads, and macOS then refuses the image library of an unsigned copy, without a word in the app.
So try a download the way it arrives, with that mark: `xattr -w com.apple.quarantine "0081;00000000;Safari;" <file>`.

## Add or change an industry

- Keep the app code independent of any particular industry. Define words, stages, screens, checklists
  and appearance in the industry’s layout. Add reusable screen blocks when needed.
- Create a folder in `industries/` with `pack.mjs`, a layout and `kit.mjs`. The kit defines staff roles,
  permissions, starting settings and what setup asks the owner. Give the kit a stable, unique
  `pathWord` such as `photos` for the staff and customer paths. Use 1–40 lowercase letters,
  numbers or hyphens, starting with a letter. Keep staff assets and requests relative to the
  app directory. Setup, tests and `npm run packs` discover the kit.
  [Queue Desk](../industries/queue-desk/README.md) is a small example. The [layout guide](../app/LAYOUT.md)
  covers writing a layout by hand or drafting one with an AI chat.
- For guided setup, see `industries/queue-desk/start.mjs`. Its `intro` describes the practice session,
  presets and import columns. Keep it free of real data because it is shown before installation.
  `start.check` reads the selected settings and access. `start.prepare` validates a row against current records
  and chooses a fixed recipe. `staffTools` describes filters on the existing staff board.
- Edit `pack.mjs` and regenerate the JSON with `npm run packs`. The generator is `shared/build.mjs`.
  The common rules for staff recipes live in `shared/parts.mjs`. Never edit the generated JSON by hand.
- Give each add-on a folder within the industry, such as [QuickBooks](../industries/auto-repair/quickbooks).
  The kit declares the required packs and connections. When the owner turns an add-on on, Workshop sets them up.
  For add-ons such as [email](../industries/auto-repair/email), `fetches` names the recipe that checks
  whether Recued can fetch files from Workshop.
- For [Marketing Desk](../industries/marketing-desk/kit.mjs) the dependency’s `missing`
  message requires an existing owner-managed pack. A job’s `also` entries grant exact
  external recipes and operations without advance approval. The staff route checks the
  named member, job and published tool name. Recued checks campaign sharing and the opaque
  revision. Keep campaign results out of boards, offline queues, backups and owner dashboards.
  The optional company extras require v6 and grant the listed recipes only when enabled.
- The Customer Desk handoff switch is local to Workshop. It grants no recipes.
  The [exchange](../app/server/prospects.mjs) keeps five-minute references in memory and
  checks both roles again before saving. The manager reads the paged office register and
  explicitly picks a contact. New company and discovery IDs use the normalised domain
  independently of the sample ID. Existing customer IDs stay intact. A discovery is an
  ordinary Customer Desk activity with up to 100 dated events in its details. It follows
  the register’s access, archive, export and backup rules. It never updates the campaign.
- The [manager inbox](../app/server/prospect-inbox.mjs) stores sealed request and approval
  references in `prospect-inbox.sealed` alongside the original config. Up to 100 handoffs can
  wait for 24 hours. Private codes last five minutes in memory. Staff keys, previews and
  company data stay out of that file. The original issuer reopens Audience explorer after
  a restart. The manager can check pending approvals across restarts without replaying a write.
  A direct link selects a request for a specific contract in the other staff app. That app
  independently checks its session and removes the reference from the address.
- The prospect board derives stages from current evidence. Its next action uses the discovery
  activity’s ordinary `assignee`, `bell` and `details.action`. Callback times are UTC instants.
  An optional trial end date is a civil day. The same attention rules run in the manager
  board and the register, including server-side results on paged registers.
- [Marketing results](../app/server/marketing-results.mjs) is an optional owner report.
  A handoff offered while enabled can carry the campaign and only the cited audience
  fields through the same reviewed discovery write. The encrypted tag is tied to the
  original Workshop secret, the discovery ID and the first event time. No campaign
  inputs, customer lists or stored staff keys are needed for subsequent reports.
  The local setup route requires a current Recued owner connection for live reads and
  changes. It follows `records.search` cursors, checks complete group totals and filters
  out inactive contacts and invalid activities. It sends independent group totals to
  Manager. The original settings hold version-checked spend by opaque campaign reference.
  Restoring those settings leaves reporting off. The staff and public surfaces expose
  no report route. Run the two-app test and `test/shop/remote.test.mjs` after changing it.
- For register migrations, follow [Customer Desk](../industries/customer-desk/migration.mjs).
  Keep source headings, record links, stable IDs and loss reasons in the kit. Use `profiles`
  and `convert` to describe each source. For [vendor exports](../industries/customer-desk/vendor-profiles.mjs),
  `files` describes the required first list and optional lists with examples. The profile's
  `table` maps ZIP names to those sections. Use `sections` for a separate custom upload form,
  and `accountInFile` for IDs supplied with the rows.
  A profile with `matching` can offer a second reviewed comparison before the first write.
  Keep any optional matching off until the manager requests it.
  `target(layout)` selects the read and write recipes and checks the installed fields with `ready`.
  `compare(data, live, actor)` checks access and returns `jobs`, report `info` and optionally a
  separate `setup` change for shared settings. `write` prepares each approved record.
- `imports` names the recipes that let Recued save a long list by itself. One recipe for `creates` and one for
  `adds` take the rows in parts, with the `list` name and `last` for the final part, and `save` gives the
  manager's yes. All three are recipes of the manager role. `importRow` shapes one row for them. Write them
  with `imports` in `recipe()`, as [Customer Desk](../industries/customer-desk/pack.mjs) does. A recipe
  with `foreach` cannot be given to a staff code, so check linked records in fixed groups.
- The shared [worker](../app/server/migrations.mjs) checks the comparison again before saving,
  verifies the final register and keeps encrypted restart points and reports per manager.
  For an optional [read-only connection](../industries/customer-desk/hubspot/pack.mjs), put the
  main list first in `streams`, followed by optional history. Each is a recipe with a `list` setting and
  `imports` with the `rows`, the `next` position and the `account`. Recued reads the whole list, waits
  when the service asks it to, and keeps the place. Workshop then takes the finished list. Leave credentials in Recued.

## Release checks

- Keep app inputs and recipe variables in sync. Bump the pack’s `VERSION` and each changed recipe’s version.
  For Shop App and Auto Repair this includes every recipe that changes a record, since each pins the pack version.
- When changing the storage schema, include a migration for existing records. The
  [Event Photos pack](../industries/event-photos/pack.mjs) shows how to verify existing records when adding optional fields.
- **Queue Desk for Staff** writes records in Recued’s Queue Desk pack. When Recued releases a new Queue Desk
  version, update `WRITTEN_FOR` in the staff pack on the same day. New installations get the latest version
  and cannot call numbers if the versions disagree. Run `npm run test:packs` to check.
- `OLDEST_RECUED` in `shared/parts.mjs` sets the minimum version of Recued for each pack. A pack with an
  import recipe gives `RECUED_WITH_IMPORTS` as its `oldest`. Older versions refuse the installation.
- `test/shop/packs.test.mjs` puts every pack that an app can ask for on a real Recued, the way setup does. Run it after adding
  a pack or an add-on. A pack whose service has to allow something needs the owner’s agreement to exactly that list.
- **Run `npm test` on a real Windows as well, and walk through setup there** with the ZIP, up to **Review installation**, when something
  changed that installs, starts or moves a program. Windows can hold a program for seconds after it ran and refuse to move its folder,
  and Python packages keep a library for Windows apart. No stand-in shows either.
- Keep the marketplace publisher **`recued-workshop`**. Recued stores each shop’s records under that publisher.
- The Customer Records pack uses Customer Desk's existing `client` IDs. Add a distinct pair of
  link recipes for each new consumer, grant them through that kit's role-specific extra and
  project only the required contact fields in Recued. Keep source documents independent.
  A new shared pack belongs under `industries/` so the release tool picks up its manifest and recipes.
- Customer Records v2 keeps the v1 link keys. Its upgrade verifies the existing associations.
  Each linked work reader under `industries/customer-desk/` depends on a single source pack.
  Check the contact, filter the link prefix and limit fields in the recipe before returning results.
  A page with a cursor can contain no visible results. Only a page without a cursor ends the list.
  A source's directory grant and the manager's summary grant can be withdrawn separately.
- Define shared customer fields, source keys and summary views in
  [definitions.mjs](../industries/customer-records/definitions.mjs). Each participating kit
  marks its role-specific extra with `sharing.record` and a reciprocal `sharing.peer`.
  Manager reads this metadata and the existing app settings without querying contacts.
  Keep permission changes in the target setup's `changeExtra`, including its interruption marker.
  A check reads only the app's registered contracts, in pages. Reapplying a choice changes
  the listed roles only. Business cards use the existing local profile sharing list.
- Workshop Manager reads each running kit’s existing dashboard. Supply live metrics in
  `operations.dashboard` and activity labels in `operations.events`. Keep names, notes, record IDs
  and keys out of reports. Only recorded actions and open handovers add up across apps.
  Manager uses the local setup session. Staff links open the app’s own origin without an owner token.
  Add owner-only lists under `operations.managerLists`. Use `sales: true` for sales stages.
  Board workloads join current open rows to local assignment details. For a Records workload,
  the first metric must count the same open work as the kit’s `workload` filter. Use one public
  equality field to verify the full count and validate each page with `matches`. Read the private
  assignment in memory with `assigned`. Omit the breakdown on a deadline, count change or unreadable
  source. Never return assignment keys or assume the same person works in two apps.
- The [daily review](../app/page/overview-setup.js) is a local setup asset. Keep invoice filters
  shared with [the register](../app/server/document-overview.mjs) and sum fixed decimals separately
  for each currency. Inbox counts read local unexpired requests without waking a reviewer.
  The overview only asks whether outcome reporting is available. The separate `summary` action
  requires the same opt-in, version, live owner and complete pages as the full report. Return
  anonymous totals only and discard late replies after leaving the view.
- The original config owns `company`. Each app stores `workshopId` on explicitly linked
  staff accounts. Keep app membership, photo directory identifiers and Workshop employee IDs
  separate. Manager reads phone roles, extras and training from the kit. New kits need accurate
  role descriptions and a training plan. Restrict staff business details to the approved app
  and the authenticated personal training request. Never put employee contact details in it.
  Account changes run through the target app’s setup so revocation also ends its device codes.
- Pricing profiles and their history live in the first app. Manager previews and the staff server
  use [the same calculator](../app/page/pricing.js). Keep amounts as decimal strings at the boundary.
  Staff send a profile ID, version and items. Resolve the active grant from the authenticated app and
  role on every use. Keep drafts, role lists and pricing setup off the remote staff route.
  A kit can map its line kinds to the corresponding tax fields with `lineTaxes` when its existing
  save recipe can reproduce the amount. Keep the normal edit and approval steps in that app.
- [Document starters](document-starters.mjs) supply editable layouts. Keep the
  [model](../app/page/document-model.js) restricted to typed fields and inert text. The
  [server](../app/server/documents.mjs) checks the signed-in app and job, loads the current
  published version and delegates all amounts to the pricing service. The same
  [renderer](../app/page/document-paper.js) draws samples, previews and printed copies.
  Pass only an explicitly chosen recipient name or selected price inputs to the staff sheet.
  Keep staff answers, draft layouts and live prices out of browser storage.
- [Issued copies](../app/server/document-register.mjs) are shared by the installation and
  belong to the first app's encrypted backup. Persist filled answers only on explicit
  submission for review or issue.
  Bind each review to the server calculation, design, signed-in contract, job, app and series.
  Allocate and write in one SQLite transaction. Retry the same approval after an uncertain
  result. Reprint the resolved snapshot, never a fresh calculation. Staff history requires
  current per-design issue permission and compatible price access. A void adds a separate
  owner event. Keep its reason off staff responses. Restore with issuance paused.
- [Document approvals](../app/server/document-approvals.mjs) keep owner requests separate
  from issued copies. Check the current design, price version and staff access again before
  committing the decision and number together. The customer listener resolves a random link
  for one immutable copy in its own app. Store only the key hash. Project only printable data,
  return only the outcome after a decision and close outstanding links and requests on restore.
  Keep document responses separate from app-specific authorisations and accounting.
- [Document follow-ups](../app/server/document-followups.mjs) bind a review to the original
  number, customer decision and last attempt. Recheck the link inside the issuance transaction.
  A pending request reserves the original until cancellation, decline or issue. Preserve
  the link even after a void. Copy revision answers by field ID and type, then recalculate.
  For invoices, read the approved customer and full calculation from the sealed copy.
  Apply current staff permissions to linked numbers, including on retries.
- Prospect preparation refreshes the signed-in manager’s complete office read and checks both
  the CRM activity and customer revisions. Bind the original discovery to the preview, request and issued summary. Inherit
  the link from a sealed source. Never match on a name or accept a link from the browser.
- [Invoice payments](../app/server/document-payments.mjs) use the same register and write
  transaction as numbering. Keep the original paper immutable. Sum unreversed confirmations
  in minor units. The invoice design controls staff recording, while a separate receipt
  design controls issuing. A pending or issued receipt reserves one payment. Check the
  reservation on retries and approval. Block payment writes on restore until numbering resumes.
- Keep Manager’s `/api/setup/care` on the installation computer. Read background counts from
  each app’s private journals. Only explicit checks contact Recued to inspect grants, schedules
  or backup health. Derive permissions from the kit and use the target setup’s existing grant
  and cleanup flow. Pause between checks under the same lock as staff approvals. Keep folder
  watches and Recued schedules independent of rule checks.
- Create each selected backup in its own request using the target app’s maintenance code.
  Keep passwords out of stored state. Compare the saved receipt with live files using the
  same check that gates updates. Restore through the original app’s setup.
