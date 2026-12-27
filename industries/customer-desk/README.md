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

## Who sees what

Use **People and screens** in setup to issue a personal code for each staff member. See
[remote staff access](../../app/SETUP.md#remote-staff-access) for phones on mobile data.
Customer Desk has no public customer page.

| Role | Access |
| --- | --- |
| Manager | All office views, custom fields and the latest 200 changes in Team history. |
| Office | All contacts, activities, jobs, dispatch, sales, files, reports and shared office views. |
| Service worker | Assigned jobs, including amounts, job notes and attachments, plus contact name, mobile and email while opening a job. No contact list or unrelated history. |
| Wall screen | One count of unfinished jobs. |

Keep private notes on the contact. Check copied notes before assigning a job. A reassignment changes
who can open the job and download files. Copies already downloaded stay with the person who saved them.
Back up both Recued and the [Workshop files](../../app/SETUP.md#pictures).

## Make it yours

- Use **More → Custom fields** to add, rename, reorder or hide details. Hidden values survive later edits.
  Add suggested categories there or type a category on a contact.
- Use **Filters** to narrow a list. Select **Table** for columns, **Board** to see stages, or **Day**,
  **Week** and **Month** in Calendar. Use **Save view** to keep the filters for yourself or the office.
  **Pin** in More keeps a shortcut on this device.
- **Sales** groups enquiries, offers and outcomes. **Reports** totals priced sales by stage, minutes and jobs.
  Use one currency for the business. Blank amounts stay unpriced.

## Bring a spreadsheet

Start with a small sample. In **More**, choose **Import contacts**, then **Import activities**.
Download the example CSV in each window. Use CSV, TSV or the first sheet of an Excel workbook, up to
200 data rows at a time. Format dates, phone numbers and IDs as text. Review the names before pressing
**Import rows**. Each successful row stays saved if the import stops.

For linked history, supply a stable source, account and record ID. Repeat imports with these IDs skip
existing rows, even if the spreadsheet has changed. Rows without identifiers can only be imported as
standalone contacts and will be added again if repeated. Keep one person in charge of importing.

See [field mapping for an exporter](IMPORT.md) for precise column names, dates and custom values.
