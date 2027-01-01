# Recued Workshop

Choose a ready-made app and try [Recued](https://recued.com) with a task you already know.
Workshop sets up the screens and staff roles for you. Recued keeps the records and shows who did what.
You can run several apps together from one Workshop installation.

**Want to try it first?** [Explore five sample businesses](#explore-a-sample-business)
without an account. Switch roles, change records and reset everything when you’re done.

- **[Auto Repair](industries/auto-repair/README.md)** comes with weekday booking hours and five services.
  Book a car in and send the driver a quote for approval.
- **[Customer Desk](industries/customer-desk/README.md)** brings in your contacts and call history, [automates follow-ups](industries/customer-desk/README.md#automate-follow-ups) and helps a team handle service visits, even offline.
  Turn a call into a job and follow it from the office to the worker’s phone.
- **[Event Photos](industries/event-photos/README.md)** helps you match photos to guests and approve each private gallery.
  Start with two sample photos.
- **[Marketing Desk](industries/marketing-desk/README.md)** lets a team compare public questions from a shared campaign.
  [Compare companies](industries/marketing-desk/README.md#compare-companies) and review a selection together.
  [Send a kept company to the manager inbox](industries/marketing-desk/README.md#hand-off-one-company).
  In [Customer Desk](industries/customer-desk/README.md#track-a-prospect), assign a callback
  and see conversations, trials and conversions on the prospect board. Owners can
  [compare campaigns and costs](industries/marketing-desk/README.md#compare-marketing-results) in Workshop Manager.
  Select **Try marketing results** before installation to see the example. Live public questions
  need Marketing & Audience Growth v5 and company samples need v6. Both need
  [Recued 27.1.1 or newer](app/SETUP.md#from-recued-26-to-27).
- **[Queue Desk](industries/queue-desk/README.md)** starts with one queue and one counter.
  Give someone a number in **General** and call them to **Counter 1**.

## Explore a sample business

**Just looking around?** Open **Try Workshop.html** from the desktop bundle in a browser. It works offline
with no account or installation. [Build the demo from source](shared/DEVELOPMENT.md#browser-demo).

![Five sample businesses and a guided sale across two apps](app/guide/sample-businesses.png)

Choose **Explore a sample business** when you open Workshop or return to Workshop Manager.
Choose **Try my business** for a fictional day tailored to your work, team size and first task.
Or pick a ready-made business, edit its records and use **View as** to try the other side.
**Start with a prospect** follows a lead from Marketing Desk through a service visit,
customer approval and a sample payment in Customer Desk. **Sample manager** shows the results.

- **Try my existing data** reads a CSV, TSV or Excel (.xlsx) file on your device. Use a copy
  with column headings in the first row. Even a headings-only file works. Choose the kind
  of list and check what matches, what needs attention and what could be lost. The examples
  use invented details. Choose **Needs attention** to see skipped columns and headings that
  match the same field. No upload or import takes place. Check actual values and duplicates
  in the app's import preview before saving anything.
- **Customize** lets you try your own name and colour. Turn on **Customize a service and form**
  to change the customer label, service, example price in CAD, question and next step.
  Try saving a request as the manager, then approve it or complete the follow-up.
- **Service menu** lets you try up to 12 services with durations and CAD prices. Set tax
  included or added, a discount before tax and a fee after the discount. The quotation updates as you type.
  Choose **Review totals** and create a quotation in sample Customer Desk. Approve it, assign the visit and complete
  the job. Its invoice keeps the agreed total, even after a menu change.
  To reuse the menu, return to the business you created it in. Choose **Start my business**
  and opt in to keep the menu. After setup, use **Pricing rules → Review my service menu**.
  Check rates, currency and roles before publishing. Staff can fill a line from the published
  menu and adjust the details. Durations are for planning and do not reserve time.
- Open **Reset options** on a computer or **Sample tools** on a phone.
  **Reset sample data** restores records across all five examples and keeps your choices.
- **Start over completely** resets those choices too.
- Closing or reloading discards the session. Use fictional information. No real messages,
  invoices, public links or payments are created. Nothing touches your own records.

### Go live

Before installing, check **What carries over** and the allowed actions. After installing,
open **Setup assistant → Go live** on the owner computer. Run the checks, test a paired
staff device and review roles. Do one real task in the staff app. You can close the
guide and return later. Check the actual result before confirming it. A matching log
entry could belong to somebody else. Resetting the guide only resets your progress.

### Try it on two devices

[Open Workshop on your computer](app/SETUP.md#open-workshop-for-the-first-time). Choose **Explore a sample business**,
pick an app, then **Try together → Create practice code**. On a phone, scan the code
on the same trusted Wi-Fi. Try approving a repair, taking a number or completing a
visit together. **End practice** closes the connection. No Recued sign-in is needed.

For a custom round, choose **Use my sample business and form** before creating
the code. Check the name, question, workflow and selected service that the other
device will see. Try answering, requesting a correction or following up tomorrow.
Only use non-sensitive details. The temporary connection is unencrypted, accepts
one guest and ends after 15 minutes or when you close the exercise. It grants no
business access. The standalone HTML file can only show one device at a time.

### Ready to use your own details?

Choose **Start my business** in the sample, or **Start my own business** on the welcome page.
Pick **Just me**, **My team** or **Customize everything**. Both quick starts stay on this
computer. You decide who gets access later. Have a file of existing records? Choose
**Bring my existing data** for an app that supports it. You can preview the file after setup.

In the standalone demo, **Save demo style** downloads the app choice, name and colour only.
**Save my setup** also keeps your starting choices, blank form and service menu if you made them.
Use **Open demo style** on Workshop’s welcome page for either file. Choose separately
whether to keep the proposed appearance, form and menu. Review **Documents** and
**Pricing rules** before publishing. Sample records and answers never come along.

**After setup**, use **Your first day** in Workshop Manager to pick up your next task.
**My first week** offers a next step as you begin using the app. It fades away as
you get going and stops after seven days. Choose **Help me** whenever you need it. Staff can use
**Help me** (the **?** button on phones) and **My training** for their own role.

In **Workshop Manager → Overview → Weekly review**, compare the last seven full days
with the week before. Check what still needs a reply, a decision or an invoice.
Choose one app under **All sources** or review the entire list. Open the suggested
task, postpone it until tomorrow or next week, or mark the
suggestion resolved. These choices stay on this computer. The work itself stays
in its original app.
[See an example of the weekly review](app/SETUP.md#weekly-review).

## Try any app before setup

**You can try every app without installing Recued.** Workshop uses examples. Nothing you do in practice is saved or sent.

1. Open Workshop on your computer.
   - **Windows** — [Download the desktop ZIP](https://github.com/recued/recued-workshop/releases/latest).
     In File Explorer, right-click it and choose **Extract All**. Open the extracted **Recued Workshop** folder
     and double-click **Open Workshop.cmd**. You may see just **Open Workshop**. If Windows asks whether to run it,
     choose **Run**. A command window opens.
     [If Windows blocks it](app/SETUP.md#if-windows-blocks-it), unblock the ZIP first.
     If you have the source files instead, use the [PowerShell instructions](app/SETUP.md#windows).
   - **Mac** — [Download the Mac app](https://github.com/recued/recued-workshop/releases/latest) and open the download.
     Drag **Recued Workshop** onto the **Applications** folder beside it. Then open it from there.
     Your Mac asks once whether to open a download. Choose **Open**.
   - **Linux** — Follow the [Linux setup steps](app/SETUP.md#mac-and-linux) to open Workshop from the source folder.

   Setup opens in your browser. [If it doesn’t open](app/SETUP.md#in-the-browser), use the link in the window
   that started Workshop, or click **Recued Workshop** in the Dock on a Mac. Keep that window, or that app, open
   unless setup says you can close it.
2. Choose an app in your browser and select its practice button. In Marketing Desk choose **Try a morning review**.
3. Follow the example. Approve a $280 repair as the driver, assign Alex a visit, pick Sam’s photos, compare two night shift questions, or call A-1 to Counter 1 and watch the wall screen.
4. Select **Try again** to explore another outcome or **Set up my own business** to continue with the guide.

<details>
<summary>See the app choices and sample screens</summary>

![Workshop with Customer Desk selected](app/guide/choose-app.png)

![Sam can approve or decline a sample brake repair](app/guide/approve-repair.png)

![Sam’s portrait is selected for approval and the wider photo is unchecked](app/guide/review-photos.png)

![The practice wall calls A-1 to Counter 1](app/guide/call-number.png)

</details>

## Use an app with your team

1. [Open Workshop](app/SETUP.md#open-workshop-for-the-first-time), choose your app and select **Set up**.
   For a head start, choose **[Setup templates](app/SETUP.md#setup-templates)** and preview one that fits your team.
2. Already have [Recued](https://recued.com)? Start it, [check the address and version](app/SETUP.md#use-existing-recued)
   and select **Use existing Recued**. For a new copy, select **Install and start Recued**, then **Check Recued**.
   For your first device, [pair in Recued](app/SETUP.md#pair-your-first-device)
   and save the 24 recovery words there. Return to Workshop and select **I’ve finished pairing**.
3. Choose how you work. You can preview your business name and colours here.
   Start on **This computer only** or allow phones on a
   [private staff network](app/SETUP.md#who-can-reach-it).
4. Select **Review installation**. Follow any fix Workshop suggests, review the permissions and select **Install**.
5. In **Setup assistant**, select **Check readiness** to see what to do next.
   Select **Open it on this computer** or scan your personal QR code if you enabled phones.
   Give each teammate their own code under **People and screens**.

Need a break? Choose **Save and finish later**. [Resume setup](app/SETUP.md#resume-setup) on the same computer within 30 days.
After installation, reopen Workshop anytime to [change your choices or check readiness](app/SETUP.md#setup-assistant).

**Running your business?** Open **Recued Workshop** on a Mac or double-click **Open Workshop.cmd** on Windows.
On Linux, run `npm run manager` in the Workshop folder. [Workshop Manager](app/SETUP.md#workshop-manager)
opens with **Today’s priorities**. See what needs approval, how work is distributed and
which customers need a follow-up. Open an overdue invoice or the right staff list from there.
Choose **Sales & marketing** for money received, unpaid balances and optional campaign results.

Set up your [Business profile](app/SETUP.md#business-profile) once, then choose which teams can see
your contact details and opening hours. In [Employees](app/SETUP.md#employees), give each person
the roles they need and turn off their linked sign-ins together when they leave.

**Need another app?** Choose **[Add another app](app/SETUP.md#run-several-apps-together)** in Workshop Manager.
For example, add Queue Desk at reception while the team keeps working in Customer Desk.
Each app has its own staff sign-ins, links and backup. One launcher starts and stops them all.

**Already know this customer?** Open **Workshop Manager → [Sharing](app/SETUP.md#sharing)**.
Choose which teams can [find a customer](app/SETUP.md#shared-customers) when booking a visit
or giving out a number. Separately, choose which [work summaries](app/SETUP.md#linked-work)
managers can see on the contact in Customer Desk. Review the fields and staff roles before
turning either choice on. Private contact notes stay in Customer Desk.

**Does your team work out discounts or service charges?** Open **Workshop Manager → [Pricing rules](app/SETUP.md#pricing-rules)**.
Try a tax-included or tax-added example. Change a rate and watch the total change.
When it looks right, choose which teams can use **Prices** on their phones.

**Want a form with your own logo and wording?** Go to **Workshop Manager → [Documents](app/SETUP.md#document-designer)**.
Start with a quotation, work order or service report. Choose the fields and who can use the
design. Staff can fill it in on a phone and print or save a PDF. To keep numbered copies,
check **Numbering** and turn on **Issue** for the people who need it. You can find an earlier
invoice, receipt or work order in **Issued documents**.

**Need approval first?** Turn on [owner review](app/SETUP.md#owner-review-before-issue)
for a design. Staff submit a draft and the owner checks it before it gets a number.
For [customer sign-off](app/SETUP.md#customer-sign-off), share a private link to one
issued copy. The customer can approve, request changes or decline on a phone.

**What happens after a reply?** In **Issued documents**, choose **Needs revision** to
update a copy or **Ready to invoice** to [turn an approved quotation into an invoice](app/SETUP.md#revise-a-document-or-prepare-an-invoice).
Workshop keeps the original and its reply, then lets you preview the new copy before issuing it.

**Has a customer paid part of an invoice?** Open the invoice and choose **Record payment**.
Workshop shows what is still due. Choose **Prepare receipt** beside the payment to
[issue a receipt for that amount](app/SETUP.md#record-a-payment-and-issue-a-receipt).
In Customer Desk you can [start with a prospect](industries/customer-desk/README.md#quote-a-prospect)
and find the quotation, invoice and receipts together.

**Taking a break for maintenance?** In Workshop Manager, use [Automations](app/SETUP.md#automations)
to pause checks in the apps you choose. Open [Backups](app/SETUP.md#backups) to make and verify
a separate copy of each selected app. Back up your business records in Recued too.

**Want a closer look at one app?** Choose **[Dashboard](app/SETUP.md#owner-dashboard)** under that app
to see what needs a follow-up and open the relevant staff list.

Want to use your team’s own words? Open **Setup assistant → [Business settings](app/SETUP.md#business-settings)**.
Rename a screen, make a phone number required or choose where staff start. Review a draft before anyone sees the changes.

Setting up another location? In **Setup assistant → Setup templates**, choose **Create from saved setup**.
You can share preferences, colours and a short task list. Each location sets up its own staff access.

**Before your first day**, choose **Start guided training** to try a sample task alone or with a teammate.
Then open the [Opening checklist](app/SETUP.md#opening-checklist) to test your devices and links.
If you get stuck, choose **Something isn’t working** and pick the problem you see.

**Bringing someone new onto the team?** Open [Team readiness](app/SETUP.md#team-readiness) in **Setup assistant**.
Give them their own code. They can open **My training** in the staff app to practise their role and
pick up where they left off. You can check their progress, replace a phone or review a departure here.

Open **[Shift desk](app/SETUP.md#hand-over-a-shift) → My work** to pick up a task or pass it to a teammate.
**End of day** shows what needs attention tomorrow. Background checks are optional.

**Already have data?** Open [Bring your data](app/SETUP.md#bring-your-data) in **Setup assistant**.
Choose what to move, try a small file and check the saved results. Customer Desk also accepts
[exports from your old CRM](industries/customer-desk/README.md#move-from-another-crm) without connecting an account.

Before updating or moving to another computer, open **Setup assistant → Updates and recovery**.
Workshop can [check for updates](app/SETUP.md#updates-and-recovery), remind you when a copy is due and
[verify your encrypted backup](app/SETUP.md#back-up-or-move-workshop). Back up business records separately in Recued.

Working away from the business? [Pair a phone for remote access](app/SETUP.md#remote-staff-access)
to use the same staff app on mobile data. In Customer Desk you can [save jobs on your phone](industries/customer-desk/README.md#work-without-a-connection)
and pick up an unfinished visit after the phone closes the app. Remote access needs a version of Recued with staff paths.

You can start on one computer. Add [customer links](app/SETUP.md#an-address-for-your-customers),
email or [local face matching](industries/event-photos/README.md#local-face-matching) when you need them.

## Where to go next

- [Reopen setup, start or stop Workshop](app/SETUP.md#open-setup-again-start-or-stop)
- [Add people and change what they can do](app/SETUP.md#people-and-screens)
- [Log a call, schedule a visit or bring a customer spreadsheet](industries/customer-desk/README.md)
- [Prepare for a photo event](industries/event-photos/README.md#event-checklist) or [manage staff photos](industries/event-photos/README.md#staff-directory)
- [Back up your photos and settings](app/SETUP.md#pictures)

[Setup and troubleshooting](app/SETUP.md) · [Developer guide](shared/DEVELOPMENT.md)

## License

You can adapt Workshop for your business or sell a version to clients. The [MIT License](LICENSE) covers
Workshop’s own code, industry apps, packs and recipes. Include the copyright and permission notices
with copies or substantial portions.

[Recued itself](https://github.com/recued/recued/blob/main/LICENSE) remains under AGPL-3.0-only.
[Third-party components](THIRD-PARTY.md) keep their own licenses.
