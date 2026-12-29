# Event Photos

A photographer can check who still needs a picture before everyone leaves. A reviewer chooses who may see each
picture, and the organiser previews each person's selection before giving them a private link.

## Try a practice event

Choose **Event Photos → Try a practice event** in setup, even before installing the packs. Group two sample
photos, identify the fictional guest and choose which photos to approve. The preview uses sample matches, works
without Python, and closes without saving any records or sending anything. Use **Check again** in setup to test
the actual scanner.

## Staff Directory

As organiser, choose **People → Staff Directory**. You can prepare the directory before creating an event
or installing local matching. Other roles cannot open it. Workshop access is managed separately.

**Upgrading from an earlier Workshop build** requires the Event Photos pack at version 2 in Recued and the
updated layout. Recued checks the existing records during the update. Existing profiles appear under
**Other profiles** until an organiser adds them to staff. Existing event check-ins stay as they are.
After updating the pack, use **Setup → All settings → People and screens → Enable directory**
for each existing organiser who should manage profiles. Reopen the app. A new pairing code alone keeps the old
permissions. Check any custom layouts against [the album block](../../app/LAYOUT.md).

### Prepare the list

- **Add employee** takes a unique employee number and name. Email, department and branch are optional.
  Save with permission. Use **Add headshot** when ready. **Add missing photos** pairs an entire folder by number,
  such as `001.jpg` or `001 - Sam Rivera.jpg`. Select the people, confirm permission and review the checked photos.
- For someone already in the People Library, choose **Other profiles → Manage → Add to staff**.
  Confirm the number and identity first. Guests stay outside the staff list until explicitly added.
- **Sync spreadsheet** previews the first worksheet of an Excel workbook or a CSV or TSV file.
  Download the example in the app. Include **Employee number** (or **ID**) and **Name**. Keep leading zeros as
  text. The number remains the same when somebody changes department or name. Blanks in optional fields keep the
  current values. Use **Edit details** to deliberately clear one.
- Review the differences and select additions and updates to apply. Check renamed employees, returning staff and
  guest profiles individually. Check **complete active staff list** only when every active employee is included.
  An incomplete list, duplicate numbers, retired IDs or invalid rows cannot trigger automatic departures.
  Fix flagged rows to preview possible departures. **Apply selected changes** never marks anyone as former.
  Check skipped columns and download the row report after saving. **Verified** means the directory
  now matches the selected employee details. Possible departures are outside that file and report.
  A stopped batch keeps the changes already made. Preview the file again to see what remains.
- **New** includes people added to staff or reactivated within 30 days. **Refresh due** flags reusable photos
  checked at least 365 days ago. This is a reminder in the directory. It sends no messages. Select a department
  or branch to narrow any view. Use **Manage → Replace photo** for future check-ins.
- At each event, open **People Library** and check in only the people who gave permission for that event.
  Saving a profile or a spreadsheet never starts recognition or changes an existing delivery.

### Departures and returns

1. Under **Manage → Start departure**, review each active event linked to this employee number. Select the
   events where matching and sharing should end, including closed events if necessary. Review separate selfie or
   manual entries under **Delivery**. Names and email addresses are never used to infer that two entries are the same.
2. **Confirm departure** clears the reusable headshot and email and keeps the employee number, name, department,
   branch and dates. It marks the employee as former before withdrawing the selected event entries. Unselected
   entries remain active. **Former → Manage → Review departure** lets you finish interrupted withdrawals.
   Withdrawal closes the private link and can remove group pictures from other galleries. It cannot recall downloads.
3. The owner opens **Setup → All settings → People and screens → Review staff access**. Use **Link employee**
   to associate an account with an active employee number after checking the name. Review flagged accounts and
   any unlinked accounts. Choose **Turn off** and confirm to sign out devices. Removing a link alone leaves access on.
4. For a returning employee, choose **Former → Manage → Reactivate employee**. Confirm fresh permission,
   add a new headshot, and review access with the owner. This restores no withdrawn events or revoked accounts.
   **Remove permanently** deletes the directory details and retires the number, so it cannot be reactivated.
   Existing event copies, separate rosters, backups and Recued history are independent.

## Use existing headshots

