# Customer Desk field mapping

## Vendor files and connected accounts

Back up both systems. Open **Contacts → Import from a file** with a manager code. The same
assistant is available under **More → Migration assistant**. File imports work with the optional
connections switched off. Existing installations need Customer Desk pack version 4 or newer for
background imports and version 5 for large office searches. Pause rules that include imported records
and ask colleagues to wait before editing the same records.

### Vendor files

Choose your old app and select the files you exported. Open **Example files and date settings**
for two sample files showing how one contact links to one activity.

- In [HubSpot](https://knowledge.hubspot.com/import-and-export/export-records), select the view you
  want under **CRM → Contacts**. Export a CSV with English headings and **Record ID**. Notes are separate.
- Ask your [Salesforce administrator](https://help.salesforce.com/s/articleView?id=sf.admin_exportdata.htm&language=en_US)
  for **Contact.csv** and optionally **Task.csv** from the Data Export backup.
- In [Pipedrive](https://support.pipedrive.com/en/article/exporting-data-from-pipedrive), use
  **Tools and apps → Export data**. Export **People** and, if needed, **Activities** separately.

For your first file, keep the suggested address book **Main**. No account number is required.
If you have several accounts, use **Name this address book** to tell them apart. For later files
from the same account choose that address book again. **A different account** starts a separate
list, even if both systems use the same record numbers.

| Source | Example contacts file and headings | Optional history file and headings |
| --- | --- | --- |
| HubSpot | Contacts.csv · Record ID, First Name, Last Name, Email, Phone Number | Notes.csv · Record ID, Associated Contact IDs, Note Body, Activity date |
| Salesforce | Contact.csv · Id, FirstName, LastName, Email, MobilePhone | Task.csv · Id, WhoId, Subject, Description, CreatedDate |
| Pipedrive | People.csv · Person - ID, Person - Name, Person - Email - Work | Activities.csv · Activity - ID, Activity - Contact person ID, Activity - Subject, Activity - Add time |

Use English headings, text IDs and UTF-8 CSV or TSV, the first sheet of an XLSX workbook, or a
JSON array of flat records. Use the names above inside a ZIP or select the two files separately.
Remove unrelated files from the ZIP first. Use explicit time offsets. Only select **Times without
an offset are UTC** if the source saved those times in UTC. Check any dates flagged in the comparison.

### Review and finish

1. Choose **Prepare comparison**. Nothing is written to the register yet. Check **What will transfer**,
   **Simplified** and **Unavailable or unverified**. History needs a single contact in the supplied
   list. Unlinked or ambiguous history and archived records are excluded. Tasks and activities become
   logs at creation time. Deals, workflows, permissions and attachments stay outside Customer Desk.
2. Download the comparison and, if needed, the private source copy. It contains the supplied files or
   the pages actually read, including skipped data. Keep your original backup too. The connection reads
   selected properties and cannot recover fields it never received.
3. Choose whether to keep the source copy on the Workshop computer after verification. Acknowledge
   the changes and choose **Approve import**. Workshop checks again before saving, then verifies the
   result. Matching IDs preserve existing edits. Check the differences in the final comparison.
4. You can close the browser once Workshop is reading the source. After a pause or restart, sign in
   as the same manager, choose **Resume and compare** and review again. A cancelled import leaves
   saved rows in place. In **More → Import history**, undo untouched activities before contacts.
5. Only the original manager can reopen this transfer. Download what you need before choosing
   **Remove saved copy and report** to make room for the next account. Keep downloaded copies private.

Each list can contain up to 50,000 rows and 500 columns. Uploads are limited to 20 MB combined,
with up to 250 entries per archive and 50 MB expanded. Connected reads stop at 50 MB or 2,000 pages.
Workshop reads up to 1,000 records at a time from Recued. It holds the full register in memory on
the Workshop computer. Ordinary office searches send one page to your phone. Tools such as
**Possible duplicates**, **Import history** and the older contact log comparison can still read
the complete register on your device. Use a computer for those tools on a large account.
Split large files into smaller groups with each contact and its history together. Choose the same
address book for every group.

### Other spreadsheet

For a one-time list of up to 200 contacts, choose **Other spreadsheet**. The first row should
have column names. Pick a column for the person's name or company and check the other suggestions.
For example, you can match a column called **Telephone** to **Mobile phone** without editing the file.
Use **More contact fields** for separate first and last names. Review skipped columns before choosing
**Import rows**. Each row creates a new contact. To preserve record IDs across repeat imports, use
the named app or the [contact log format](#move-one-account).

### Optional connected account

Skip this section for file imports. If the owner already has a HubSpot connection named `hubspot`
in Recued, they can enable **Use a connected HubSpot account** in Workshop setup. Managers then see
**Connected accounts → Read from HubSpot**. If you intend to use both methods, enter the numeric
Hub ID as the address book name on the first file import. A different name creates a separate list
and can duplicate contacts.

Read-only recipes fetch up to 100 records at a time. Workshop saves each page before requesting the
next one. It checks the account ID and stops on an invalid or repeated cursor. It cannot tell if
records were omitted by the provider or changed between pages. Compare counts with the original CRM.

## Individual spreadsheets

Export one file for contacts, another for activities and optionally one for field settings. Use UTF-8
CSV or TSV, or put the data on the first sheet of an Excel workbook. Keep IDs, phone numbers and dates
as text. The individual imports accept up to 200 data rows per file and one row for settings. Column order is free. Unmapped
columns are listed for review and skipped. Leave out passwords and staff access codes. Test a few linked records first.

## Move one account

In **More → Migration assistant → Contact log files**, a manager can compare a whole source account before saving.
Use a private device with browser storage. Back up Recued and pause automations that might act on
new records. Test a few rows first. Run the import from one device at a time.

1. Select **Contacts**. Add **Activities**, **Categories** and **Settings** if available.
   Each file needs the same `Source` and `UserID`. Contacts and activities need `SyncID` or `ID`.
   Each file can be up to 5 MB. The assistant checks up to 50,000 rows per data file and one settings row.
   Large accounts also depend on Recued being able to return the complete register.
2. Use the columns below. For categories, use `Source,UserID,SyncID,ID,Name,isDeleted`.
   Match `CategoryID` to the category’s `SyncID` or its fallback `ID`. Active category names become
   suggestions. Deleted names can label historical contacts. Activities require an active contact.
   An unmatched or archived contact stops the comparison. Resolve that link before saving.
3. For UTC data from the old system, select **Times without an offset are UTC**. Choose **Compare account**.
   Check sample times in the viewer’s zone, links, field names and counts. Approve any business-wide
   changes to field settings or suggested categories. Start migration and leave this window open.
4. Closing the window pauses after the current row. Reopen the assistant as the same manager on the
   same device, choose **Review migration**, then select **Resume migration**. The assistant reads the register again and skips saved IDs.
   It keeps a copy of the source files in this browser until verification or **Forget source files**.
   If the device loses its storage, compare the same files again. Keep the original files safe.
5. **Download comparison** saves a JSON report with counts, sample timestamps, source IDs and the names
   of fields that differ. Matching and different records both count towards the saved register total.
   Records outside the file stay in Recued. A repeat comparison preserves existing edits and reports
   differences. Review these before switching. **Forget report** removes the last local report.
   Check **Import history** before undoing a batch. Undoing a batch leaves business settings in place.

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
  reference in `CategoryID`. The contact keeps both. There is no separate category-table upload.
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
