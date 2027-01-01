# Customer Desk field mapping

## Vendor files and connected accounts

Back up both systems. Open **Contacts → Import from a file** with a manager code. The same
assistant is available under **More → Migration assistant**. File imports work with the optional
connections switched off. Existing installations need Customer Desk pack version 4 or newer for
background imports and version 5 for large office searches. With [version 6](#long-lists) Recued saves
long lists by itself. Pause rules that include imported records and ask colleagues to wait before
editing the same records.

### Vendor files

Choose your old app. Open **Example files and date settings** for a sample of each list
Customer Desk accepts. Try the examples in a test account or compare your own small export
before moving everything. The available headings and history vary by export.

- In [HubSpot](https://knowledge.hubspot.com/import-and-export/export-records), select the view you
  want under **CRM → Contacts**. Export a CSV with English headings and **Record ID**. Notes are separate.
- Ask your [Salesforce administrator](https://help.salesforce.com/s/articleView?id=sf.admin_exportdata.htm&language=en_US)
  for **Contact.csv** and optionally **Task.csv** and **Note.csv** from the Data Export backup.
  The notes reader accepts classic notes. [Enhanced Notes](https://help.salesforce.com/s/articleView?id=000271001&language=en_US&type=1)
  and their files stay outside the import.
- In [Pipedrive](https://support.pipedrive.com/en/article/exporting-data-from-pipedrive), use
  **Tools and apps → Export data**. Export **People**, **Activities** and **Notes** separately.
  Include the person ID in each history file. Choose plain text for notes if available.
- In [Zoho CRM](https://help.zoho.com/portal/en/kb/crm/faqs/data-administration/export/articles/faqs-exporting-data-from-zoho-crm),
  use **Setup → Data Administration → Export**. Export **Contacts** with record IDs, then
  **Notes** with **Contacts** as the parent module. Keep the parent IDs. Compare totals with
  Zoho in case the export only included some of your notes.
- In [OnePageCRM](https://help.onepagecrm.com/article/753-export-contacts), use **Import and Export → Contacts Export to file**.
  Choose the dataset including notes and calls, then CSV. Keep **Contact ID**.
- In [Capsule CRM](https://capsulecrm.com/support/account-and-security/exporting-and-canceling-your-account/),
  use **Account Settings → Export Data**. Select the ZIP you receive or the contacts file inside it.
  Keep **Contact ID** and the history column. Check **View field mapping** before saving.
- For Jobber, see [Clients and visits](#jobber-clients-and-visits) below.

For your first file, keep the suggested address book **Main**. No account number is required.
If you have several accounts, use **Name this address book** to tell them apart. For later files
from the same account choose that address book again. **A different account** starts a separate
list, even if both systems use the same record numbers.

| Source | Example contacts file and headings | Optional history file and headings |
| --- | --- | --- |
| HubSpot | Contacts.csv · Record ID, First Name, Last Name, Email, Phone Number | Notes.csv · Record ID, Associated Contact IDs, Note Body, Activity date |
| Salesforce | Contact.csv · Id, FirstName, LastName, Email, MobilePhone | Task.csv · Id, WhoId, Subject, Description, CreatedDate. Note.csv · Id, ParentId, Title, Body, CreatedDate |
| Pipedrive | People.csv · Person - ID, Person - Name, Person - Email - Work | Activities.csv · Activity - ID, Activity - Contact person ID, Activity - Subject, Activity - Add time. Notes.csv · Note - ID, Note - Person ID, Note - Content |
| Zoho CRM | Contacts.csv · Record Id, First Name, Last Name, Account Name | Notes.csv · Record Id, Parent Id, Note Title, Note Content, Created Time |
| OnePageCRM | onepagecrm_contacts.csv · Contact ID, First Name, Last Name, Organization | Same file · Notes, Call notes, Meeting notes |
| Capsule CRM | Contacts.csv · Contact ID, First Name, Last Name, Organization | Same file · History |
| Jobber | Clients.csv · J-ID, First Name, Last Name, Email, Main Phone, Property Street 1 | Visits.csv · Job #, Date, Visit title, Visit completed, Client email, Client phone, Time tracked |

OnePageCRM and Capsule can put several events in one cell. Each recognized history column
becomes one undated entry per contact. Line breaks are preserved. A later export with changed
text will flag a difference and keep your previous entry. If several phone or email columns map
to one field, check their order under **View field mapping**. The first filled value wins.

For Salesforce and Pipedrive, notes can accompany tasks or activities or be the only history file.
Customer Desk keeps each note's original ID and gives it a separate reference starting with
`note:` to avoid mixing it up with a task or activity that has the same number.

Use English headings, text IDs and UTF-8 CSV or TSV, the first sheet of an XLSX workbook, or a
JSON array of flat records. Select the lists separately or put a ZIP containing all lists in the
first box. For separate ZIPs choose each in its own box. Inside ZIPs, use the filenames above.
Numbered parts like `Contacts_001.csv` and `Contacts_002.csv` need consecutive numbers from 1
and identical columns in the same order. Only combine files from the same account.
Remove unrelated files from the ZIP first. Use explicit time offsets. Only select **Times without
an offset are UTC** if the source saved those times in UTC. Check any dates flagged in the comparison.

### Jobber clients and visits

1. In [Jobber](https://help.getjobber.com/en/articles/export-client-information/), choose
   **Clients → More Actions → Export Clients → CSV**. Keep [J-ID](https://help.getjobber.com/en/articles/quote-and-invoice-import-columns/).
   A value like `101_301` means client 101 and property 301. Each property becomes a service
   location on that client. Conflicting details for one client stop the comparison.
2. For visit history, export all columns of the [visits report](https://help.getjobber.com/en/articles/visits-report/).
   Choose both files in Customer Desk. Only completed visits become recorded history. Time tracked
   becomes minutes. Scheduled hours and dates without a time stay in the notes. Customer Desk
   leaves assignments, unfinished work, invoices and calendar appointments alone.
3. If the visits file has **Jobber Client ID** and **Visit ID**, the first comparison uses those
   IDs. Otherwise review the excluded rows. **Compare with additional matching** is optional.
   A missing client ID needs an email and phone pair that identifies exactly one client in
   the supplied list. A missing visit ID needs a unique job number and date pair. Include all
   clients when checking for shared details. Customer names alone never create links.
4. Check **Review matched IDs** and download the loss report for the full list. A changed date
   or date format can create another entry for the same visit. Use **Compare with original IDs only**
   if unsure. Neither comparison writes records. Choose **Approve import** only after checking.

### Review and finish

1. Choose **Prepare comparison**. Nothing is written to the register yet. Check **What will transfer**,
   **Simplified** and **Unavailable or unverified**. History needs a single contact in the supplied
   list. Unlinked or ambiguous history and archived records are excluded. Tasks and activities become
   logs at creation time. Deals, workflows, permissions and attachments stay outside Customer Desk.
2. Expand **How many values stay in the source?** to see the number of filled cells in each
   unsupported column. **Download loss report** gives you a text file with all the excluded IDs,
   adjustments, reasons and existing differences. **Download comparison** gives you the full JSON
   report. The phone shows a sample when the lists are long.
3. Choose **Keep a private copy** if you need the original files on Workshop after verification.
   Acknowledge the changes and choose **Approve import**. Workshop checks again before saving,
   then verifies the result. Matching IDs preserve existing edits. Review any differences.
4. You can close the browser once Workshop is reading the source. Leave Workshop and Recued running.
   **Pause** stops the saving. What is saved stays. If Workshop closes in the middle, Recued still finishes
   the list you approved. After a pause or restart, sign in as the same manager, choose
   **Resume and compare** and review again. Workshop then offers only what is missing.
5. Choose **Save and close** when finished. You can start another import and keep the report.

Each list can contain up to 50,000 rows and 500 columns across all parts. The combined history
can contain up to 50,000 entries. Uploads are limited to 20 MB combined,
with up to 250 entries per archive and 50 MB expanded. A connected list stops at 50,000 records or 50 MB.
Workshop reads up to 1,000 records at a time from Recued. It holds the full register in memory on
the Workshop computer. Ordinary office searches send one page to your phone. Tools such as
**Possible duplicates**, **Import history** and a device-only contact log comparison can still read
the complete register on your device. Use a computer for those tools on a large account.
Split large files into smaller groups with each contact and its history together. Choose the same
address book for every group.

### Long lists

Customer Desk pack version 6 needs [Recued 27.1.1 or newer](../../app/SETUP.md#from-recued-26-to-27).
Workshop then hands Recued the approved contacts as one list and the history as another. Recued
compares each list once more, saves it in the background and keeps its place through a restart.
If Recued cannot save one of the records, nothing of that list is saved, and the message names
the record and the reason.

A manager code made with an earlier version still works, but saves one record at a time. A long list can take
hours that way. To change that, the owner opens the manager's contract in Recued and turns on
**Import customer contacts**, **Import customer history** and **Save an import**. The first time, Recued
may ask the owner before it saves. Codes made with this version have all three.

### Saved imports

Workshop handles one background import at a time. To switch accounts before finishing, pause
the import if needed and choose **Save for later**. Recued stops saving it too. Resolve any pending
request in Recued first.
Only the original manager can open these files and reports in the staff app.

- In **More → Migration assistant → Saved imports**, choose **Review saved import → Resume and compare**.
  Workshop checks the current register, skips IDs already saved and waits for your approval again.
- Choose **View report** for a finished import. **Download source copy** saves a ZIP with the
  original files or the pages actually received, including skipped data. A connection can only
  supply fields it has permission to read. Keep your original backup too.
- Workshop encrypts the files and reports on the business computer. It keeps source data for
  unfinished imports and removes it after verification unless you chose to keep it. Reports
  can include filenames, IDs, dates and field names. Downloads are unencrypted. Store them privately.
- **Remove source copy only** keeps the finished report. **Delete saved import** removes the report
  and any remaining source copy, including the restart point for unfinished work. Neither action
  changes records already saved in Recued. To undo untouched rows, use **More → Import history**,
  starting with activities and then contacts. Shared business settings stay in place.

### Other spreadsheet

For a one-time list of up to 200 contacts, choose **Other spreadsheet**. The first row should
have column names. Pick a column for the person's name or company and check the other suggestions.
For example, you can match a column called **Telephone** to **Mobile phone** without editing the file.
Use **More contact fields** for separate first and last names. Review skipped columns before choosing
**Import rows**. The preview flags a shared email, phone or name in the file or the active contacts.
Possible matches start unchecked. For two new people who share a phone, check both if you want
two contacts. For a repeated row, select just one. Each selected row creates a separate contact.
The preview report lists data row numbers and results without personal details.

Workshop checks again before saving and asks you to review if the matches changed.
Open **More → Import history** to distinguish rows left out by choice from missing rows.
If saving stops, compare with the original file before trying again.
To preserve record IDs across repeat imports, use
the named app or the [contact log format](#move-one-account).

### Optional connected account

Skip this section for file imports. If the owner already has a HubSpot connection named `hubspot`
in Recued, they can enable **Use a connected HubSpot account** in Workshop setup. Setup first lists what
HubSpot has to allow. Select **Turn it on** once more to agree. Managers then see
**Connected accounts → Read from HubSpot**. If you intend to use both methods, enter the numeric
Hub ID as the address book name on the first file import. A different name creates a separate list
and can duplicate contacts.

Customer Desk for HubSpot version 2 reads each list in Recued, 100 records at a time. If HubSpot asks to
wait, Recued waits and goes on by itself. The page shows the reason and the time. Workshop takes
the list once it is complete. The import stops if HubSpot is connected to another account in the meantime.
Neither can tell if HubSpot left out records or changed them during the read. Compare counts with
the original CRM.

## Individual spreadsheets

Export one file for contacts, another for activities and optionally one for field settings. Use UTF-8
CSV or TSV, or put the data on the first sheet of an Excel workbook. Keep IDs, phone numbers and dates
as text. The individual imports accept up to 200 data rows per file and one row for settings. Column order is free. Unmapped
columns are listed for review and skipped. Leave out passwords and staff access codes. Test a few linked records first.

## Move one account

In **More → Migration assistant → Contact log files**, a manager can compare a whole source account before saving.
Back up Recued and pause automations that might act on new records. Test a few rows first.

1. Select **Contacts**. Add **Activities**, **Categories** and **Settings** if available.
   Each file needs the same `Source` and `UserID`. Contacts and activities need `SyncID` or `ID`.
   Use UTF-8 CSV, TSV or the first sheet of an Excel workbook. Each file can be up to 5 MB.
   The assistant checks up to 50,000 rows per data file and one settings row.
2. Use the columns below. For categories, use `Source,UserID,SyncID,ID,Name,isDeleted`.
   Match `CategoryID` to the category’s `SyncID` or its fallback `ID`. Active category names become
   suggestions. Deleted names can label historical contacts. Activities require an active contact.
   An unmatched or archived contact stops the comparison. Resolve that link before saving.
3. For UTC data from the old system, select **Times without an offset are UTC**. Choose **Compare account**.
   Check sample times in your time zone, links, field names and counts. If the files change shared
   categories or field settings, confirm those changes separately before **Approve import**.
4. Workshop can finish on the business computer while your phone is closed. Review any differences
   before switching. Choose **Save and close** to keep the report in [Saved imports](#saved-imports).
   Records outside the file stay in Recued.

For the older on-device workflow, choose **Use this device only** on a private device with browser
storage. Keep the window open after **Start migration**. Closing it pauses after the current row.
Open the assistant with the same manager code on the same device and choose **Resume migration**.
The browser keeps the source until verification or **Forget source files**. **Forget report**
removes the last local report. If the device loses its storage, compare the original files again.

## Identity and dates

All three files accept `Source,UserID,SyncID,ID,DateUpdate,isDeleted`.

| Heading | Meaning |
| --- | --- |
| Source | Stable name for the originating application or instance. Alias `external_source`. |
| UserID | Source account as text. Alias `external_account_id`. |
| SyncID | Stable source key as text. Alias `external_id`. Falls back to `ID` when blank. |
| ID | Original row number, retained separately even when SyncID is present. |
| DateUpdate | Original source update time, preserved as text. |
| isDeleted | `1` archives the imported row. `0` or empty leaves it active. |

The reference for each type is the tuple `(Source, UserID, SyncID or ID)`. IDs keep leading zeroes.
Recued generates separate local keys, authors, timestamps and revisions. Contact and activity IDs have
separate namespaces. Duplicate keys within a sheet are errors. The preview skips keys already present
in its current list. The exception is an untouched record archived by **Undo import**, which can be
imported again in place. The import does not synchronize later edits. Avoid simultaneous imports.
Standalone contacts may omit all source keys. Repeating those rows creates additional contacts.

Use blank cells for unknown values. MySQL zero dates become absent. For `Date` and `BellTime` use
ISO 8601 timestamps with a known offset, such as `2026-07-15T16:00:00Z` or `2026-07-15T12:00:00-04:00`.
For a legacy system that stored UTC, select **Times without an offset are UTC in this file** before
choosing the activities file. This also accepts `2026-07-15 16:00:00`. All three examples show noon
in Toronto that day. For local source times supply the correct offset for each date in the exporter.

Customer Desk stores visits and follow-ups as UTC instants. Display and editing use each staff member’s
chosen time zone or their device time. `CreateDate` and `DateUpdate` retain the original text. Source
details interpret plain MySQL timestamps there as UTC. Birthdays are calendar dates.

## Contacts

`Name,FirstName,LastName,Company,Category,CategoryID,Mobile,Email,Work,Home,Fax,Address,Birthday,Gender,CreateDate,Notes,Latitude,Longitude`

- Supply a display name, first or last name, or company. A name is never used to look up a contact.
- Join the source category on its account and reference. Export its name in `Category` and its original
  reference in `CategoryID`. The contact keeps both. **Contact log files** can also resolve the name
  from a separate categories file.
- Birthday uses `YYYY-MM-DD`. Gender is optional text. CreateDate and DateUpdate are source metadata.
- To import history for an archived contact, load the contact as active, add its history, then archive it
  after any open work is resolved.

## Activities

`ClientID,Description,Date,Duration,BellTime,Kind,Stage,Notes,Address,ActivityType,NextAction,Amount,s1,s2,s3,s4,s5,s6,s7,s8,s9,s10`

- `ClientID` must match the contact's chosen external key within the same source and account. Export the
  resolved key when an older system mixes numeric IDs and sync IDs. References to a merged contact
  follow the link to the retained contact. Other missing or archived targets are rejected.
- Description is required. Duration is whole minutes. Convert units in the exporter. Date is the activity
  or visit time. BellTime is a separate follow-up. Use Notes for more detail.
- ActivityType names the activity, for example `Call`. NextAction describes what to do at BellTime.
  Supply BellTime with NextAction. Amount uses major currency units with up to two decimal places.
  Leave unknown amounts empty. A zero amount means a known price of zero.
- Kind defaults to `log`. Stage defaults to the first value shown below. A scheduled job needs Date and
  a reminder needs BellTime. Jobs start without a staff assignment. Assign them in Dispatch.

| Kind | Stages |
| --- | --- |
| log | Recorded |
| reminder | Open, Done |
| job | Pending, Scheduled, Working, Waiting for parts, Waiting for customer, Waiting for approval, Return visit, Completed, Cancelled |
| sale | Enquiry, Quoted, Won, Lost |

## Field settings

`Source,UserID,SyncID,ID,DateUpdate,isDeleted,s1,s2,s3,s4,s5,s6,s7,s8,s9,s10,sn1,sn2,sn3,sn4,sn5,sn6,sn7,sn8,sn9,sn10`

A manager can load one active account row with **Import field settings**. Use `sn1` through `sn10` for
distinct field labels and `s1` through `s10` for visibility (`1` visible, `0` hidden). Review the preview.
Settings apply to the entire business. Reconcile different account definitions before combining data.
On the activities sheet, keep the actual text in all ten slots, including hidden values. Without settings,
populated slots appear as **Field 1** through **Field 10**. Managers can change them in **Custom fields**.

## Check the result

Compare the saved, skipped and missing counts in **Import history** with the original file. A batch is
tracked once a row saves. Check the preview for files where every row was skipped. **Undo import** covers
untouched contacts and activities. It leaves field settings, merges, edits and linked work in place.

**Export** provides Contacts, Activities, Locations, Notes, Settings and Fields. Extra columns include
local references for linking sheets. Only the import headings above are read back. Keep a separate full
backup for restoring files, staff assignments and work history. Excel preserves text IDs. In CSV, text
that could run as a formula is prefixed with an apostrophe.

## Stored fields

The native records keep extra fields in `details` as JSON. Contact attributes include `firstName`,
`lastName`, `work`, `home`, `fax`, `birthday`, `gender`, `address`, `company`, `categoryId` and
`sourceCreated`. Entry extras include `sourceClient`, `values` keyed by stable field IDs, `from` for a
linked activity and `priced` to distinguish an unknown amount from zero. Both retain `sourceId`,
`syncId` and `sourceUpdated`. Custom definitions use `id`, `label`, `for`, `type` and `enabled`
in the shared settings record. Untouched extension keys survive edits.