Choose **Use existing profile photos** in setup. Install and turn on [local face matching](#local-face-matching)
on the Workshop computer. Sign in with an **Organiser** code, create or open an event and choose
**People → People Library**. You can do this before anyone arrives. Guests with a profile can skip the selfie.

| What you already have | Choose | What to prepare |
| --- | --- | --- |
| A folder of headshots | **Photo folder** | One photo per member. `001 - Sam Rivera.jpg` gives ID `001` and name Sam Rivera. A plain filename uses its stem as both. |
| A guest list and photos | **Spreadsheet + photos** | First Excel sheet, CSV or TSV. Use columns `ID`, `Name`, optional `Email` and optional `Photo`. Enter IDs as **text** to keep leading zeros. A CSV example is available in the app. |
| A Photo Attribution roster | **Recued roster** | The owner turns on **Import Recued roster** in setup under **All settings**. Select the folder of reference photos. Only organisers get access to the active roster. Select the people to copy. |
| Just one picture | **One profile** | Enter a name, optional ID and email, then choose a headshot. Workshop generates an ID if you leave it blank. |

1. Choose the folder with the headshots, separate from the event exports. JPEG, PNG and WebP up to 25 MB
   each work. Workshop includes subfolders. For a spreadsheet or roster, `001.jpg` and `001 - Sam Rivera.jpg`
   both match ID `001`. A `Photo` cell such as `portrait42.jpg` specifies an exact filename. Recued's exported
   `key,name,email,full name` columns also work. Names alone never link two records.
2. **Preview import** shows pairings, missing pictures, duplicate IDs, conflicting photos and existing profiles.
   Use **View** to inspect a headshot or **Add photo** to fill a missing one. Only select people who gave permission to check and keep a reusable reference.
   Confirm permission, then **Check selected photos**. The local scanner flags blurred, badly framed or poorly lit
   pictures and photos with no face or several faces. Duplicate checks compare IDs and matching image contents.
   A different photo of the same person can pass those checks. Verify identity yourself.
3. **Save selected profiles** stores the approved list in Recued and a stripped JPEG and preview in the
   Workshop pictures folder under `event-photos/_profiles` and `event-photos/_profiles-previews`. Back up both
   with your Workshop settings. The spreadsheet stays on the device. Original photos are unchanged.
   For a stopped batch, check the saved list, then import the remaining people. Saved IDs are skipped.
4. In each open event, choose the people who agreed to that event, press **Check in selected**, review the
   list and confirm. Nothing is preselected for check-in. Check for people who already joined another way.
   This makes event copies of their references and contacts. Staff see the same references as for selfie
   check-in. Only organisers see the library and email addresses. Other profiles stay out of the event scan.
5. **Import and scan** the camera folder or choose **Scan for faces** to include photos already awaiting review.
   The scanner runs locally. Every suggestion still needs human review before delivery.

After a headshot import, check the results against the selected profiles. The row report follows
the selection in save order. Review any flagged IDs before trying again.
In **People Library → Import history**, check the last 500 successful saves on this device for the event.
You can undo an unchanged check-in without approved pictures, or review removal of a new profile.
Undoing check-in withdraws the guest from this event. Removing a profile retires its ID.
A replaced headshot cannot be brought back from history.

### Replace or withdraw

Under **Manage**, **Replace photo** updates a profile for future check-ins. It leaves existing event copies,
approvals and links alone. **Withdraw from this event** removes the event reference, stops matching and closes
the guest's link. The library keeps the profile for other events. **Remove from library** deletes the library
headshot, preview and current contact fields and retires the ID. It cannot be silently re-imported from an old list.
To stop both uses, withdraw from each relevant event and remove the library profile. **Delivery → Preview →
Edit details** also works for event withdrawals. Event cleanup leaves the library intact. Original folders,
separate Photo Attribution records, Recued history, backups and downloaded copies are independent.

## Run from a camera and a laptop

Choose **Photographer** in setup. Prepare Recued, the packs and the local scanner before leaving for the venue.
With Recued on the same laptop, this workflow needs no public page, guest phone, internet service or mailbox
during the event. The **Live event** preset uses QR check-in and links. **In-house** starts with staff phones and
manual guest selection. Each preset fills in answers you can adjust. It leaves existing permissions in place.

1. Sign in as **Organiser**, create an event and use the [People Library](#use-existing-headshots) or **Add person** for each guest who agreed to matching.
   You can also add someone after import, while check-in is open. A guest email is optional.
2. Use **Import folder** for exported JPEGs or [watch a folder](#watch-an-export-folder).
3. Choose **Group faces**. Confirm you have permission to process everyone in these photos. Leave this off
   if you lack permission and use manual review. The scanner works on pictures awaiting review in this event.
4. Under **Faces to identify**, choose a face. Inspect the full picture, choose a clear example, select a
   consenting guest and confirm. Review the suggested photos. Groups can be wrong. Leave strangers and false
   detections unnamed. Guests with a selfie already have a reference.
5. On the next scan, the selected face can match new photos even after the original photo is approved.
   To correct a name, tap that guest in **People → Forget reference**, then group again. Review any already
   approved pictures separately. **Wrong person** rejects a suggestion on just one photo.
6. Open **Event dashboard** to see who needs a shot, what needs review and who has approved photos.
   Under **Review** choose the recipients for each photo. Approval covers the entire picture.
7. In **Delivery**, preview one guest, verify identity and permission, then **Download ZIP**. Each archive
   has that guest’s currently approved full-size JPEGs with metadata stripped. A changed selection, a withdrawal
   or an expired download requires a new preview. A ZIP is a local copy. Keep it private and deliver it yourself.
   Workshop cannot revoke downloaded photos or confirm who received a copy.

### Watch an export folder

In setup use **Choose folder** to attach one event's export folder. As organiser, choose **Watch folder** on
**People** and check the folder and event. It includes existing exports and nested folders. You can also opt into
grouping unnamed faces. Workshop polls while this page is running, waits for stable files, skips duplicate photos,
and scans after new imports if references or grouping are enabled. Large batches can take time.

Keep **People** open. A dialog pauses the next check. **Stop watching**, switching events, leaving this tab in
Workshop or closing the page stops further imports. A photo or scan already started can finish. If a drive
disconnects, reattach it and start again. Choose **Import folder** to catch up at any time.

### Background imports

For a long shoot, let the Workshop computer handle new exports after you close the staff app.

1. Attach a **dedicated export folder for this event** in setup. All its existing supported photos and
   subfolders are included. For optional local matching, set up **Scan for faces** first.
2. Choose **Background imports → Allow background imports** in setup. This grants separate access.
   If you add matching later, turn this access off and back on to update it.
3. As organiser open **People**, verify the selected event and choose **Background imports**.
   Check the folder name. Only select local scanning with permission to match the photos against
   this event's references. Choose **Start background imports**.
4. Leave Workshop and Recued running. The watch resumes after restart, waits for stable files and
   skips duplicates. Open **Background imports** again to check progress. If the folder changes
   or access fails, check the drive and permissions before restarting. Use **Scan for faces** if
   you add references later. Face grouping, approval and delivery still need a person.
5. Use **Shift desk** to see missing photos, requests for retakes and recent imports.
   In **Review**, open a photo to check recipients or choose **Hold** to keep it out of delivery.
   The organiser can [enable staff alerts](../../app/SETUP.md#set-up-staff-alerts) for review backlogs.
   **Stop background imports** before switching the folder to another event or scheduling cleanup.

## Event checklist

Open the event’s **Shift desk**. In **All records**, choose a guest and assign a responsible staff member.
Use **Shot requirements** to record the requested pictures. **Photographer assignments** groups the list
by staff member. Mark a requirement met once you have checked the pictures.

Before closing, open **Event checklist** to review unmet requests, retakes, missing pictures and work
awaiting review. Staff with delivery access can check gallery status or confirm hand delivery for a
covered guest. A shared link alone does not confirm delivery. Review and release pictures from the
normal event screens.

Open Workshop on the event computer. Select **Set up Event Photos**. Under **Preferences**, choose how
you take pictures, identify guests and share photos. After installation, follow the checklist. To revise it,
select **Change answers**, then **Check my setup**. These answers never grant access or enable downloads.

- For camera photos, use **Import folder** at the event. With selfie matching, you can also use **Choose folder** to attach an export folder now.
- For staff phones, try a personal code on the venue’s private HTTPS network or
  [pair a phone for remote access](../../app/SETUP.md#remote-staff-access) and test it with Wi-Fi off.
  Photographers and reviewers use the same staff app. Give guests the event check-in code.
- For selfie check-in, set up guest access and [local matching](#local-face-matching). To work entirely at the desk,
  choose **Professional camera**, **Staff by name** and **Decide later**. You can select names by hand.
- For email, choose the sending mailbox and turn on delivery separately. You still confirm every send.

Press **Check again** after making changes. Workshop can check the folder, run the scanner, check the staff and guest pages
from this computer and verify the saved mailbox setting. Before guests arrive, test the link from a phone on mobile
data and try delivery to yourself. The checklist doesn't send a test email.

## Try it from source

The preview needs the [full Recued development checkout](../../shared/DEVELOPMENT.md) and its dependencies.
It looks for `recued-dev` beside the Workshop folder, or you can set `RECUED_SOURCE` to its location.

For a real scan, set up [local face matching](#local-face-matching) first. Run `npm run preview:photos` in the
Workshop folder. Open the printed address in a private window on this computer. Enter a staff name and press
**Start**. Try **Attached folder → Import and scan → Review matches → By guest**. The sample folder has two exports
of one portrait and a wider photo. Compare the portraits with the reference for Sam Rivera, a fictional attendee.
Try selecting both and pressing **Approve selected**. The detector may also flag a spacesuit patch in the wider
public-domain photo. This false positive is a useful example of why staff review photos before sharing them.

The preview uses a temporary Recued with five sample guests, a local test mailbox and local-only links. Its attached
folder always points to the sample. Press Enter in the terminal to discard the preview.

## First event

1. In Workshop setup, choose **Event Photos**. Open the organiser's code on a phone or computer. Make a separate code
   for each member of staff. **Photographer** can take and import shots. **Reviewer** can approve and hold them.
   Both see the shot list and reference pictures. Only the **Organiser** sees email addresses and can release photos.
   A **Wall screen** shows the number checked into the newest open event and its title.
2. Under **People**, press **New event**. Each event has its own guest list, pictures and check-in link.
   Use the selector at the top to switch events. **Close check-in** stops new signups and leaves review and delivery open.
3. Use **Add person** for a guest who agrees in person. To let guests check themselves in, set up
   [a customer address](../../app/SETUP.md#an-address-for-your-customers) and show **Guest check-in**. The QR code
   opens a blank form for a name, email, selfie and opt-in. Guests can decline by leaving the form. A staff member
   can check in someone without a selfie for manual review. Check identity and contact details in person before sharing.
4. Shoot normally with the camera. Choose **Import folder** on a computer and confirm the event and photo count.
   Use **Import and scan** for one pass, or **Import photos** followed by **Scan for faces**. For single shots use
   **Add photos** or tap **Take photo** beside a guest's name on a phone. That name becomes a suggestion.
5. Tap a name to mark **Taken · awaiting import** or request a retake and say why. The counts filter the list.
   **No match** means there is no suggestion or approved photo yet. Check for unimported or unreviewed shots.
   **Covered** requires at least one approved photo. Open tabs check for changes every 15 seconds. Use **Refresh**
   to check immediately.
6. Choose **Review matches** or open **Review** with the reviewer's code. Work [by guest](#review-by-guest)
   or **By photo**. Open any picture to check recipients and edit the caption. **Approve** allows the selected
   people to receive the whole photo. **Hold** keeps it out of delivery.
7. Under **Delivery**, preview the person's pictures. Verify identity, contact details and permission, then press
   **Make private link**. Give the link only to that person. Anyone with it can view and save those pictures.
   A customer address is required for links. The organiser can also turn on **Email private links** in setup and
   fill in **Event photo mailbox** with a sending mailbox from Recued. Each email takes a separate confirmation.
   **Emailed** records a successful send. If **Check email** appears, check the sending mailbox before retrying.

## Review by guest

Under **Review → By guest**, choose a guest or press **Next guest** to skip ahead. Compare the reference selfie
with the detected face. The green outline marks the suggested face in the full photo. Look for anyone the scanner
missed. Select each portrait you want to approve and press **Approve selected**. Nothing is preselected.
Approvals are recorded one photo at a time. If one cannot be confirmed, the app stops and shows how many succeeded.
Sharing still takes a separate step under **Delivery**.

Open group photos, uncertain matches and suggestions without face locations individually. Check permission for
each person who may receive the entire photo. **Wrong person** removes just that guest's suggestion for that picture
and keeps it out of later scans. You can still choose names by hand. **Request retake** sends a reason to the
staff shot list. When there are no more suggestions for a guest the next guest appears. **Check unmatched photos**
opens the pictures that still need names.

## Local face matching

Choose **Name faces in photos** or selfie check-in. In **Local face matching** press **Install and turn on** on the Workshop computer.
The download includes a private Python and prebuilt packages. Allow 1 GB of free space. Workshop checks the files
and tests the scanner with a generated image before turning on **Scan for faces** for organisers and photographers.
The scanner lives in `local-faces` beside Workshop's settings. No restart is needed. If a compatible scanner is already
there, wait for the test and press **Turn on matching**. Manual capture, review and delivery work without Python.

The guided installer targets Windows x64 (including x64 emulation on Windows ARM), Apple silicon with macOS 14
or later, Intel Macs, and Linux x64 or ARM64 with glibc 2.28 or later. It needs tar. If an install fails, try again
or choose **Staff by name**. For a manually managed installation from source, you can also use these steps.

1. If `face_recognition` is already on the Workshop process's PATH, you can use it directly. To specify an executable
   set `WORKSHOP_FACE_RECOGNITION` to its absolute path before starting Workshop.
2. Otherwise, with Python 3.12 and a C++ build toolchain installed, run `npm run setup:faces` in the Workshop folder
   (`npm.cmd run setup:faces` in Windows PowerShell). It downloads the packages and model files to an isolated
   `.venv-faces` folder and builds dlib. Set `WORKSHOP_PYTHON` if needed to point to your Python 3.12 executable.
   Run setup again after replacing the Workshop folder. The ordinary Windows installer leaves Python setup optional.
3. Restart Workshop after changing its environment. A successful guided install takes precedence, followed by
   the explicit executable, the local environment and the command on PATH. Turn on **Scan for faces** in setup.

With **Scan for faces** enabled and either full Python installation, guests get feedback
as soon as they choose a selfie and agree to matching. The event computer checks for a single, sufficiently large
face, framing, lighting and blur. If prompted, press **Retake selfie**. Name and email stay on the phone until
**Check in**. The server verifies the submitted image and saves a reference only at check-in. The check alone
creates no guest record or image file. Staff can use **Add person** without a selfie if a guest needs help.

The same Python environment supplies face locations for review. A standalone command without its virtual environment
still works for batch matching. It skips selfie checks and supplies names for individual review. To add locations
to earlier results, run a new scan with the Workshop environment.

Recognition runs locally using Python's `face_recognition` with a match tolerance of 0.45 and one worker.
It makes no calls to a hosted AI service, language model or caption generator. Matching uses active guests with a
selfie, a checked-in profile photo or a confirmed face from this event. Grouping requires the full local Python scanner. Similar faces are compared
to the first face of each group at distance 0.40 or below. Two faces in one picture never share a group.
The scanner checks every photo awaiting review in the selected event. It leaves approved and held
photos alone. A reference with zero or multiple detected faces gets **Check selfie**. Choose names manually if needed.
The scan summary counts photos with at least one proposed match. An unidentified face in a group can still require review.
Suggested names appear first. Face matches leave recipient boxes unchecked until a reviewer selects them.
New suggestions never approve a picture or send a message. The portrait selection requires a single detection
and a unique match at distance 0.40 or below. Staff still need to verify the person's identity.
Workshop saves suggested ids, face positions, reference selections and review flags under `photo-matches` beside
its settings. Back up that directory with the settings and pictures. Recued records the current snapshot id.
Older scans can still be stored directly in Recued. Face encodings stay in Python memory.

## Camera folders and full-resolution delivery

**Import folder** picks a folder on the photographer's computer, including subfolders. Use JPEG, PNG or WebP up to
40 MB and 120 megapixels per image. Export RAW files as JPEG first. Keep the tab open through import. You can stop
and select the same folder again. Identical files already in this event keep their review and are counted once.

**Attached folder** is a shortcut for the organiser with **Scan for faces** enabled when the card or export folder is on the Workshop
computer. Use **Choose folder** on that computer. **Disconnect** removes the setting and leaves your files alone.
Alternatively, set `WORKSHOP_CAMERA_FOLDER` to the absolute path of a single event's exports before starting Workshop.
This overrides the saved folder while set.
For example, in PowerShell in the Workshop folder, with the app stopped, use

```powershell
$env:WORKSHOP_CAMERA_FOLDER = 'E:\DCIM\Awards Night'
npm.cmd start
```

Use a dedicated folder outside the Workshop pictures directory. The organiser confirms which event will receive
the files. **Import and scan** reads the original camera files locally without uploading them through the browser.
The scanner uses temporary copies checked against the imported bytes. Leave the drive connected until the scan
finishes. No paths can be supplied from a staff device. If using the environment variable, clear it and restart to disconnect the folder.

Keep the camera originals. Workshop stores a full-resolution, auto-rotated JPEG without embedded metadata for
each new photo. It re-encodes the image, so the download is a different file. Normal scans use a working JPEG up to
2000 pixels per side. Thumbnails are separate. Older imports with only a working JPEG still open at their saved size.

## Existing Photo Attribution scans

If the owner already runs Recued's **Scan an event folder**, turn on **Use Photo Attribution
suggestions** in setup. This installs the read-only adapter and Recued's Photo Attribution dependencies. The owner
sets up `face_recognition` and libvips separately on the Recued computer and allows the local tools in Recued.
The Workshop PowerShell installer does not install these tools.

Open **Scan folders** as the organiser. On the same computer, copy both paths into **Scan an event folder** in
Recued. Rescan after importing more photos. Only files added through Workshop have a review record. A check-in
selfie is named with the guest's unique id. The adapter reads suggestions for those ids and files in this event
only. It never grants staff the owner's scan, describe or send commands. **Latest match** reports the newest
matched result recorded by the scanner. Scans with no matches do not create results.
For photos included in a local Workshop scan, those local match results take precedence over the owner's suggestions.

Optionally run **Write the photo lines** in Photo Attribution. It can send small picture previews and names to
the configured model. Check the model settings and permissions first. Review suggested captions, including any
file identifiers, before sharing. The Workshop review and release decisions are kept separately in Event Photos.
Use **Delivery** for this workflow. Recued's own per-person send command uses a different selection.

## Changes and withdrawal

After **Close check-in**, open **Event dashboard → Photo cleanup**. Choose now or 1, 7, 30 or 90 days from
confirmation. A future cleanup can be cancelled before it becomes due. Once due, matching ends for that event.
Workshop checks every minute while running and on startup. It removes local check-in selfies, reference previews,
saved face selections, groups and local scan files. It keeps imported pictures, approvals and links.
Earlier Recued records, separate Photo Attribution data, backups, original camera files and downloaded copies
remain outside that cleanup.

Each personal link contains only the approved photo versions previewed when it was made. New imports and later
edits never expand an old link. Make a new link to include a changed selection. **Edit details** closes the previous
link when a contact changes. **Withdraw person** closes their link, removes the Workshop reference picture and
excludes pictures tagged with that person from everyone else's links. Hold any other shots that show them.

The organiser controls the computer and the original files. Withdrawal cannot recall downloaded copies. It leaves
the event records, scan history, original event pictures and any backups in place. Set a retention policy for those
copies and the Photo Attribution roster. Back up the [pictures folder](../../app/SETUP.md#pictures) separately from
Recued. Use HTTPS for staff and customer pages.

## Development

The layout and kit live here. Edit `pack.mjs` and `matches/pack.mjs` for recipe changes and run `npm run packs`.
The base pack needs Shop App. The optional adapter reads Photo Attribution records without changing them.

```sh
npm run test:packs -- event-photos
node --test "industries/event-photos/test/*.test.mjs"
```

The guest review test uses the Workshop Python environment. Set `WORKSHOP_FACE_RECOGNITION` to the full command
path in that environment to also exercise real matching in the camera folder test.
The [Workshop testing notes](../../shared/DEVELOPMENT.md) describe the Recued source checkout used by the tests.
