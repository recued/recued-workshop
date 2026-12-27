# Customer Desk

Keep calls, follow-ups, sales and service visits on one customer timeline. You can start with one phone.
When you add a team, each person uses their own code to open the same staff app.

## Try it

Open [Workshop](../../README.md), choose **Customer Desk** and select **Try a practice business**.
Pick any of these three short examples. Practice uses made-up records and saves nothing.

| Starting view | What to try |
| --- | --- |
| Personal Contact Log | Log Robin’s call and plan when to call back. |
| Sales Office | Record an offer for Hazel and see how a decision changes the sales totals. |
| Home Services | Give Alex a job and watch the office see it start and finish. |

After installation, select the starting view and press **Check my setup**. Changing this choice changes
the main tabs. Your contacts and history stay together. Open **More** to find the other views.

## From the first call to the last visit

1. In **Contacts**, choose **Add contact**. A display name is enough to start.
2. Choose **Log activity**. Record the call, any notes, how long it took and when you need to call back.
   **Today** shows due and overdue follow-ups. Use **Calendar** to look further ahead.
3. If someone needs a visit, open the call and choose **Create job**. Check the copied notes and address.
   You can leave the job pending with no date, worker or price. The original call stays on the timeline.
4. Open **Dispatch**, choose the job, then **Edit job**. Assign the worker, add the time and choose **Scheduled**.
   On the worker’s phone, **My jobs** shows the visit. They can call, open directions, choose **Start job**,
   add a work note, attach a photo or PDF and choose **Complete job**.
5. The office sees updates while connected. If someone else edited the job first, reopen it to check their changes.
   Work notes are separate, so a new note leaves previous notes intact.

<details>
<summary>See the same visit in the office and on Alex’s phone</summary>

![The office sees the original call, the current visit and Alex’s work note](../../app/guide/customer-desk-office.png)

![Alex can call Robin, open directions and complete the assigned job](../../app/guide/customer-desk-phone.png)

</details>

**Map** plots jobs with coordinates relative to each other. Addresses work for directions without coordinates.
Opening **Directions** sends the location to Google Maps. Reminders appear in the app while you use it.
**Save draft** keeps one unfinished form on this device. Connect to save it to Recued.

## Start the day

Open **Today** to see visits and callbacks. Two shortcuts appear when there’s something to review.
You can also find them in **More**.

- **Needs attention** flags overdue follow-ups, jobs without a worker or time, missed visits, waiting
  work and sales without a next step. Open an activity to add a **Next action**, choose who owns it and
  set the follow-up time. Tick **Awaiting reply** to keep it on the list while you wait.
- **What changed** shows the latest updates from colleagues since you last used this device. For a
  longer history, managers can open **Team history**.

For a daily reminder, turn on **Customer Desk morning briefing** in Workshop setup. Choose a time
or keep 7 am. Recued sends counts of overdue follow-ups, waiting or return visits and unassigned jobs
to your notification channels. Customer names, addresses and notes stay out of the message.

## Plan return visits and regular service

- Open a contact and choose **Add location**. Give each site an address and add equipment such as a boiler
  with its serial number. Open the location to see previous work or choose **Schedule service** for that unit.
- For a job that needs another visit, choose **Pause or return** after starting work. Choose what’s
  missing or select **Return visit**. The office can edit the next visit time and reassign the job.
  Choose **Resume job** on arrival. Work notes show who started, paused, resumed or completed the job.
- For regular work, set **Repeat** on a new job or follow-up. Choose weekly, monthly or yearly and
  include the first date in the count of 2 to 52. Check the last date before saving. Each occurrence is
  a separate record. **View series** groups them so you can change selected dates individually or
  use **Bulk edit** to reassign the remaining work. If saving stops, check the calendar before adding more.

## Who sees what

Use **People and screens** in setup to issue a personal code for each staff member. See
[remote staff access](../../app/SETUP.md#remote-staff-access) for phones on mobile data.
Customer Desk has no public customer page.

| Role | Access |
| --- | --- |
| Manager | All office views, business terms, custom fields, contact merges, import undo and the latest 200 changes in Team history. |
| Office | All contacts, activities, jobs, dispatch, sales, files, reports, imports, exports and shared office views. |
| Service worker | Assigned jobs, including amounts, job notes and attachments, plus contact name, mobile and email while opening a job. No contact list or unrelated history. |
| Wall screen | One count of unfinished jobs. |

Keep private notes on the contact. Check copied notes before assigning a job. A reassignment changes
who can open the job and download files. Copies already downloaded stay with the person who saved them.
Back up both Recued and the [Workshop files](../../app/SETUP.md#pictures).

## Make it yours

- Times follow your device. Choose **More → Time zone** to use one time zone across devices with
  your staff account. Everyone sees the same appointment in their own time. Birthdays stay on the same date.
- Managers can open **More → Business terms** to rename the main tabs, add activity types and name
  their own job stages. Choose what each stage counts as so reports and staff actions still work.
- Use **More → Custom fields** to add, rename, reorder or hide details. Hidden values survive later edits.
  Add suggested categories there or type a category on a contact.
- Use **Filters** to narrow a list. Select **Table** for columns, **Board** to see stages, or **Day**,
  **Week** and **Month** in Calendar. Use **Save view** to keep the filters for yourself or the office.
  **Pin** in More keeps a shortcut on this device.
- To update a group, filter the list and choose **Edit categories** in Contacts or **Bulk edit** on a
  work list. Select the records to change and check the count before confirming.
- **Sales** groups enquiries, offers and outcomes. **Reports** totals priced sales by stage, minutes and jobs.
  Use one currency for the business. Blank amounts stay unpriced.

## Bring a spreadsheet

Start with a small sample. Download the example CSV in each import window. Use CSV, TSV or the first
sheet of an Excel workbook, up to 200 data rows at a time. Format dates, phone numbers and IDs as text.

1. If your old contact log has custom fields, a manager can use **More → Import field settings**.
   Review one account’s field names and visibility before applying them to the whole business.
2. In **More**, choose **Import contacts**, then **Import activities**. If your old app saved plain
   dates and times in UTC, tick **Times without an offset are UTC in this file** before choosing the
   activities file. Review the names and counts before pressing **Import rows**.
3. Check **Import history** for skipped or missing rows. Each successful row stays saved if the import
   stops. A manager can **Undo import** to archive untouched rows. Edited records, work with files or
   notes and contacts with active links stay in place. Undo activities before contacts.
4. In **Possible duplicates**, a manager can compare matches by name, phone or email. Confirm only
   when both records belong to the same person. The selected contact keeps its details and gains missing
   values, notes, locations and history. The other contact stays in the archive. There’s no undo for a merge.

For linked history, supply a stable source, account and record ID. Repeat imports with these IDs skip
existing rows, even if the spreadsheet has changed. Rows without identifiers can only be imported as
standalone contacts and will be added again if repeated. Keep one person in charge of importing.

For a copy of your records, choose **More → Export**. Download all six sheets in one Excel workbook
or a single sheet as CSV. Keep the file private. It includes archived records and hidden fields.
Attachments stay in Workshop, so keep your usual backups.

See [field mapping for an exporter](IMPORT.md) for precise column names, dates and custom values.
