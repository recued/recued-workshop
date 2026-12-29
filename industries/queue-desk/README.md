# Queue Desk

For a front desk where people take a number and wait: a clinic, a town office, a service counter.

Staff give a number, call the next person to their counter, finish a number, set one aside or put it back, each with a key of their
own. A wall screen shows who is called where. Two counters never call the same person.

The records and the public form are in Recued's own **Queue Desk** pack. **Queue Desk for Staff**, the pack here, lets staff work
with it from the app.

The install makes one line, “General”, and one counter, “Counter 1”, so there is a number to give on the first day. Add the others on
the [setup page](../../app/SETUP.md#open-setup-again-start-or-stop).

## Open your desk

Choose **Queue Desk → Try a practice queue** before installing. Give out A-1 and A-2, call A-1, see
the wall screen and decide what to do if the visitor hasn’t arrived.

In **Preferences**, choose **Single counter**, **Multiple counters** or **Multiple services**.
Select the wall screen option if you use one. After installation, select **Check my setup** and follow the remaining steps.
You can [import staff or link existing codes](../../app/SETUP.md#staff-in-auto-repair-customer-desk-and-queue-desk).

- Open [Bring your data](../../app/SETUP.md#bring-your-data) to match spreadsheet headings, review
  duplicates and verify saved rows. Use it for settings and staff. Past tickets and waiting lists cannot be imported.
- **Import service lines** takes a **Name** and an unused **Code** such as Collections and B.
- **Import counters** takes a **Name** such as Counter 2. Review and select what to add.
  Existing names and letters are skipped. Your original numbers stay in place.
- The staff board shows **Waiting**, **Longest wait** and **Set aside**. Tap a total to filter the board
  or tap **Longest wait** to find the person who has been waiting longest.

## Let someone wait nearby

In setup, give [the customer page an address](../../app/SETUP.md#an-address-for-your-customers).
Open **Shift desk → Waiting room**, choose a number, then **Create status QR**. Show the code only
to that person. Anyone with the link can see the number, status, people ahead and approximate wait,
or the counter after a call. The page refreshes every 15 seconds. It leaves out names and staff notes.

**Stop status link** revokes it. Replacing the QR invalidates the previous link. The page closes when
the number leaves the live list or after 24 hours. Waits depend on recent calls and recorded first waits.
Allow for delays. Check **Peak hours** for arrivals grouped by local hour over the last seven days,
within the latest 2,000 actions.

## Change shifts

Open **Shift desk** on **Who is in line**. Check long waits and numbers set aside. Leave a note for the
next person, or filter the list by service and department and save the view. **Reports** measures time
from issuing a number to its first call when Workshop observed both actions.

Front desk staff can try **Long wait**, **Open another counter**, **Repeatedly set aside** and
**Closing report** under **Automations**. Adjust the thresholds for each line.
[Enable staff alerts](../../app/SETUP.md#set-up-staff-alerts) when ready. Calling a number still
requires a live staff action. The wall continues to show only the public display.

## What is here

- `kit.mjs` is what the setup page knows of a front desk: who works there, what each may do, and what it asks for.
- `pack.mjs` is the pack for staff. `npm run packs` writes `pack.json` and `recipes/` from it.
- `layout.json` is how it looks in the app. An AI wrote it from an owner's few sentences, `layout.txt`, and the app's
  [LAYOUT.md](../../app/LAYOUT.md). It is a good example of how a new industry gets its first layout.
- `test/` tries it as a front desk does.
