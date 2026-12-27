# Customer Desk field mapping

A source application can export two UTF-8 spreadsheets. These are the headings used by the staff
app's example files. Column order is free. Unmapped columns are ignored. Never export passwords or
staff access codes. Review a few rows and their links before proceeding with more.

## Identity and dates

Both sheets accept `Source,UserID,SyncID,ID,DateUpdate,isDeleted`.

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
in its current list. This is an initial import with a preview, without ongoing synchronization or updates.
Avoid simultaneous imports. Contact-only spreadsheets may omit all source keys.

Use blank cells for unknown values. Zero dates become absent. For `Date` and `BellTime` export ISO 8601
date-times with a known offset, such as `2026-05-04T14:00:00-07:00`. Convert the original local time using
the correct source time zone. Do not guess it from the computer doing the import.

## Contacts

`Name,FirstName,LastName,Company,Category,CategoryID,Mobile,Email,Work,Home,Fax,Address,Birthday,Gender,CreateDate,Notes,Latitude,Longitude`

- Supply a display name, first or last name, or company. A name is never used to look up a contact.
- Join the source category on its account and reference. Export its name in `Category` and its original
  reference in `CategoryID`. The contact keeps both. There is no separate category-table upload.
- Birthday uses `YYYY-MM-DD`. Gender is optional text. CreateDate and DateUpdate are source metadata.
- To import history for an archived contact, load the contact as active, add its history, then archive it
  after any open work is resolved.

## Activities

`ClientID,Description,Date,Duration,BellTime,Kind,Stage,Notes,Address,s1,s2,s3,s4,s5,s6,s7,s8,s9,s10`

- `ClientID` must match the contact's chosen external key within the same source and account. Export the
  resolved key when an older system mixes numeric IDs and sync IDs. Missing or archived targets are rejected.
- Description is required. Duration is whole minutes. Convert units in the exporter. Date is the activity
  or visit time. BellTime is a separate follow-up. Use Notes for more detail.
- Kind defaults to `log`. Stage defaults to the first value shown below. A scheduled job needs Date and
  a reminder needs BellTime. Jobs start without a staff assignment. Assign them in Dispatch.

| Kind | Stages |
| --- | --- |
| log | Recorded |
| reminder | Open, Done |
| job | Pending, Scheduled, Working, Completed, Cancelled |
| sale | Enquiry, Quoted, Won, Lost |

Preserve all ten source values even for fields previously switched off. A populated `s1` through `s10`
appears as **Field 1** through **Field 10**. A manager can set each label from `sn1` through `sn10`
and its visibility from the source settings under **Custom fields**. These settings apply to the whole desk.
A source settings table is not consumed automatically. If different accounts use incompatible definitions,
map them before combining them in one business.

The native records keep extra fields in `details` as JSON. Contact attributes include `firstName`,
`lastName`, `work`, `home`, `fax`, `birthday`, `gender`, `address`, `company`, `categoryId` and
`sourceCreated`. Entry extras include `sourceClient`, `values` keyed by stable field IDs, `from` for a
linked activity and `priced` to distinguish an unknown amount from zero. Both retain `sourceId`,
`syncId` and `sourceUpdated`. Custom definitions use `id`, `label`, `for`, `type` and `enabled`
in the shared settings record. Untouched extension keys survive edits.
