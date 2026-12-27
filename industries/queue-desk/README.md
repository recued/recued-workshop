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

After installation, choose **Single counter**, **Multiple counters** or **Multiple services**.
Select the wall screen option if you use one, then **Check my setup**. Follow the missing steps.
You can [import staff or link existing codes](../../app/SETUP.md#staff-in-auto-repair-customer-desk-and-queue-desk).

- **Import service lines** takes a **Name** and an unused **Code** such as Collections and B.
- **Import counters** takes a **Name** such as Counter 2. Review and select what to add.
  Existing names and letters are skipped. Your original numbers stay in place.
- The staff board shows **Waiting**, **Longest wait** and **Set aside**. Tap a total to filter the board
  or tap **Longest wait** to find the person who has been waiting longest.

## What is here

- `kit.mjs` is what the setup page knows of a front desk: who works there, what each may do, and what it asks for.
- `pack.mjs` is the pack for staff. `npm run packs` writes `pack.json` and `recipes/` from it.
- `layout.json` is how it looks in the app. An AI wrote it from an owner's few sentences, `layout.txt`, and the app's
  [LAYOUT.md](../../app/LAYOUT.md). It is a good example of how a new industry gets its first layout.
- `test/` tries it as a front desk does.
