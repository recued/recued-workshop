# Customer Desk field mapping

Export one file for contacts, another for activities and optionally one for field settings. Use UTF-8
CSV or TSV, or put the data on the first sheet of an Excel workbook. Keep IDs, phone numbers and dates
as text. Use up to 200 data rows per file and one row for settings. Column order is free. Unmapped
columns are ignored. Leave out passwords and staff access codes. Test a few linked records first.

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
