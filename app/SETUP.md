# Workshop setup and troubleshooting

[Back to the apps](../README.md) · [Start or stop](#open-setup-again-start-or-stop) · [Staff access](#people-and-screens) · [Remote staff](#remote-staff-access) · [Customer links](#an-address-for-your-customers) · [Backups](#pictures)

## Open Workshop for the first time

[Download the desktop ZIP for Windows or Mac](https://github.com/recued/recued-workshop/releases/latest)
to skip the command-line instructions. Choose the download for your computer under **Download Workshop**.
On Linux, use the [source folder and a terminal](#mac-and-linux).

### With a desktop ZIP

1. Extract the whole **Recued Workshop** folder to a place where you can keep it. Keep the files together.
   On Windows, right-click the ZIP in File Explorer and choose **Extract All**.
   On a Mac, [allow the folder once](#if-your-computer-blocks-it) before you open anything in it.
2. Open the extracted **Recued Workshop** folder.
   - **Mac** — In Finder, double-click **Open Workshop.command**. Finder may show it as **Open Workshop**.
     A Terminal window opens, then setup opens in your web browser. You don’t need to type anything in Terminal.
     Keep Terminal open while you use Workshop unless setup says you can close it.
   - **Windows** — Double-click **Open Workshop.cmd**. File Explorer may show it as **Open Workshop**.
     A command window opens, then setup opens in your browser. You don’t need to type anything or open PowerShell.
     Keep the command window open while you use Workshop unless setup says you can close it.
3. In your browser, follow the [setup steps](#in-the-browser).

The Windows and Mac desktop ZIPs are unsigned previews. They include Node.js 24.x and the files Workshop
needs to open. You can install Recued from the guide. A source ZIP from GitHub has no **Open Workshop** launcher.

#### If your computer blocks it

The preview isn’t registered with Apple or Microsoft, so your computer can stop a copy that came from a browser.
Only allow a ZIP from [Workshop’s own releases](https://github.com/recued/recued-workshop/releases/latest).

**On a Mac**, do this once for each new folder. Otherwise your Mac says it could not verify **Open Workshop.command**.

1. If that message is open, choose **Done**.
2. Open **Terminal**. You find it in **Applications → Utilities**.
3. Type `xattr -dr com.apple.quarantine` and a space. Drag the **Recued Workshop** folder from Finder
   into the Terminal window and press Return. No answer means it worked.
4. Double-click **Open Workshop.command**.

This takes the download mark off that one folder. Nothing else on your Mac changes.

**On Windows**, start with the ZIP itself.

1. Right-click the ZIP and choose **Properties**.
2. On the **General** tab, select **Unblock**, then **Apply** and **OK**.
3. Choose **Extract All** again and double-click **Open Workshop.cmd** in the new folder.

### Windows

If you have the desktop ZIP, follow [the double-click instructions](#with-a-desktop-zip) instead.

**If you downloaded the source ZIP**, choose **Extract All** in File Explorer. Open the extracted folder
containing `install.ps1`. Click the File Explorer address bar, type `powershell` and press Enter.
In the PowerShell window, run the following command under the account that will use Workshop.

```powershell
.\install.ps1
```

Windows PowerShell 5.1 and PowerShell 7 are supported. If Windows blocks the script, you can use the
[desktop ZIP](#with-a-desktop-zip) without changing your PowerShell settings.

If you’re getting Workshop directly from GitHub, check that [the project’s main branch](https://github.com/recued/recued-workshop)
includes `install.ps1`. The following command downloads and runs that installer from `main`.

```powershell
Invoke-RestMethod https://raw.githubusercontent.com/recued/recued-workshop/main/install.ps1 | Invoke-Expression
```

The installer looks for Node.js 24.x with npm. If needed, it downloads and checks a private copy for Workshop
on x64 or ARM64. It leaves other programs’ Node.js, your PATH and PowerShell’s execution policy alone.
It puts Workshop in `%LOCALAPPDATA%\Recued Workshop` and opens the [setup page](#in-the-browser).
Keep PowerShell open while using Workshop unless setup says you can close it.
To [open Workshop again](#open-setup-again-start-or-stop), use the installed folder.

### Mac and Linux

On a Mac with the desktop ZIP, use [Open Workshop.command](#with-a-desktop-zip).
On Linux, use the following steps on a computer with a web browser.

1. On [Workshop’s GitHub page](https://github.com/recued/recued-workshop), choose **Code → Download ZIP**.
   Extract the ZIP to a folder you can keep. Open the folder containing `package.json` and `package-lock.json`.
2. Open a terminal in that folder. On many Linux desktops you can right-click an empty space in the folder
   and choose **Open in Terminal**.
3. Run these commands one at a time. The first should print a version starting with `v24.` and the second
   should print the npm version. If needed, install [Node.js 24.x](https://nodejs.org/dist/latest-v24.x/) with npm
   and reopen the terminal in the same folder.

   ```sh
   node --version
   npm --version
   ```

4. Install Workshop’s packages once, then open Workshop. Wait for the first command to finish before entering the second.

   ```sh
   npm ci --omit=dev
   npm run manager
   ```

5. Continue in your [web browser](#in-the-browser). Keep the terminal open while using Workshop unless setup
   says you can close it. To return later, open a terminal in the same folder and run `npm run manager` again.
   It opens setup on your first visit and Workshop Manager after you install an app.

### In the browser

**If the page doesn’t open**, copy the full link from the command window, PowerShell or terminal.
Paste it into your browser’s address bar **on the same computer** and press Enter or Return.
Keep the link private. It works once within 10 minutes. If it expires, double-click **Open Workshop.cmd** on Windows
or **Open Workshop.command** on Mac again. From source, [open Workshop Manager](#open-setup-again-start-or-stop)
in a second terminal to get a fresh link.

**Just looking around?** Choose any app and [try its practice session](../README.md#try-any-app-before-setup)
without connecting to Recued. **Set up my own business** takes you to the connection step. Practice records stay out of your business.

### Choose a starting point

**Start my own business** gives you a short route to setup. **Just me** uses the
app’s first preset. **My team** suggests a team preset and adds a device and training
task. Both start manually on this computer. **Change preferences** and **Customize everything**
open the full choices. Review the app and permissions before you install. Your first-day
tasks are reminders. They grant no access.

**Bring my existing data** lists apps with a file import. It adds a preview to your
first-day tasks. Choose your actual file in **Bring your data** after installation.

**Explore a sample business → Try my existing data** checks a local CSV, TSV or .xlsx file
up to 5 MB. Put headings on the first row of the first sheet. A copy with just the headings
works. Choose the destination list. Compare likely matches, repeated columns and fields that
will be skipped. Switch lists to compare formats. The preview uses invented values. Only the
headings, row count and a warning about extra cells are kept while viewing this page.
Check the real rows with the corresponding importer after installation.

**Explore a sample business** opens temporary fictional records. Choose **Start my business**
there to continue with the same app, or use **Open demo style** with a small
`workshop-style.json` from the offline demo. Check the box to keep a proposed display name
and colour. Choose **Apply appearance** after installation to use them.

If you tried **Try my business**, a custom form or **Service menu**, **Save my setup** offers
`workshop-plan.json` for the same file picker. Check the starting choices, then
choose whether to keep a reusable form. Find it in **Documents → Start a design**
from this app’s local setup. The price in CAD and next step are instructions.
Review the design before publishing. No practice replies, automatic charges,
staff permissions or automations transfer.

**Service menu** accepts up to 12 services in CAD. Set a duration per unit, tax added or
included, a discount on the original pre-tax amount and a fee on the discounted pre-tax
amount. Try a quantity and a sample contact. **Create menu quotation** takes you into
Customer Desk for a fictional approval, visit and invoice. Once approved, the agreed amount
stays the same. Open **Price details** on a sample quotation or invoice to review the
agreed amounts. Return to the original app to keep the menu for setup.

![Two services and an itemized sample quotation](guide/sample-menu.png)

Choose **Keep this service menu for review** separately. In that app’s local Manager, open
**Pricing rules → Review my service menu**, check the figures and choose roles. Publishing
makes these service suggestions available to those roles. They fill the first category in
Prices. Check the category and quantity before using the total. This does not change any
booking, accounting or scheduling settings.

### Try together

Open a sample business on the Workshop computer and choose **Try together**.
On a small screen, look under **Sample tools**. Choose **Create practice code**
on a trusted private Wi-Fi network. Have one person scan it, or open the practice
link in a second tab. Take turns on the two screens. Choose **Try another round**
to try a different outcome.

The temporary page uses unencrypted HTTP on your network. Anyone with the
unused code can take the guest role. Share only with the person beside you.
By default the exercise uses fresh fictional details. To practise your own request, first
customize a blank form or save a menu. Choose **Use my sample business and form**, pick
one service and review what the other screen will see. Use only non-sensitive names,
questions and prices. Try the approval, follow-up or immediate workflow. Prior answers,
other services, setup access and real records stay separate. Closing the panel ends the exercise.
A room also ends after 15 minutes or if the host stops checking in for 45 seconds.
If a phone reloads, end practice and make a fresh code. If the devices can't reach
each other, check your Wi-Fi or use **View as** on one screen.

### Go live

Check **What carries over** before installing. The install button confirms the listed
permissions. Open **Setup assistant → Go live** on this computer. Run readiness checks and
review the roles you want to use. Open the device checks and test a paired staff browser.
Once **Paired staff device tested** appears, confirm your review. This check lasts
15 minutes. A wall display or a customer page alone cannot confirm it.

Choose **Begin first task** to start the guide. Do the work once in the paired app. The guide
keeps your place on this computer if you close it. **Refresh guide** looks for the relevant
type of action in the local activity log where available. It cannot tell whose record it was.
Open the saved work and check approvals before retrying. Confirm the result yourself.
Progress stays on this installation. Resetting the guide leaves records intact.

### Find the next step

Open **Workshop Manager → Your first day** and select **Continue setup** beside the
app. Check off tasks as you finish them. Your progress is saved in that app.
Manager sees the counts. Task wording stays in the app’s local setup. **Hide first-day tips**
hides suggestions in this tab. **Show first-day tips** brings them back. The list closes
out when everything is checked. You can still open it in **Setup assistant**.

After that checklist, **My first week** suggests one next step per newly installed
app. It considers the connection, training, handovers, backup status and days
with recorded work. Click **Refresh** to check again. **Hide first-week tips**
and **Show first-week tips** work just in this tab. The suggestions stop as you
finish getting started, or after seven calendar days on this computer. Older
installs with no known start date skip them. **Help me** stays available.

- In Manager, **Help me** suggests relevant steps based on the current overview, such
  as checking a backup or helping someone finish training.
- In an app’s setup, **Help me** can point to the next task, open a sample business,
  check readiness, explain terms or take you to troubleshooting.
- Staff with training can choose **Help me** (**?** on a phone) for their role and
  next practice step. Customer Desk can suggest a conversation, a follow-up, a rule
  or document options in the office. **Hide tip** and **Show tip** control each suggestion
  while working. Saving, granting access and issuing documents still need their usual steps.

### Install an app

**Using Marketing Desk?** Start with [Try a morning review](../industries/marketing-desk/README.md#try-a-morning-review).
Live questions require Marketing & Audience Growth v5 or later in Recued.
[Company comparisons](../industries/marketing-desk/README.md#compare-companies) require v6.
Both need Recued 27.1.1 or newer. [Update Recued](#from-recued-26-to-27) if needed, then install the pack there first.
[Share a campaign](../industries/marketing-desk/README.md#connect-a-real-campaign) with a named account after setup.

1. **App** — Choose your app and select **Set up** or try a [setup template](#setup-templates). To restore a backup instead, use
   [Move from another computer](#back-up-or-move-workshop).
2. **Recued** — Already use [Recued](https://recued.com) 26.12.26 or newer? Select
   [**Use existing Recued**](#use-existing-recued) or [connect to another computer](#recued-on-another-computer).
   For a new copy, select **Install and start Recued**, then **Check Recued**.
   [Pair your first device](#pair-your-first-device) if prompted. Leave Recued running while your team works.
3. **Preferences** — Pick a starting point for your business. Select **Customize the name and appearance**
   to try your own name, colour, text style, spacing and corners. Try **Dark preview** to see both themes.
   Leave **This computer only** selected or enable
   **Staff phones on this network** on a [private staff network](#who-can-reach-it).
   Where supported, you can also choose whether Workshop starts when you sign in.
4. **Install** — Select **Review installation**. Workshop checks the connection, local folders, startup choice,
   staff address and required packs before creating any keys. Follow the suggested fix if a check fails.
   For example, if your network changed, you can choose **Use this computer only**.
   Expand **View allowed actions** for each key to see what it
   can do. Marketing Desk keeps Recued’s usual approvals for campaign access. Go **Back** to change a choice. When ready, select the install button,
   such as **Install Queue Desk**. Workshop gets the matching packs from
   [Recued’s marketplace](https://recued.com/publishers/recued-workshop), prepares your app and shows its progress.
   If a pack needs updating, update it in Recued and retry.
5. **Open** — Use the [setup assistant](#setup-assistant) and follow the [checklist for your app](#your-first-task). Select **Open it on this computer**
   or scan your personal QR code if you enabled phones. Select **Done** to end the link. Give others their
   own codes under [People and screens](#people-and-screens).

### Resume setup

Choose **Save and finish later** on the preferences or review page to close the temporary owner connection.
Workshop also saves changes as you go. Wait for **Choices saved** before closing the window.
On the same computer, [open setup again](#open-setup-again-start-or-stop) and select **Resume setup**.
Reconnect to Recued, choose whether to allow phones and review the permissions again. Installation waits for your approval.

Workshop keeps one set of choices for 30 days after the last save. The file `setup-progress.json` beside
your Workshop settings holds the app, preferences, proposed appearance and startup choice. It leaves out
addresses, pairing codes, keys and permissions. **Forget saved choices** clears it. Workshop also clears it
after installation or a successful restore, or when you reopen setup after it expires.

If setup stops halfway, follow the message and try again. Workshop turns off the keys it just made, as soon
as Recued answers. Setup lists any that are still active. Installed packs and starting settings stay in place.

### Use existing Recued

Start Recued as usual. On the **Recued** step, look for **Running** and check the local address.
If you started Recued after opening this page, select **Refresh status** or **Check again**.
When two versions appear, **Running version** is the one serving your business today.
**Installed version** is the copy on disk. Refreshing these details leaves pairing codes alone.

![Workshop showing the status, address and version of a local Recued](guide/existing-recued.png)

Select **Use existing Recued** to connect temporarily as the owner. Workshop leaves Recued in place.
You’ll review the app and its permissions before installation.

If Workshop can’t confirm the server, **Address to check** is a suggestion. A custom installation
may use another address. To pick a specific server, use the [pairing code option](#recued-on-another-computer),
even for a server on this computer.

### Pair your first device

1. Select **Open Recued**. Leave Workshop open in the first tab.
2. In Recued, fill in **Server details**. Use **Copy address** and **Copy code** in Workshop, one at a time.
   Only the newest code works. If it expires, go back and select **Use existing Recued** or **Check Recued** again.
3. For a new business, select **Create a recovery key**, then **Generate a new recovery key**.
   Write the 24 words down in order and keep them private. Confirm them in Recued and select **Pair this browser**.
   If you’re restoring existing business records, use Recued’s restore option and your original key.
4. Return to Workshop and select **I’ve finished pairing**. Never give Workshop the recovery words.

### Installing Recued from Workshop

The guide offers a fresh installation on Windows, macOS and Linux on x64 or ARM64. Use your normal
computer account, an internet connection and at least 512 MB of free space. Workshop downloads the stable
server, database library and browser app from `releases.recued.com`. It checks Recued’s release signatures,
file hashes, version and startup test before putting the files in place. These checks cover Recued.
The Workshop preview ZIP itself is unsigned.

- You can cancel during download or refresh the page to check progress. If startup fails, select **Start Recued**
  to retry with the verified copy.
- Workshop leaves existing installations and databases alone. If the button is missing, start your existing
  Recued or follow the instructions at [recued.com](https://recued.com), then select **Check again**.
- Stopping Workshop leaves Recued running. When you open an installed app that uses this local copy,
  Workshop starts Recued again if needed. Recued has its own network settings. **This computer only**
  controls access to Workshop’s staff screens.

Workshop installs Recued for your account under `%LOCALAPPDATA%\recued\bin` on Windows or
`~/.local/lib/recued` on Mac and Linux. It leaves the system search path alone.
To stop this copy after stopping Workshop, run `& "$env:LOCALAPPDATA\recued\bin\recued.exe" stop` in
PowerShell or `~/.local/lib/recued/recued stop` in a Mac or Linux terminal.

### Setup assistant

After installation, [reopen setup](#open-setup-again-start-or-stop) whenever you need help.

- If you tried a design, compare it with the current name. **Apply appearance** publishes the change to
  everyone using that layout in Recued. **Edit design** lets you make adjustments or add a logo.
  **Keep current design** discards the suggestion. You can [customize it later](#make-it-yours).
- Select **Check readiness** to check your saved choices and access. On the setup computer, it also checks
  for storage and backup warnings. Follow the suggested step or open **More to review**
  for the other items. Check again after making a change.
  If the copy of Recued that Workshop installed has stopped, you can select **Start Recued**.
- Open **Your preferences** to change how you work or **Manage access** to review staff and devices.
  Check your [first task](#your-first-task) and try each device and connected service before opening for business.

### Owner dashboard

On the computer running Workshop, open **Setup assistant → Owner dashboard** after installation.
Start with **Suggested next steps**. A long wait, an overdue repair or an escalated handover can
give you a reason to check a list. You can also review backup warnings and unfinished staff training.
The dashboard never sends messages or assigns work. Staff links open with the access already
paired in that browser. To read a handover, open **Shift desk** on the linked screen.

Choose **Refresh** to check again. **Current work** shows the installed app as it stands now.
Some counts overlap. For example, a late repair also counts as an open visit.

- **Auto Repair** shows visits and people to contact on the current boards.
- **Queue Desk** shows the current service board, including waits of 20 minutes or more.
- **Customer Desk** counts open jobs, reminders and sales across all pages. Open reminders include
  future dates. An alarm attached to another record does not count as a separate reminder.
- **Event Photos** counts events accepting check-ins and photos across all events, including those
  where check-in has closed.

For Customer Desk and Event Photos, choose **Connect to Recued** if asked. If Recued is offline,
you can still check saved activity and open handovers. An unavailable list has no live count.

**Daily activity** compares today with yesterday using the clock and time zone on the Workshop computer.
It counts tracked staff actions recorded here. Adding a job and updating it counts twice. Changes made
elsewhere and earlier imports may be missing. Workshop keeps the latest 2,000 shift events per list or
event. A **+** marks a minimum where older actions may have dropped out.

### Setup templates

On the computer running Workshop, choose your app and select **Setup templates**. After installation,
the same button is in **Setup assistant**. Starting points include
a field service team, a garage with several bays, a shared waiting line and an event using camera batches.

1. Select a template to compare its choices with yours. To make your own, choose **Create from current choices**
   or **Create from saved setup**. Give it a short name. You can edit the preferences, include a style and
   write 1 to 10 opening tasks. The role beside a task suggests who could do it. It gives nobody access.
2. Select **Preview template** after editing. **Save on this computer** keeps a copy for this app.
   You can keep up to 30 copies per app. Editing a saved copy gives you a choice of replacing it or saving a new one.
3. Choose **Use template** to continue with normal installation and permission checks. For an installed app,
   **Apply template** replaces the saved preferences and task list, including its progress.
   **Undo template** brings the previous choices back until you change them or mark a task.
   An included style stays a suggestion until you choose **Apply appearance**.
4. Tick the tasks in **Setup assistant** as your team finishes them. Use **Check readiness** and the
   [Opening checklist](#opening-checklist) separately to test your setup.

To share one, select **Download template**. On the other computer, choose the same app and select
**Setup templates → Import template**. Open the `.workshop-template.json` file (up to 16 KB) and review it.
Workshop leaves out the business display name, records, accounts, keys, connections and permissions.
The file is readable text. Keep private details out of the template name and tasks.

A Workshop backup carries the active list over with all tasks unchecked. Download other saved templates
separately if you want to move them too.

### Updates and recovery

On the computer running Workshop, open **Setup assistant → Updates and recovery**.
You can also open **Business health and backups** directly.

1. Choose **Check for updates**. Workshop asks GitHub for the latest Workshop release and asks Recued
   about its version, updates, installed app packs and scheduled backup checks. Opening setup alone
   makes no release checks. Where the assistant cannot check, it says so.
2. Finish uploads, sync all phones and pause changes and imports. [Make a verified Workshop backup](#back-up-or-move-workshop)
   and make a separate backup of the business records in Recued. **Enter recovery words only in Recued.**
3. Check for updates again. If a pack needs attention, review it in Recued. If the pack is newer than
   Workshop, look for a compatible Workshop release first.
4. **For Workshop**, follow **How to update Workshop safely**. With a desktop ZIP, unpack the new copy
   in its own folder. Stop the old Workshop before opening the new one under the same computer account.
   Keep the old folder until your checks pass. If startup fails, stop the new copy before trying the old one.
5. **For Recued**, Workshop can start a signed update for a local copy it installed. Check the version,
   any database changes and any early rollout notice. Confirm the separate records backup and that work
   has stopped. Choose **Update Recued** and confirm the restart. Everyone using this Recued server may
   briefly lose access. For a major release or a server managed elsewhere, use Recued’s update process.
6. Select **Check update result**. You can reopen setup after an interruption and check again.
   If the result stays unknown, check the running version in Recued before closing the unresolved check.
   Closing it does not establish whether the update succeeded. Recued handles rollback.
7. Run **Check readiness** and use the [Opening checklist](#opening-checklist) before staff resume work.

An update started here needs a verified Workshop backup made within 24 hours that still matches the
local files and backed-up settings. Review expires after 15 minutes. If the release, the backup or the
files change, repeat the checks. A reminder interval longer than a day does not change this safeguard.

#### From Recued 26 to 27

Customer Desk, [Shared customers](#shared-customers) in the other apps and live Marketing Desk reviews
need Recued 27.1.1 or newer. Recued 26 takes the new year in that number for a major release.
It installs like any other update, but Recued asks twice and Workshop cannot start it for you.

1. Finish steps 1 to 3 above. Keep the separate backup of your business records.
2. In Recued, open **Settings → Updates** and choose the new version. Select **Confirm update**,
   then **Update anyway (major)**.
3. Using a terminal instead? Stop Recued, run `recued update apply --force` and start Recued again.
4. In Recued, install the new versions it offers for your packs. Then run **Check readiness** in Workshop.

### Team readiness

Open **Setup assistant → Team readiness**. Each row shows a staff account or a current employee
without linked access. You can search by name, role or employee number and filter the list.
Wall screens have separate codes under [People and screens](#people-and-screens).

1. **Give access** lets you review a new employee’s role and make a personal code. If you already
   made a code for them, choose **Open Staff → Link existing access**. Workshop keeps two people
   with the same name separate. Use **Manage accounts** to add someone directly.
2. Ask them to scan their own code and open the staff app. **Refresh progress** shows the first
   confirmed local opening since the last code change, registered remote devices and completed steps.
   Use the [Opening checklist](#opening-checklist) to test a device now.
3. **Check access** asks Recued which accounts have active codes. **Check role** checks one account’s
   standard permissions. In Event Photos, **Check access** also checks linked employees in Staff Directory.
   Use **Review employment** to find accounts without a link or with a former, removed or returning employee.
   Confirm the person’s current status before sharing a new code.

#### My training

On a paired phone or computer, tap the welcome message or **My training**. Your walkthrough uses
examples for your role. For instance, a service worker can finish a sample visit and practise checking
that the phone has sent it to the office. You can choose **Later** and use the app right away.

The setup owner can see how many steps you finished and when. Workshop saves each completed step
on the setup computer, even if the owner closes setup. Reopen **My training** to continue after
closing the browser, restarting Workshop or pairing a replacement phone. Reconnect before practising.
Training sends no customer messages and changes no business records.

Personal training needs an account paired with a personal Workshop code. Older pairings that only
identify a role can still do [guided training](#guided-training) with the owner. A different employee
link, new role or changed exercise starts fresh. Training history stays on this installation and
is left out of templates and portable backups.

#### Replacing a phone or handling a departure

- **Replace phone** shows the consequences before you choose **Replace code**. If the old phone is
  available, sync pending changes first. For a lost phone, replace the code immediately. Pair each
  device you want to keep, including any [remote phones](#remote-staff-access). Training stays with the account.
- **Review departure** shows open local handovers and saved assignments. Some saved assignments may
  already be finished. Review **Shift desk → Team work** in the staff app, delegate anything outstanding
  and check the original records and unsent changes separately. Workshop does not reassign work automatically.
- **Mark as left** moves a linked employee to Former and turns off their account. **Turn off** removes
  a standalone account. Review any additional accounts. For Event Photos, also update the [Staff Directory](../industries/event-photos/README.md#departures-and-returns).

### Guided training

In **Setup assistant**, choose **Start guided training**. Try the steps yourself, or choose **Hand off to staff**
when someone else should take a turn. On a paired staff browser, open the test link and select **Confirm this device**.
The person needs the right role and screen. You can choose **Take back step** to continue on your own.

- **Auto Repair** brings in a car, records an inspection and lets you try both sides of a quote.
- **Customer Desk** turns a call into a service visit and reports the result to the office.
- **Event Photos** lets you choose which example photo a guest should see.
- **Marketing Desk** compares two public questions and lets a reviewer choose a lead.
- **Queue Desk** gives out a number, calls it to a counter and finishes service.

Training uses samples. It creates no business records, sends no messages and gives no real approvals.
Check any live services you depend on separately.

### Opening checklist

1. Select **Check readiness** and open **Opening checklist**. Review your settings and recent backup.
2. Choose **Test staff device**. Open the link in a browser already paired under **People and screens**.
   Give it a label such as “Front desk tablet” and confirm. Check the role and screens in setup.
   Older pairings may confirm a role without identifying a named account.
3. If you use remote access, choose **Test remote access**. Turn off Wi-Fi on a paired phone.
   Open the link and tick the box if you're using mobile data.
4. If you have a customer address, choose **Test customer link**. Open it on another device and confirm.
   This checks the address with a blank test page that shows no customer records.

The tester confirms mobile data or use of another device. Workshop cannot detect either automatically.
Each test link works once for up to 15 minutes. It cannot sign anyone in. Device results last 15 minutes.
This group exercise and the device checks clear when the setup session ends.
Each person’s [My training](#my-training) progress is saved separately.

### Something isn’t working

Choose the problem in **Setup assistant**. If a teammate cannot see their work, select their account.
Choose **Find the problem** for a check and the next steps. You can also check a phone, a customer link,
records that stopped updating, or a change of computer or Wi-Fi. Checks leave your settings and access unchanged.

### Your first task

- **[Auto Repair](../industries/auto-repair/README.md)** starts with weekday booking times and five services.
  Choose **Small garage**, **Full-service workshop** or **Online bookings**. Enter your rates, then select
  **Check my setup**. You can [bring your prices and customer list](../industries/auto-repair/README.md#bring-your-spreadsheets).
- **[Customer Desk](../industries/customer-desk/README.md)** starts with a personal contact log. Choose **Sales Office** or **Home Services** for quick access to the pipeline or dispatch.
  You can [bring in contacts and past calls](../industries/customer-desk/README.md#bring-a-spreadsheet) from the staff app.
  Managers can try [15 automation templates](../industries/customer-desk/README.md#automate-follow-ups) in **More → Automations**.
  For live rules, choose **Automation access → Allow automations** in setup. This gives Workshop a separate
  Recued key to register itself, read the office register, create work and add notes. Managers enable each rule.
  Turning off access pauses all rules and revokes that key. If Recued is down, Workshop stops checks locally
  and keeps the revocation on the cleanup list until it can reach Recued again.
  Turn on **Customer Desk morning briefing** in setup if you want Recued to send daily counts of outstanding work.
- **[Marketing Desk](../industries/marketing-desk/README.md)** starts with a morning review.
  Give each person a Reader or Reviewer account. In Recued, share a daily review with that account.
  Check the source and date on each question before keeping a group or passing on one find.
  To compare companies, share a saved sample separately in **Companies**. With both apps on
  the same Workshop, you can also [hand off a kept company](../industries/marketing-desk/README.md#hand-off-one-company)
  for a Customer Desk manager to review. Turn on **Prospects from Marketing Desk** in Customer Desk
  setup and reopen both staff apps. The manager opens **Today → Prospect inbox** to accept
  companies and [assign follow-ups](../industries/customer-desk/README.md#track-a-prospect).
  On this computer, open **Workshop Manager → Marketing results → See example** to
  [compare campaigns and acquisition costs](../industries/marketing-desk/README.md#compare-marketing-results).
  Owner reporting starts off. Turn it on before making the handoffs you want to compare.
- **[Queue Desk](../industries/queue-desk/README.md)** starts with **General** and **Counter 1**.
  Choose **Single counter**, **Multiple counters** or **Multiple services** and select **Check my setup**.
  Give someone a number and call it. You can [add more lines and counters](../industries/queue-desk/README.md#open-your-desk) later.
- **[Event Photos](../industries/event-photos/README.md)** offers **Photographer** for camera imports and guest ZIPs,
  **Live event** for selfie check-in, and **In-house** for staff phones. Choose a starting point, adjust the answers
  and follow the [event checklist](../industries/event-photos/README.md#event-checklist).
  Already have headshots? Choose **Use existing profile photos**. Review the
  [People Library](../industries/event-photos/README.md#use-existing-headshots) and check in only people who agreed
  to this event. You can prepare the [Staff Directory](../industries/event-photos/README.md#staff-directory)
  before creating an event.

## Open setup again, start or stop

With the desktop ZIP, double-click **Open Workshop.command** on Mac or **Open Workshop.cmd** on Windows. After you install your first app,
this opens [Workshop Manager](#workshop-manager). Select **Manage** under the app you want.
To take staff and customer pages offline, double-click **Stop Workshop.command** on Mac or **Stop Workshop.cmd** on Windows.

For a source installation, use a terminal in the Workshop folder containing `package.json`.
If the first terminal is still running Workshop, open a second one for the commands below.
If you used the Windows PowerShell installer, open PowerShell and go to the installed folder first.

```powershell
Set-Location -LiteralPath "$env:LOCALAPPDATA\Recued Workshop"
```

| You want to | Windows PowerShell | Mac or Linux |
| --- | --- | --- |
| Open Workshop Manager | `.\workshop.cmd manager` | `npm run manager` |
| Open the first app’s setup directly | `.\workshop.cmd setup` | `npm run setup` |
| Start the app | `.\workshop.cmd start` | `npm start` |
| Stop the app | `.\workshop.cmd stop` | `npm stop` |

**Close Manager** or **Close the setup** ends your setup session. People already signed in can keep working.
Closing the browser window alone leaves the setup session active for up to 15 minutes after your last action.
While connected, it appears as **Workshop setup** under **Settings → Devices** in Recued. If Recued could
not confirm that the session ended, check there and revoke **Workshop setup** if it still appears.

## Workshop Manager

Open Workshop on the computer where you installed it. You can also choose **Workshop Manager**
at the top of an installed app’s setup page. It works with one app or several and comes with
Workshop. There is nothing extra to install or pair for the overview.

- **Overview** compares recorded staff actions today and yesterday, using this computer’s
  time zone. Several actions can belong to the same job. Open handovers are counted separately.
  A **+** means the actual count may be higher. A dash means no history was available.
- **Today’s priorities** brings urgent work together. For example, **View overdue** opens
  just the invoices with a balance past the due date. Check the list before acting.
  Choose **Connect to Recued** for live counts that need the owner’s access. **Refresh**
  checks again. If a list is unavailable, you can still review local activity and documents.
- **Your apps** shows each app’s status and flags unfinished training or backup reminders.
  Select **Dashboard** for details, **People** to manage access or **Health and backups**
  to check the app and protect its data. **Manage** opens the full setup for that app.
  If one app failed to start, fix the problem shown and choose **Retry**.
- **Open staff app** uses the staff sign-in for that app in this browser. It never gives
  someone owner access. Keep your Manager window private and choose **Close Manager** when done.

![Workshop Manager showing overdue invoices and a wait in Queue Desk](guide/workshop-overview.png)

### Weekly review

In **Overview**, choose **Weekly review**. Each app with a local activity log shows
the last seven complete calendar days on this computer and the previous seven.
Select a day in the chart to compare it with the same weekday a week earlier. On a phone, choose **See weekly
activity** to jump to the charts.
Open **Activity by type** to see what people did. Several steps can belong to the
same job. Higher activity alone says nothing about sales or how well the team did.

A new app or a shortened log may cover only part of the period. A **+** marks a
minimum. Workshop skips the comparison when either week is incomplete. If
an app has no activity log, you can still check the other reports.

**What could slip through** shows what is open right now, including older work.
Start with **Review first** for high-priority work, then review follow-ups and
maintenance. If several sources have suggestions, use **All sources** to focus
on one app or the document register.
Use **Connect to Recued** for any missing live counts, then **Refresh**.
You choose the next step in the original app. The review never sends anything
or changes a record.

**Postpone or resolve** applies only to the suggestion. Choose tomorrow or a week
from today on the Workshop computer’s calendar. A resolved suggestion is set aside
for seven days. Open **Postponed and resolved** to bring one back early. Refreshing
checks the counts again. A changed count, a gap in availability or the end of the
interval brings the suggestion back if it still applies. Equal counts can cover
different records, so check the original list for urgent work. Daily priorities,
approvals and notifications are unaffected.

When both weeks are complete, a change in recorded activity can suggest checking
coverage or looking for unsaved work. These are prompts for review. They do not
make staffing decisions. Review choices are local to the installation and are
excluded from movable backups.

![Weekly review with activity and open work in an example business](guide/weekly-review.png)

### Review the day

| Choose | What you can check |
| --- | --- |
| **Approvals** | Documents waiting for your decision, customer replies still due, expired links and other reviews waiting in the apps. **Review requests** opens the documents. |
| **Customer commitments** | Invoices due today or overdue, changes customers requested, approved work ready to invoice and current lists in each app. |
| **Staff workload** | Unassigned work, work left on former accounts and how many items each role has open. “Most on one account” shows the largest individual load in that role. |
| **Sales & marketing** | Invoices and payments by currency, open and completed sales in Customer Desk and optional marketing outcomes. |
| **Automations & handoffs** | Failed rules, items waiting for review, paused work, open handovers and pending prospect requests. |

Keep each list separate. A waiting job can also have a follow-up and a handover. Event Photos
shows shift handovers here. Open an event to check its individual assignments. In Marketing Desk,
a prospect request can expire or lose access before a manager opens it. Use the receiving staff
account to check it. Refreshing the overview never claims a request or retries a failed action.

**Invoiced today** uses the invoice date. **Received today** uses the payment date.
Both use the business time zone in your profile, or this computer’s time zone if unset.
A partial payment reduces the outstanding balance. Overdue balances are included in that total.
Voided invoices and reversed payments drop out. Only payments recorded in Workshop appear here.

For **Check outcomes**, enable reporting in **Marketing results** and keep both desks connected.
Choose it each time you want fresh totals. Conversations, trials and conversions are recorded
milestones across attributed prospects. They can overlap. A conversion alone adds no payment.
The figures clear when you leave the section, hide the tab or refresh.

### Business profile

Open **Workshop Manager → Business profile** on this computer. Enter the business name, contact
details, address, opening hours, time zone and currency. Add a colour and a PNG or JPG logo if
you like. Choose **Save business profile**.

- **Show business details to staff** starts with every app unchecked. Select the apps where
  staff should see your details, then save. Signed-in staff can open **My training → Business
  details**. Clear a box and save to stop sharing the card with that app. Your hours, time zone
  and currency are for reference. Booking rules, prices and record times stay as they were.
- **Use the saved design** lets you review one app at a time. Select **Review** for the app,
  then **Use business profile** to preview your name and colour. Check the logo option if you
  want to replace the app’s logo too. **Save** publishes the design on that app’s screens,
  including customer pages. Later edits to your profile leave published designs alone.
  When adding an app you can also choose **Use business profile** during setup.

### Employees

1. In **Workshop Manager → Employees**, choose **Add employee**. Give the person a unique
   number or short code. Two people can have the same name. The phone and email here are
   private to Manager. Saving an employee gives them no access.
2. For an existing sign-in, select the right account under its app and choose **Link account**.
   Check both names and the role. This preserves existing devices and training. If you picked
   the wrong person, **Unlink only** leaves the sign-in working so you can correct the link.
3. For a new sign-in, choose **Give access**, review the role and extras, and show the code
   only to that employee. Choose **Done** after they sign in. Repeat for each app they need.
   If Recued asks you to connect, use your owner code.
4. Choose **Manage access** to see roles, training, the last recorded local pairing and
   remote device counts. **Replace code** signs out that account’s devices. To remove just
   one remote device, use **Remote staff access** in that app’s setup. To change roles,
   first delegate unfinished work, turn off that app’s account, then give the new role.

**When someone leaves**, review accounts still waiting to be linked, then check open handovers
and assignments in each app. **Record departure** turns off all the linked accounts in Recued.
If an app fails, check the remaining accounts and try again. **Former employees → Manage access →
Record return** makes someone active again. Give fresh access only where needed.

Owner and wall screen accounts stay in app setup. Each app keeps its own records, staff lists
and photos. Manage those separately, including staff status in Event Photos. Editing a name in
Manager leaves existing account names unchanged.

The first app’s [Workshop backup](#back-up-or-move-workshop) includes the profile and employee list.
Each app’s backup holds its own account links. Back up all the apps after changing access.
After restoring, check every link and review active contracts in Recued before issuing codes.

### Sharing

Open **Workshop Manager → Sharing** on this computer. For example, you can let the front
desk find customers when giving out numbers, while keeping the waiting list out of
Customer Desk. Both choices start off. When you upgrade, Workshop keeps your choices.

1. Find the app and choose **Review** under **Use the directory** or **Show linked work
   in Customer Desk**. Check the fields, the roles and how many accounts will have access.
   The setting also applies to future accounts with those roles.
2. Choose **Turn on** or **Turn off**. Connect to Recued as the owner if asked.
   Reopen the staff app to see the change. You can change either choice independently.
   Turning both off keeps existing links and details already saved in each app.
3. Under **Business details**, choose which teams see your [business card](#business-profile)
   in **My training**. Use [Employees](#employees) to manage individual sign-ins.

**On** and **Off** show your saved choices. To compare them with permissions in Recued,
choose **Review → Check access in Recued** and continue through any remaining accounts.
This checks permissions without changing them. It does not test a sign-in. If you made
individual exceptions, review them in Recued before choosing **Reapply current setting**.
That action replaces sharing exceptions for everyone in the listed roles. Check other
roles and any accounts Workshop could not read directly in Recued.

**Unfinished** means a change stopped partway through. Some accounts may still have access.
Choose **Review**, finish turning it on or off, then check access again. If an app is
unavailable, reopen it from **Overview** first. Back up each affected app after changes.

### Pricing rules

Open **Workshop Manager → Pricing rules** on the installation computer. Each profile is a set
of calculations you can share across apps. Start with **Try tax included**, **Try tax added**
or **New profile**. The examples are for practice. Check your own rates, exemptions and rounding
against a bill you trust before sharing them.

1. Give the profile a name staff will recognise, choose the currency and say whether your
   unit prices include tax. Enter amounts like 12.50 or 12,50 without thousands separators.
2. Add taxes and any discounts or fees. Try an item, quantity and unit price in **Try an example**.
   Change a rule to see the effect. **Compare with another total** shows the difference from an
   amount you type from your payment or accounting system.
3. **Save draft** keeps the rules private. Sample items are never saved. To share, choose staff
   roles for each app and an effective date. Choose **Review and publish**, check the example
   total, date and roles, then **Publish profile**. Nobody receives access by default.
4. Have staff refresh the app on their signed-in phones, open **Prices**, choose a profile and
   add the items. **Calculate price** needs a connection to Workshop. The result shows the
   version, discounts, fees, taxes and total. Choose **Print or save PDF** to keep a copy.

**Try the same meal two ways.** With EUR selected, the example price of €120 includes 20% tax.
The price before tax is €100. A 10% discount takes that down to €90. Open the service charge’s
**Calculate on** setting and compare the two choices.

| Calculate the 10% charge on | Charge before tax | Tax | Customer pays |
| --- | ---: | ---: | ---: |
| After discounts only | €9.00 | €19.80 | €118.80 |
| Original subtotal | €10.00 | €20.00 | €120.00 |

**Fine-tune the rules**

- Use **Item categories** for different rates or exemptions. Select categories under each tax
  or rule to restrict it. An empty selection covers all categories, including ones added later.
  A tax can include selected earlier taxes in its base.
- Discounts, fees and minimum charges run from top to bottom. A percentage can use the original
  subtotal, the amount after earlier discounts only, the running subtotal or selected earlier
  fees. **Include tax in the calculation base** controls what you multiply. **Tax treatment**
  controls whether the adjustment changes the price before tax, includes its own tax or
  leaves tax unchanged.
- A fixed amount applies once across eligible items. A minimum charge tops up the running subtotal.
  Under **Conditions and limits**, the lower threshold is included and the upper one is excluded.
  Use adjacent ranges on the same base for different rates. You can also set a floor or cap on
  a percentage adjustment.
- In **Rounding and payments**, round tax per item, per tax across items or once on the bill.
  Choose a final rounding increment. Deposits and retention split the final amount into payments.
  No money is collected.

**Changing prices.** A future version takes effect at the start of the date in the time zone shown.
For the same date, the latest publication wins. Check scheduled versions when editing today's
prices. **Withdraw** stops new calculations and cancels scheduled versions for that profile.
Use **Version history** to reuse earlier rules, then choose the roles again. The first app’s
[backup](#backups) holds all profiles, drafts and versions.

Publishing leaves existing prices, quotations, invoices and accounting settings alone.
The calculator does not send bills or update external accounts. In Auto Repair you can also
[start a new line from a calculation](../industries/auto-repair/README.md#use-a-calculated-price).

### Document designer

Open **Workshop Manager → Documents** on the installation computer. You can use one design
in several apps. Staff see only the designs you publish to their roles.

1. Choose **Use Quotation**, **Use Work order**, **Use Service report**, **Use Invoice**,
   **Use Receipt** or **Use Blank document**. The design name helps staff find the form.
   The printed title is what the reader sees.
2. Choose a layout, colour, type and A4 or US Letter. Add a footer if you like.
   In **Business details and logo**, type the details to print or choose **Use business profile**.
   Check what you copied. The name, address, phone, email, colour and logo become part of this
   design. Later edits to your business profile leave published versions alone.
3. Open a section to change its label, move it or remove it. Under **Section type**,
   choose a field and press **Add section**. Mark required answers. An optional answer
   left blank disappears from the printed copy.
4. Check the **Live sample** and **Print sample**. The example uses fictional answers.
   Staff fill in the real answers later. **Save draft** keeps your changes private.
5. Choose staff roles separately for each app. Leave **Issue** off for people who only need
   to prepare and print forms. **Review and publish** shows both groups. Check what you intend
   to print and who can keep a permanent copy, then choose **Publish design**.

| What you need | Section to add |
| --- | --- |
| A name or mailing address | Customer details |
| A job description or observations | Short answer or Long answer |
| A due date, measurement or choice from a list | Date, Number or List of choices |
| Items, tax, discounts, charges and a total | Priced items |
| Terms, instructions or a return address | Fixed text |
| A place to sign by hand | Signature line |

**Using prices.** A design can use one specific [pricing profile](#pricing-rules) or any profile
available to the signed-in person. Share the pricing first. For example, grant the front desk
your service pricing, then publish a quotation to that same role. The design follows the
current pricing version. Removing access to the required prices also makes the design
unavailable to that role. Work orders and reports can be used without prices.

**Filling in a document**

1. Refresh the signed-in staff app and open **Documents**. You can also choose **Prepare
   document** after calculating a price to carry the items into a compatible layout. From a
   Customer Desk contact, **Prepare document** copies just the name into the first customer
   field. Review it and add any other details you want to print.
2. Enter a reference if needed, check the date and complete the fields marked with an asterisk.
   Choose **Preview document**. Check the customer, items, terms and amounts. An edit clears
   the preview. Open it again to see the change.
3. Choose **Print or save PDF**. Check the paper size in the print dialog. If available, choose
   the device’s PDF option and save a copy somewhere private. Keep Workshop connected until
   printing begins. If the design, prices or permissions have changed, reopen **Documents**.

**Previews are temporary.** Closing or refreshing the form loses the answers unless you
submit a request or issue a copy. Neither previewing nor submitting uses a number.
Invoices, receipts and designs with issuing enabled print as **Draft** until issued.
Upgrading keeps existing designs, issuing permissions, numbers and copies. Staff payment
recording and the two approval options start off on new designs.

#### Issue a numbered document

1. On the installation computer open **Workshop Manager → Documents → Numbering**.
   Each document type has one series shared by all your apps and designs. Choose a prefix
   and next number. For example, an invoice prefix of `INV` and a next number of `250`
   give you `INV-000250`. Use different prefixes from other systems you already use.
   After the first issue the prefix is fixed. You can move a number forward only.
2. Edit a design. Choose the staff role, turn on **Issue** for that role, then review and
   publish. This also allows staff to find **their own** copies in that app. Prices still
   require their own permission. Duplicates and reused versions start with no roles selected.
3. On the staff phone, preview the filled form. Check the date, customer, totals and terms.
   A reference can be a job number or an earlier document number. It is separate from
   the number Workshop assigns. Choose **Review and issue**, then **Issue document**.
   For a standalone receipt, confirm you received the full amount shown. Keep the phone connected.
4. Look for the assigned number. You can now print or save a PDF and close the form.
   If you lose the reply, check **Documents → My issued documents** before starting again.
   **Retry same issue** uses the same review. A review expires after 15 minutes.
   If the phone closes mid-save, reopen the list to check whether it succeeded.

Workshop keeps a copy on the installation computer. Issuing here does not charge a card,
send an email, post to accounting software or update a job or contact. Existing app billing
tools are separate. Choose one place to issue each bill to avoid creating two invoices.

#### Owner review before issue

1. In **Workshop Manager → Documents**, edit a design. Select the staff roles allowed
   to submit, enable **Issue** for them and choose **Require owner approval before issue**.
   Review and publish. This applies to everyone issuing that design across your apps.
2. Staff preview the form, choose **Request owner approval** and **Submit request**.
   For a receipt they confirm the amount shown was received. Workshop saves the draft on the
   installation computer. After an interruption, check **Documents → My requests**.
   Staff can cancel a pending request there. **Retry same request** avoids a duplicate.
3. On the installation computer, open **Workshop Manager → Documents → Approval requests**
   or choose **Review requests** on the refreshed overview. Open the request and check the
   complete draft, including any prices. **Approve and issue** assigns the next number.
   **Decline request** leaves a reason for the staff member. Confirm your decision.
4. Staff can reopen the numbered copy from **My requests**. If the owner declines, or the
   design, pricing or staff access has changed, prepare a new request. Declines and
   cancellations stay in the history without taking a number.

#### Customer sign-off

Customer review is a separate choice, available with or without owner review. A customer
sees one **issued** copy. Set up and test [the customer address](#an-address-for-your-customers)
for the app where the document was issued.

1. The owner can open **Documents → Issued documents**. To let staff share their own copies
   too, publish the design with **Let issuers request customer approval** enabled. Staff
   can then use **Documents → My issued documents** in the original app.
2. Open the number, check all printed details, then choose **Create review link**.
   Choose 1, 3, 7, 14 or 30 days. **Create link** shows a QR code and a link to copy now.
   Workshop sends nothing. Share it privately. **Anyone with the link can read the
   document and respond once.** The name is typed by the customer. Workshop does not
   verify their identity or capture a handwritten signature.
3. The customer can save a PDF before replying, enter their name and choose **Approve**,
   **Request changes** or **Decline**. Requesting changes requires a message. After
   **Confirm response**, reopening the link shows the outcome only, until expiry.
4. Choose **Refresh response** on the copy or filter **Issued documents** by response.
   Workshop keeps the answer, name, message and time separately from the printed copy.
   A response leaves the original document, payments, jobs and customer records unchanged.

While waiting, choose **Replace link** if you lost it, or **Revoke link** to stop access.
Changing staff permissions or withdrawing the design leaves existing links open.
Revoke them separately. Voiding a document closes access through its link. A saved PDF
stays with its recipient.

#### Revise a document or prepare an invoice

In **Workshop Manager → Documents → Issued documents**, choose a filter and open the
original number. Staff can do this for their own copies in **Documents → My issued documents**.

- **Needs revision** shows customer requests for changes. Read the message and choose
  **Prepare revision**. Workshop fills in matching fields and items on the current version
  of the design. Check any warnings about changed fields or prices. Edit the copy and
  compare the previous and new totals in the preview. The message stays off the printed copy.
  To ask the customer to approve the revision, share a new review link after issuing it.
- **Ready to invoice** shows approved, priced quotations with a customer. Choose
  **Prepare invoice**. Check the due date and payment instructions. The customer details,
  items, taxes and totals stay exactly as approved, even if prices have changed since then.
  If you need a different amount, agree a new quotation with the customer first.

For conversion, publish an invoice design with access to the quotation’s pricing profile.
Use one **Customer details** field on each design. Give the original app and staff role
**Issue** access to both designs and access to the profile. A revision needs the original
design and, for priced copies, the same profile with compatible currency, tax mode and item categories.

Choose **Preview document** and check the new copy before issuing or requesting owner
approval. Workshop puts the original number in **Reference** and assigns a new number
only on issue. Open either copy to find the other when you have access. Copies the owner
prepares directly in Manager stay in Manager. Nothing is sent to the customer automatically.

Only one linked copy can be issued for each reply. A pending owner request holds that place.
If staff cancel it or the owner declines, reopen the original to try again. Voiding a linked
invoice does not make the quotation available to invoice a second time.

**Replacing an invoice or receipt** always requires the owner to confirm **Replace and void**
with the old number. Workshop marks the old copy void only when it issues the replacement.
The old number and customer reply stay in history. Payments and accounting records are unchanged.

#### Record a payment and issue a receipt

Open **Workshop Manager → Documents → Issued documents**. The owner can record money
received against a numbered invoice in any app. To let staff do this on their own invoices,
edit the invoice design, select **Let issuers record payments**, review and publish.
This applies to all issuers of that design, including their earlier invoices. Staff need
their existing **Issue** and pricing permissions. Only the owner can reverse a payment.

- In the invoice design, choose **Due date field**. The starter uses **Due date**.
  With **No deadline** or an empty date the invoice cannot become overdue. A balance
  becomes overdue the day after the due date in the business time zone.
- Find invoices with **Outstanding invoices**, **Part paid**, **Overdue invoices** or
  **Paid in full**. Staff have the same filters under **Documents → My issued documents**.
  Only payments recorded against that invoice count. Check older invoices against your
  own records after upgrading. Earlier standalone receipts, planned deposits and holdbacks
  do not count as money received.
- Open the invoice and choose **Record payment**. Enter the amount in the invoice currency,
  date and method. Use **Use full balance** only if the customer paid the whole remainder.
  An optional internal reference is visible to people with access to this invoice. Keep
  card and bank details out. Confirm only money already received elsewhere.
- Check **Received** and **Outstanding**. If the connection drops, reopen the invoice and
  **Refresh balance** before entering anything again. The printed invoice stays as issued.

![A partial payment and the outstanding amount on a phone](guide/invoice-payment.png)

Choose **Prepare receipt** beside a confirmed payment. Publish a receipt layout with
one customer field and the same pricing access as the invoice. Use one customer field
on the invoice too. The original app and role need **Issue** for both layouts. Preview the
customer, invoice number, payment date, method and exact amount. Taxes and fees were
already included in the invoice. The internal reference stays off the receipt. Any extra
fields you fill in on the receipt itself are printed.

Issue the receipt or request owner approval. One payment can have one active receipt.
A pending request reserves it until approval, cancellation or decline. Print the numbered
copy or save a PDF. To fix a receipt, the owner can void it and prepare another from the
same payment. Voiding a receipt leaves the payment in place.

**Made a mistake recording a payment?** First cancel or decline a pending receipt request
or void the issued receipt. In Manager, open the invoice, choose **Reverse payment** and
enter the reason. Both entries stay in history. Record the correct payment if needed.
An invoice with confirmed payments cannot be voided or replaced. Reversals correct the
register only. Workshop does not charge, refund, send reminders or update an accounting service.

#### Find, reprint or void a copy

Open **Workshop Manager → Documents → Issued documents** to see all apps. Search by number,
customer, reference or document date (`YYYY-MM-DD`). Choose **Open** beside a number.
The copy keeps its original wording, logo, amounts, taxes, issuer and versions, even after
you update a design or price. **My issued documents** on a phone is limited to that staff
account, app and role, with current issuing and price access. Ask the owner for older copies
if your access changes.

To correct a mistake, the owner can choose **Void document**, enter a private reason and
confirm the number. The original stays in history and future prints show **VOID**.
Its number is never reused. A void cannot recall a PDF, refund a payment or change another
system. Resolve a pending request or void the linked copy first. For a customer correction,
use **Prepare revision** before voiding anything.

**Making changes.** Edit a design and save a private draft while staff keep using the live
version. **Duplicate** makes a separate copy. **Version history** lets you reuse an earlier
layout. Choose the roles again before publishing either one. **Withdraw** stops new use
across the apps, including printing from an open preview. Previously saved files stay as they were.

### Automations

On the installation computer, open **Workshop Manager → Automations**. Each app shows its saved
permissions, enabled rules and any work awaiting attention. Choose **Check access and schedules**
to check the saved access key, compare the listed actions with Recued and check scheduled
notifications. This runs no rules. If you see **Access inactive**, turn that access off here.
Allow it again only if the team still needs it.

- **Review automation access** lists what the app can do while staff phones are closed.
  Allow access only where needed. Staff choose the rules and review individual actions in
  **Automations** under **More** in Customer Desk or **Shift desk** in the other apps.
- **Pause checks** lets the current check finish, then holds automatic checks, manual runs
  and approvals in that app. Rules, permissions and history stay in place across restarts.
  When you **Resume checks**, work that came due during the pause may run immediately.
- To withdraw permission, choose **Review automation access → Turn off automation access**.
  If Workshop reports unfinished access, open that app's setup to finish removing it.
  If you later allow access again, staff must enable individual rules again.

Work already sent to Recued can still finish. **Review schedule** opens that app's daily
notification settings. Scheduled notifications and the Event Photos folder watch run
independently of rule checks. To stop unattended photo imports, use **Review import access**.
An organiser still has to start a watch and agree separately to local matching.

### Backups

1. Sync phones, finish uploads and pause changes and imports. Open **Workshop Manager → Backups**.
   The first app also holds your business profile, employee list, pricing rules, designs,
   numbering and issued documents. **Change reminder** sets
   how often each app asks for a backup. You start each backup yourself.
2. Choose **Back up selected apps**. Check the list and enter a passphrase of at least 12
   characters twice. Keep it safe. Workshop cannot reset it. Leave the window open while
   Workshop makes and verifies each encrypted copy using that passphrase.
3. Copy each entire `.workshop` folder to another drive. If a copy fails, retry just that app.
   After an interruption, reopen **Backups** and check the verified dates before trying again.
   To preview or restore a copy, open **Health and backups** for the matching app and follow
   [Back up or move Workshop](#back-up-or-move-workshop).
4. **Check files before update** compares each app with its latest verified copy. Make a fresh
   copy if the files changed or the backup is over 24 hours old.

Back up your business records separately in Recued. **Check Recued backups** reads the
scheduled backup status. Enter recovery words only in Recued.

## Run several apps together

One Workshop installation can run Auto Repair, Customer Desk, Event Photos, Marketing Desk and Queue Desk
at the same time. You can add each app once. They use the same Recued server. Adding an app
doesn't copy your contacts or give your staff access to another app.

1. After installing your first app, open [Workshop Manager](#workshop-manager) on this computer
   and choose **Add another app**.
2. Select **Add** for the app you want. You can practise first, choose a template or go straight
   to setup. Select **Check Recued** or enter a pairing code from the Recued server shown.
3. Choose access for this app and review its permissions. Select **Install** when ready.
   Under **People and screens**, give each person a code for the new app. Someone who uses
   two apps can stay signed in to both in the same browser.
4. To change apps later, choose **Manage** in Workshop Manager or use **Workshop apps** in setup.
   Switching to another app’s setup closes the
   previous setup session and expires its unused pairing code. Staff keep working.
   **Open staff app** uses the current browser's staff sign-in. **Refresh apps** checks the list again.

If you choose **Save and finish later**, open **Workshop Manager**, select **Continue** for that
app and choose **Resume setup**. Saved choices last 30 days. If an app can't start, follow its
message and choose **Retry**. If another program has taken its port, free that port first.

**Starting and stopping.** Reopening Workshop takes you to the first app. Its automatic startup
setting and **Stop Workshop** apply to every app. An upgrade from a single app keeps its existing
settings, addresses, pairing and files. Leave those in place. Workshop chooses two free ports for
each new app and remembers them. Staff phone access, customer links and [remote staff
access](#remote-staff-access) are set up separately in each app.

**Backups and updates.** Use [Backups](#backups) in Workshop Manager or [back up](#back-up-or-move-workshop) each app in its own setup.
Keep a separate Recued backup for the shared records. Before updating a Workshop-managed Recued,
sync staff devices, pause imports and make a fresh verified backup in each app. Review the update
in the first app. For a move, restore the first app first. Then use **Workshop apps** to add
each remaining app and choose **Move from another computer** on its welcome page, using that
app's own backup and the same Recued address.

## Shared customers

If your apps serve the same people, you can use one address book. Sharing starts off.
In [Sharing](#sharing), choose **Review** under **Use the directory** for the app that needs it.
Review which staff will get access and choose **Turn on**. You can also change the same setting
in that app under **Make it yours** or **All settings → Shared customers**.
Reopen the staff app if it was already open.
Workshop installs **Customer Records** and the necessary packs on your Recued, which has to be
[27.1.1 or newer](#from-recued-26-to-27). You can start without setting up the Customer Desk staff app.
Add Customer Desk later to edit contacts, manage duplicates, import files and keep a private contact history.

| Who gets access | Where to find it |
|---|---|
| Auto Repair front desk | **Receive a car** or **Book a car in**. A booking keeps its link when the car arrives. |
| Queue Desk front desk | **Give a number**. Skip the lookup for anyone who wants an anonymous number. |
| Event Photos organiser | **People → Add person**. Ask for permission before linking. Confirm photo consent separately. |

1. Choose **Find shared customer**. Search by name, mobile or email and review the match.
   **Use customer** fills the form. Save to link it. Editing the contact fields clears the selection.
2. For a new person, choose **New customer → Check for matches**. Check people who share a
   phone or email carefully. Creating a contact saves it immediately, even if you close the form.
3. For an earlier booking, visit or number, open its details and choose **Shared customer**.
   For an event guest, open **Delivery → Preview**. Use **Link customer → Compare with these details**
   or search by hand. Check the proposed person before linking. **Unlink** keeps both records.
4. After someone updates the address book, choose **Refresh customer** to check the current
   number and email. Your original record, quotes, invoices, consent and delivery addresses
   stay as recorded. Check which address you intend to use before sending anything.

**Existing contacts.** Active Customer Desk contacts, including imports, are already available
by their existing ID. Keep the same Recued backup. No second import is needed.
For a device-only list, choose a row in **Import customers & vehicles**, then **Find shared
customer → Compare with these details**. For a larger file, use [Customer Desk file import](../industries/customer-desk/IMPORT.md)
and review duplicates there. No existing visits or guest lists are matched automatically.
If a contact was archived or merged, review the link and choose the retained contact.

**Access.** The roles above can search all active names, mobile numbers and emails,
create contacts and manage links in their own app. Sharing grants no access to CRM notes,
jobs, other apps' links, galleries or staff accounts. Choose **Turn it off** to withdraw
directory access for this app. Details already saved on a form or record stay there.
If a save reports that the link was unconfirmed, reopen **Shared customer** and check the
link before retrying. Avoid creating the customer or booking again.

## Linked work

Want a manager to check on a visit while a customer is on the phone? Choose which apps
can show a summary on the contact in Customer Desk. Each choice starts off.

1. In the app where the work happens, use [Shared customers](#shared-customers) to link
   the customer. Existing links work too. A matching name alone never creates a link.
2. In [Sharing](#sharing), find that app and choose **Review** under **Show linked work
   in Customer Desk**. Review the details and select **Turn on**. In Customer Desk setup,
   **Linked work from Auto Repair**, **Linked work from Queue Desk** and **Linked work
   from Event Photos** control the same settings.
3. As a **Manager**, open **Contacts**, choose the person and look for **Linked work**.
   Reopen the staff app if needed. Each app lists the most recently linked items first.
   Use **Refresh linked work** to check the latest status. **Show more** and
   **Continue checking** look for older links.

| App | What a manager sees |
| --- | --- |
| Auto Repair | Vehicle description, booking time or visit date, and current stage. A booking becomes one visit on arrival. |
| Queue Desk | The original number, when it was taken and its current status. |
| Event Photos | Event name, check-in time and whether check-in is open. Guests who withdraw disappear on refresh. |

Managers need a connection to read these summaries. Visit and check-in times use the
time zone selected in Customer Desk. A booking keeps the date and time agreed with the shop.
Private notes, phone numbers from the original forms, pictures and delivery links stay out
of the summaries. Make changes in the original app with the appropriate staff access.

**Stop sharing.** In Customer Desk, choose **Turn it off** for that source to withdraw
summary access for all managers. **Shared customers** in the other app controls its own
directory access separately. Neither switch deletes a link. Use **Unlink** on the original
record to remove one connection. After merging contacts, review the old links and choose
the retained contact in the original app.

## People and screens

Open setup and find **People and screens** under **Make it yours** or **All settings**.

- **Add someone.** Choose their role and make a code. Show it only to them. Use a separate code for each
  person and wall screen. A shared counter tablet records work under one identity.
- **Finish pairing.** The code lasts 15 minutes. **Done** or **Close the setup** ends it sooner.
  On an iPhone, opening the app from the Home Screen uses separate storage from Safari. Pair that copy too.
- **Lost phone.** Use **New code** to sign out devices using the old code and pair the replacement.
- **Someone left.** Select **Turn off** and confirm. In Event Photos, marking an employee as former
  and turning off their Workshop access are [separate steps](../industries/event-photos/README.md#departures-and-returns).

For finer control, open the person’s contract in Recued and turn individual actions, called recipes, on or off.
The AI in your Recued can also use the installed packs. Change that under **Contracts**.
After a pack update, Recued may ask whether its recipes can keep running without asking each time.
Until you answer, the next use of each action may wait for your approval.

### Staff in Auto Repair, Customer Desk and Queue Desk

Use **Staff** in setup to add a person or choose **Import staff**. The example spreadsheet has columns for
**Employee number**, **Name** and **Role**. Use text for numbers like 001. Choose **Front desk** in Auto Repair or Queue Desk,
**Mechanic** in Auto Repair or **Counter** in Queue Desk. In Customer Desk, choose **Office** for dispatch or **Service worker** for assigned jobs. Wall screens have their own codes in **People and screens**.

- Review the proposed changes. Only ticked rows are saved. A missing row never removes an employee.
- Select **Link existing access** to connect a staff entry to a code you already issued, or **Give access**
  to review their role and make a new code. Two people with the same name must have distinct account names.
- **Mark as left** asks before turning off the linked code and moving the person to **Former**. Check
  **People and screens** for other codes. **Unlink** leaves a code active.
- For a return, filter by **Former**, then choose **Welcome back**. Give access separately.
  The staff list and setup choices live in the private Workshop settings on this computer.

For staff and service lists, use the first sheet of an Excel workbook (.xlsx), CSV or TSV, up to 5 MB
and 200 rows at a time. Review the example headings first. If a save stops, earlier changes stay saved.
Open the file again to check what remains.

## Hand over a shift

Open **Shift desk** on a staff board, in an event or under **More** in the Customer Desk office.
The number beside it counts open handovers and rule alerts. It stays off public pages and wall displays.
Each list has its own notes. If a colleague can see the list they can read **all** its notes, even ones
assigned to someone else. Leave sensitive customer information in the business record.

- **My work** brings together assignments, handovers and alerts on lists you can access. Each event stays separate.
  Pick **Take this** on available work. Use **Delegate** to pass it on, **Snooze** to pick a follow-up time
  or **Escalate** for a manager. **Team work** shows the whole list, including snoozed items.
- **Needs attention** shows current issues. Change the original record to clear an issue. Only handovers
  and daily reviews have **Mark done**. Delegating a Customer Desk job updates its original assignment.
- **End of day** prepares tomorrow’s list each time you open or refresh the desk. Check escalations,
  open work without an owner and scheduled follow-ups. **Leave a closing summary** posts one note per person
  per day on this list. Refresh to check what changed since the note.
- **What changed** shows recent activity since you last marked it read. **Team history** shows
  up to 250 recent actions. **Handover** lets you name a colleague and leave a short instruction.
  Choose **Mark done** to close it. The desk keeps up to 100 notes, preserving open ones.
- **All records** filters the live list. **Save view** remembers a filter on this device.
  In Auto Repair, Queue Desk and Event Photos, open a row to add staff details or assign it.
  Staff who manage the list can add, rename or hide **Custom fields**. Hiding a field preserves its values.
- **Reports** compares the current list with activity over the last 8 hours, 24 hours or 7 days.
  Counts cover the most recent 2,000 recorded actions per list or event through this Workshop installation.
  Work done elsewhere and actions before installation may be missing.
- **Recovery** lists saved forms, uploads and unfinished handover notes available on this device.
  Reconnect and check the live record before submitting. Clearing the browser's storage removes drafts and
  saved views. A lost phone or a private browser window may leave nothing to recover.

### Prepare a customer message

Staff who manage the list and Customer Desk office staff can choose **All records**, open a record and
select **Prepare message**. Managers can save reusable wording in **Messages**. Templates can include
`{item}` and `{stage}`. Review the recipient, permission to contact them and final text before **Approve draft**.
Open your email or SMS app to send, or choose **Manual** to copy the text. No message goes out from this step.

Return to **Messages** and mark the outcome yourself. Only confirm delivery when you know it arrived.
Workshop keeps up to 300 approvals per list with the template name, channel, staff member, times and
latest outcome. These are staff reports. Workshop receives no delivery confirmation from the provider.
The history omits the recipient and final message text. Keep personal details out of shared templates.

### Set up staff alerts

In Auto Repair, Queue Desk and Event Photos, choose **Shift desk → Automations** using a staff code
that manages the list. Pick a template, adjust the conditions and try **Try practice** or **Preview matches**.
Check the working days, time zone and whether to include existing matches. You can **Save paused**.
The owner can enable **Automation access** in setup to let Workshop read the live lists for these checks.
Then choose **Save and enable** and confirm the preview. Leave Recued and Workshop running. They check about
once a minute, including while staff phones are asleep. An alert appears inside the staff app. It never
calls a number, sends a customer message or approves a photo. A daily summary covers the preceding 24 hours.

Turning access off stops automated checks. After granting it again, review and enable each rule separately.
Customer Desk keeps its own [follow-up rules](../industries/customer-desk/README.md#automate-follow-ups).
Event Photos has a separate [permission for background imports](../industries/event-photos/README.md#background-imports).

### Bring your data

After installation, open **Setup assistant → Bring your data**. Keep the original files and
back up your business records in Recued before changing them. Start with a few rows.
You can use an export without connecting your old account.

| App | What to choose | What stays separate |
| --- | --- | --- |
| [Auto Repair](../industries/auto-repair/README.md#bring-your-spreadsheets) | Set the shop rates, then choose **Service prices**. For customers and vehicles, open the front desk app. | A saved customer list stays on that device. It fills forms for new work. |
| [Queue Desk](../industries/queue-desk/README.md) | Choose **Service lines**, then **Counters**. Check names and letters. | Existing numbers and waiting lists stay in place. |
| [Customer Desk](../industries/customer-desk/README.md#move-from-another-crm) | A manager opens **Contacts → Import from a file**. Choose the old app for linked history or **Other spreadsheet** for a contact list. | Check omitted data in the preview and keep your original export. |
| [Event Photos](../industries/event-photos/README.md#prepare-the-list) | An organiser can sync **Staff Directory** before an event. Use **People Library** for guests and headshots. | Check-ins, photo sharing and access each need a separate decision. |

Staff links open a new tab on this computer. Use a browser already paired for the role shown.
To pair it, open **People and screens** and use your personal code. A setup session alone cannot open records.

#### Check a setup spreadsheet

1. Choose a list here in setup. **Staff** is available in Auto Repair, Queue Desk and Customer Desk.
   Importing staff details gives nobody a sign-in code.
2. Download the example, or choose a CSV, TSV or Excel file up to 5 MB. Use the first worksheet,
   with headings and up to 200 data rows. Format identifiers as text to keep leading zeros.
3. Open **Match your columns** to adjust the suggestions. Check the skipped columns.
   Only matched cells go to Workshop. Rows that match stay unchanged. Correct repeated entries,
   conflicts and invalid rows in the original file before trying those rows again.
4. Select what to add or change and choose **Save selected**. Workshop reads the saved values again.
   **Verified** means the selected values match now. A lost reply can leave more matches than acknowledgements.
   **Check saved data** means the result is uncertain. **Not attempted** means the row was never sent.
5. Choose **Download row report** to keep the results. Numbers start at 1 after the heading and skip
   empty lines. The report contains only row numbers and results. Keep it with the file you used.
   After an interruption, reopen the same file with the same column choices to see what still needs work.

### Correct a spreadsheet import

Under **Bring your data**, open **Review setup imports** or use **Import history** under **Set up**.
Choose **Check saved rows** to compare that import's remaining receipts with current records.
History covers the latest 500 saved setup rows. A missing receipt cannot confirm a save.
Choose **Undo** for the one you need to correct. Workshop checks that the row has stayed the same.
It leaves a linked staff account alone. It restores a previous service price, turns off a newly added service
or moves an unused line or counter to Recued's trash. If the row has changed, is in use, or cannot be verified,
review it directly. Undo does not recall anything already sent.

## Make it yours

Use **Name, colour and logo** to change the top of every page.

### Business settings

After installation, open **Setup assistant → Business settings**. Choose just the changes you need.
You can do this without an AI account or writing code.

1. In **Names**, rename staff screens and choose the everyday words your app offers. Some words also appear on customer pages.
2. In **Forms**, pick a staff form. Change a label or tick **Require this field** to ask for an extra detail.
   Check the sample alongside the form.
3. In **Workflow**, choose where staff start or ask them to confirm before submitting a form.
   Staff still need access to that screen. Direct links and saved places take priority.
   Renaming a stage keeps the same steps and actions.
4. Choose **Review changes** to compare the old and new settings. Select **Save draft** to keep your work in Recued.
   You can close setup now and return to **Business settings** later.
5. To try the saved screens with sample data, select **Preview saved screens** in a browser paired with the staff app.
   Choose **Publish changes** and confirm when you're ready. Connected screens update within a minute.

| App | One change to try |
| --- | --- |
| Auto Repair | Ask for a phone number when receiving a car. |
| Queue Desk | Rename “What they need” to “Reason for visit” and make it required. |
| Event Photos | Ask staff for an email at check-in. Guest self-registration and consent checks stay the same. |
| Customer Desk | Start the office on **Contacts** and field staff on **My jobs**. |

Extra checks apply to new entries on those staff forms. Existing records, imports, permissions and automations stay the same.
In Customer Desk, managers can also open **Business terms** and **Custom fields** in the paired staff app.
Changes made there save separately.

**Discard draft** leaves the published settings alone. **Use app defaults** resets the whole section you're editing.
Review and publish that change like any other. To restore a previous published layout, open
**Words, stages and lists** and choose **Bring back the one before** when available.

### Advanced changes

Use **Words, stages and lists** for a complete custom layout or a draft made outside Business settings.
Finish or discard that draft before starting another. [The layout guide](LAYOUT.md) explains how to make changes by hand.
You can also describe your changes, copy the instructions into an AI chat and paste its answer back.
If the new layout needs more permissions, setup lists them for your approval.

Optional features have their own settings. For email, choose a mailbox already set up in Recued.
For invoices in QuickBooks or Xero, choose **Turn it on** first. That puts the packs for it on your Recued,
and the page says what to connect there. [These are the steps](../industries/auto-repair/README.md#the-invoice-in-quickbooks-or-xero).

## Starting by itself

When available, **Starts by itself** lets Workshop run when you sign in to the account that installed it.
The switch shows whether the last attempt worked. Keep the computer on while people use the app.

| Computer | What to check |
| --- | --- |
| Mac | Background items can appear as “Node.js Foundation” or “node”. Workshop may need permission to open its folder in Documents, Desktop or Downloads, or to find Recued on your network. |
| Windows | Look for **Recued Workshop** in the Startup folder. |
| Linux | Check `systemctl --user status recued-workshop`. For a computer without an interactive sign-in, `sudo loginctl enable-linger $USER` allows the service to start at boot. Without systemd, keep the window open. |

- **Update a Windows installation.** Stop Workshop and run the installer again from outside the installed folder.
  It keeps the old folder beside the new one and tells you where. Your settings stay in your account.
- **Update from source on Linux or Mac.** Stop Workshop, then run `npm ci --omit=dev` and `npm run manager` in the new folder.
- **Moved Workshop or changed Node.js?** Start the app once from its new location. Turn off automatic startup
  before deleting the folder.
- Look in `app.log` beside the settings for messages from the background app.

## Recued on another computer

At the Recued step, open **Use a pairing code** or **Recued runs on another computer**.
Run `recued pair` on that computer, then enter the address
and pairing code in Workshop. Use the HTTPS address. With plain HTTP, people on the network between
the computers could read the traffic, including access keys.

On a shared computer, Workshop checks which account runs the local Recued before sending anything.
If Recued runs under another account or as administrator, use the other-computer option with its HTTPS address.
This check prevents another account’s program from taking Recued’s place while it is stopped.

After installation, you can open `/setup` at the staff app’s private HTTPS address on another device
with a pairing code from Recued. First-time installation uses the original computer’s setup link.

## Who can reach it

Workshop keeps staff pages separate from customer pages. If another program uses either default port,
setup picks the next available pair. Use the actual numbers shown in setup in the examples below.

| Pages | Default port | Who can reach the pages at first |
| --- | --- | --- |
| Staff | 8790 | Only the Workshop computer unless you enable staff phones on the network. |
| Customers | 8791 | Only the Workshop computer, until you set up a public customer address. |

To connect phones later, put the computer on the private staff network, reopen setup and choose
**Connect staff phones → Let phones in**. Make a new code for each person under **People and screens**.

**Use a trusted staff network.** The initial staff address uses HTTP. Anyone on that network could
read traffic or act as a staff member. Keep customers on separate Wi-Fi and
[set up HTTPS for staff](#https-for-staff-phones). With HTTP the app uses the phone’s camera app
and needs a network connection to open.

If staff phones cannot connect, check that the computer and phones are on the same network.
If the computer’s address changed, reopen setup to update it. A fixed address in the router can prevent this.

Your computer may ask whether Node.js can accept network connections. Check access for your private network
in **Windows Security → Firewall & network protection → Allow an app through firewall** or
**Mac System Settings → Network → Firewall → Options**. On Windows you may need an administrator.

### Remote staff access

Use this when someone needs the staff app away from the business. For example, a photographer
can upload pictures at the venue and a reviewer can check them at home. They use the same event
and have their usual permissions. Leave this setting off for a local-only team.

**Before you start**, run Workshop and Recued on the same computer. In Recued, open
**Settings → Server → Hostnames**. You need a verified HTTPS name that already opens this
Recued from the internet. Workshop uses the existing name, certificate and public port.
It leaves your router and customer settings alone. Keep both programs running.
If setup asks you to update Recued, the installed version lacks staff paths.
Local staff access still works.

1. Open **Remote staff access** in Workshop setup. Check the address and select
   **Enable remote access**. Workshop tests the connection from this computer.
2. Under **People and screens**, make a personal code. If the person already has one,
   **New code** signs them out on all their devices. Have those devices ready to pair again.
3. On the personal code screen, select **Make a remote code**. Let the person scan
   it on their own phone. Each remote code works once. Use **Replace remote code** for a
   second device. The original 15-minute deadline applies. **Done** or closing setup
   ends the invitation early. Wall displays use local codes.
4. Bookmark the staff page after it opens. Turn off Wi-Fi and try it again using mobile data.
   A different browser needs its own code. A phone without access sees a page-not-found message.

| App | Staff address on an example Recued name | Customers |
| --- | --- | --- |
| Auto Repair | `https://myshop.recued.net/staff/repair/` | `/reception/repair` for a new Recued address |
| Customer Desk | `https://myshop.recued.net/staff/customers/` | Private visit links under `/reception/customers` |
| Event Photos | `https://myshop.recued.net/staff/photos/` | `/reception/photos` for a new Recued address |
| Queue Desk | `https://myshop.recued.net/staff/queue/` | Recued’s own queue form and optional private status links |

Customer pages are optional. Existing customer links keep their addresses.
Pair the phone online and bookmark the staff page with its final slash. On a supported device,
that browser can reopen the page offline for up to 24 hours after it last verified access.
Only work already saved on the device is available. Customer Desk service workers can
[keep their jobs offline](../industries/customer-desk/README.md#work-without-a-connection) before leaving coverage.
The device needs a connection to learn about access changes. A phone offline at the time of
removal may still display its saved copy until it reconnects or the copy expires.

Staff forms save drafts on the device. A browser that supports background sync can send
submitted work such as checklist changes, attached pictures and field visits after a page closes.
Reopen the same staff page with a connection to check for anything waiting. Keep original files
until delivery finishes. A storage warning means the browser may lose work if it needs space.
Setup stays on the private side.
Only use a Workshop build you trust on the same address as Recued.

**Lost phone?** Open **Remote staff access**, refresh the device list and choose
**Remove device** beside the person and pairing time. This removes that browser’s remote access.
If they also scanned a local code, use **New code** to sign out all their devices.
Use **Turn off remote access** to sign out all remote devices for this app. Local access
and customer links continue to work. If Recued was unavailable, reopen this section to finish
removing the address. After an emergency shutdown of all Reception services, turn off the
old remote address in Workshop before enabling it again.

### An address for your customers

Use **A page for your customers** when people need to book, answer or open a guest link from outside your network.
For Queue Desk, give each person a [private QR code for their number](../industries/queue-desk/README.md#let-someone-wait-nearby).
For Customer Desk, give each customer the [link for their own visit](../industries/customer-desk/README.md#send-a-private-visit-link).
You can enter an existing HTTPS address, including its path, or choose a method below.

| Method | What you need | How customers reach you |
| --- | --- | --- |
| [A name for your business](#use-a-name-for-your-business) | A name from Recued Pro or one you own | Directly through your router |
| [Tailscale Funnel](#use-tailscale-funnel) | Tailscale on this computer and an account suitable for your use | Through a `.ts.net` address without opening router ports |
| [Cloudflare Tunnel](#use-cloudflare-tunnel) | A domain managed by Cloudflare | Through Cloudflare, which can read the traffic, without opening router ports |

Workshop checks the address when you save it. Test it on a phone with Wi-Fi turned off too.
If you change the address later, links you sent earlier still point to the old one.

#### Use a name for your business

**If the name already opens Recued on this computer**, select it in setup. You can keep
`https://shop.example.com` for Recued and give customers `https://shop.example.com/reception/repair` for Auto Repair.
Workshop keeps an existing path such as `/reception/shop` that points here or tries `repair-2`, `repair-3` and so on if needed.
If your version of Recued does not support paths, update it first.

- Recued manages the certificate and asks the router to open a public port, usually 443.
  Setup shows the full address. The path works at every name that opens Recued.
- **Reception must be open to the internet.** Opening it also makes other services enabled there public.
  Check those settings before continuing. Private network settings stay as they were.
- **Turn it off** removes the path if it still points to Workshop. Reception and the router settings stay as they are.

**If Recued doesn’t manage the name**, Workshop can download [Caddy](https://caddyserver.com)
([license information](../THIRD-PARTY.md)), ask the router to forward ports 443 and 80, and have Caddy get
a certificate from Let’s Encrypt. Caddy handles HTTPS and starts and stops with Workshop.
Recued’s Reception can stay closed to the internet.

- Point your name to your business’s public internet address. Update it if your provider changes the address.
  A Recued Pro name follows those changes automatically.
- If your provider gives you no public address of your own, use one of the tunnel options.
- Some routers require UPnP for automatic setup. If your router refuses, Workshop shows the manual steps.
  On Linux, Workshop can use 8443 and 8080 for Caddy when an ordinary account cannot open 443 and 80.
- Only one program can use port 443. To use it for both Recued and Workshop, add the name under
  **Settings → Server → Hostnames** in Recued, then select it in Workshop.

#### Use Tailscale Funnel

Install Tailscale on this computer and sign in. Select **Get an address** in Workshop. Follow the link
to allow [Funnel](https://tailscale.com/docs/features/tailscale-funnel) on first use. Check that your plan covers your use.
The `.ts.net` address needs Tailscale running, so arrange for it to start with the computer.
Only the customer pages use Funnel. Recued’s Reception can stay private.

#### Use Cloudflare Tunnel

Create a [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/) under **Networking → Tunnels**.
Run the command Cloudflare shows on the Workshop computer. Add a **Published application** route with your
customer name and `http://127.0.0.1:8791` as the service URL, adjusting the port if necessary.
Recued’s Reception can stay private.

### HTTPS for staff phones

For the camera to open inside Workshop, set up a private HTTPS address under **A safe address for the shop’s phones**.
If you manage Caddy yourself, replace the name and port below with your own.

```
staff.example.com {
	@outside not remote_ip private_ranges 100.64.0.0/10
	abort @outside
	reverse_proxy 127.0.0.1:8790
}
```

Caddy needs ports 80 and 443 to obtain the certificate for that name. The example rejects outside requests.
Workshop also checks the intended address. Keep this local port private. Use [Remote staff access](#remote-staff-access) for mobile data.

If Recued already uses 443, use a different port or computer for the staff Caddy.
If Workshop’s own Caddy uses those ports, you can manage both addresses with a single Caddy.
Turn off the customer name in Workshop, add the customer entry below to your Caddy configuration,
then enter the customer HTTPS address in setup.

```
offers.example.com {
	reverse_proxy 127.0.0.1:8791
}
```

## Back up or move Workshop

1. On the computer running Workshop, [open setup](#open-setup-again-start-or-stop). Choose **Business health and backups**.
   Review connection, storage, automation and import warnings. Under **Remind me in setup**, choose daily,
   weekly (the default) or every 30 days. Reminders appear in setup. You still start each backup yourself.
   Check unsent work on each phone too.
2. Finish uploads and pause changes. Make a separate backup of **Recued** for the business records.
   Choose a new passphrase of at least 12 characters, then **Make encrypted backup**. Keep the passphrase
   separately. There is no reset. Workshop reads back and checks every file. Wait for **Backup created
   and verified**, then copy the entire new `.workshop` folder to another drive.
3. Select the backup, enter the passphrase and **Preview restore**. Check the business app, date, Recued
   address and file counts. Each preview is valid for 15 minutes. Preview a backup from an earlier
   Workshop version to verify it. Only a copy from this installation counts for reminders.
   On a running installation, **Restore a separate copy** writes a private, stopped
   copy beside the configuration. Keep it secure because the restored files contain access keys and media.
4. To move, stop the old Workshop. Keep the same Recued server and address, or restore Recued there first.
   On the new computer open a fresh Workshop setup and choose **Move from another computer**. Copy your
   `.workshop` folder to the folder shown. Select **Check again**, preview, then **Restore and start here**.
   Use only your own backups. An existing installation cannot be overwritten.
5. Check the records and pictures. Review staff and customer addresses and set them up again. Give out new
   links where needed. Retire old unattended permissions in Recued. Review automation history, enable access
   and restart only the rules and folder watches you still need. Run just one Workshop for this business.

The first app’s encrypted backup includes issued documents, payments, reversals,
numbering, approval requests and customer responses. Restoring closes pending requests and links in the restored copy and
pauses issuing and payment changes. Check **Documents → Issued documents** against the
latest copies from your previous computer. Keep any later documents from that computer.
In **Numbering**, advance each next number past the last one you used, then confirm. A backup
can only restore copies and decisions it contains. Keep the old installation stopped.
Reconcile later payments and decisions before submitting new requests or replacing links.

The encrypted folder includes Workshop settings, staff references, local work, saved media and local
photo matching data. Protect these copies and apply your retention policy to them when removing photos.
It excludes the Recued database, phone drafts, unsent uploads, source spreadsheets, saved import reports
and restart points, original camera folders,
local scanner software, network certificates and system startup settings. A restored app starts on this
computer only. Set up remote access and any attached folders again.

## Pictures

**Back up both `Shop pictures` and `.recued-workshop` in your home folder.** Recued’s backup does not include
the photos and videos. Recued keeps the file names, fingerprints, descriptions and who took them.

Ordinary photos have location information removed and fit within 2000 × 2000 pixels. Videos keep their original
format. By default, Workshop keeps photos and deletes videos 90 days after the item leaves the board.
The [layout](LAYOUT.md) can change these rules.

**Event Photos** keeps a separate folder for each event. It retains full-resolution JPEGs for delivery alongside
smaller working copies. Imports and guest check-ins need a connection to Workshop. The optional
[local face scanner](../industries/event-photos/README.md#local-face-matching) runs on the Workshop computer
without an AI service or API key. With permission, staff can match camera photos and selfies, then
[review the suggestions](../industries/event-photos/README.md#review-by-guest) before sharing.

### Settings and recovery

The settings file is `~/.recued-workshop/config.json` unless you chose another location with `WORKSHOP_CONFIG`.
Keep it private. Replacing its `secret` signs out every phone and invalidates existing customer links.

Keep the private `issued-*.sqlite` file beside the original settings. It contains customer details
and issued copies, payment references and corrections. Use Workshop backups to move it. Recued's backup alone does not include it.

Back up the private `shifts-*.json` files with these settings. They hold assignments, staff notes,
custom values, alerts, read positions and activity. Event Photos also keeps its folder selection and
import progress in `watch-*.json`. Stop the watch before moving or restoring the business, then verify
the event and folder. Keep the settings, pictures, matching data and Recued backup together.

For Customer Desk, back up the private `automations-*.json` file beside the settings along with Recued.
It holds your rules, waiting work, decisions and delivery receipts. Keep the settings and these files together
when moving the app. Run one copy of Workshop for the business. Restoring older receipts can repeat work,
so pause rules and check the register before enabling them again after a restore.

Customer Desk keeps the current migration in `migration-*` and **Saved imports** in `imports-*`
beside the settings. Before moving computers, finish or pause the import. Download any reports and
source files you need and store them privately. To preserve restart points, stop Workshop and back
up those folders separately with the original settings. Reopening them requires the same Workshop
secret, Recued address, business app and manager identity.

Recued holds the business records. Alongside its settings, Workshop keeps the last working layouts,
information about which picture belongs to which item, and pending customer responses without names.
If those files are lost, Workshop can read the layouts again, but old videos may need manual cleanup
and waiting customers may miss your answer. If Workshop manages Caddy, its folder also holds the program,
certificate and log. Workshop downloads the program again if needed.

### When a connection drops

For checklists, the phone keeps unsent photos and marks until the network comes back, even if the page closes.
Changes of stage need a current connection because a colleague may have moved the item.
If Recued pauses or stops answering, the board shows when it last refreshed.
