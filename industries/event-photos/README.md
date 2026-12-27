# Event Photos

A photographer can check who still needs a picture before everyone leaves. A reviewer chooses who may see each
picture, and the organiser previews each person's selection before giving them a private link.

## Try it from source

The preview needs the [full Recued development checkout](../../README.md#for-developers) and its dependencies.
It looks for `recued-dev` beside the Workshop folder, or you can set `RECUED_SOURCE` to its location.

For a real scan, set up [local face matching](#local-face-matching) first. Run `npm run preview:photos` in the
Workshop folder. Open the printed address in a private window on this computer. Enter a staff name and press
**Start**. Try **Attached folder → Import and scan → Review matches**. The sample portrait should suggest
Sam Rivera, a fictional attendee. The scanner may flag a second face on the spacesuit patch in this public-domain
test picture. This is a false positive. Check the reference before selecting Sam and approving the picture.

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
   [a customer address](../../README.md#an-address-for-your-customers) and show **Guest check-in**. The QR code
   opens a blank form for a name, email, selfie and opt-in. Guests can decline by leaving the form. A staff member
   can check in someone without a selfie for manual review. Check identity and contact details in person before sharing.
4. Shoot normally with the camera. Choose **Import folder** on a computer and confirm the event and photo count.
   Use **Import and scan** for one pass, or **Import photos** followed by **Scan for faces**. For single shots use
   **Add photos** or tap **Take photo** beside a guest's name on a phone. That name becomes a suggestion.
5. Tap a name to mark **Taken · awaiting import** or request a retake and say why. The counts filter the list.
   **No match** means there is no suggestion or approved photo yet. Check for unimported or unreviewed shots.
   **Covered** requires at least one approved photo. Open tabs check for changes every 15 seconds. Use **Refresh**
   to check immediately.
6. Choose **Review matches** or open **Review** with the reviewer's code. Compare the picture with the references, check or uncheck each recipient, and
   edit the caption. **Approve** allows the selected people to receive the whole photo. **Hold** keeps it out of
   delivery. Review group pictures carefully, including people the scanner missed.
7. Under **Delivery**, preview the person's pictures. Verify identity, contact details and permission, then press
   **Make private link**. Give the link only to that person. Anyone with it can view and save those pictures.
   A customer address is required for links. The organiser can also turn on **Email private links** in setup and
   fill in **Event photo mailbox** with a sending mailbox from Recued. Each email takes a separate confirmation.
   **Emailed** records a successful send. If **Check email** appears, check the sending mailbox before retrying.

## Local face matching

Manual capture, review and delivery work without Python. To offer **Scan for faces** to organisers and photographers,
install the scanner on the computer running Workshop and turn on **Scan for faces** in Workshop setup.

1. If `face_recognition` is already on the Workshop process's PATH, you can use it directly. To specify an executable
   set `WORKSHOP_FACE_RECOGNITION` to its absolute path before starting Workshop.
2. Otherwise, with Python 3.12 and a C++ build toolchain installed, run `npm run setup:faces` in the Workshop folder
   (`npm.cmd run setup:faces` in Windows PowerShell). It downloads the packages and model files to an isolated
   `.venv-faces` folder and builds dlib. Set `WORKSHOP_PYTHON` if needed to point to your Python 3.12 executable.
   Run setup again after replacing the Workshop folder. The ordinary Windows installer leaves Python setup optional.
3. Restart Workshop after changing its environment. The explicit executable takes precedence, then the local
   environment, then the command on PATH.

Recognition runs locally using Python's `face_recognition` with a match tolerance of 0.45 and one worker.
It makes no calls to a hosted AI service, language model or caption generator. Only active guests who supplied
a selfie qualify. The scanner checks every photo awaiting review in the selected event. It leaves approved and held
photos alone. A reference with zero or multiple detected faces gets **Check selfie**. Choose names manually if needed.
The scan summary counts photos with at least one proposed match. An unidentified face in a group can still require review.
Suggested names appear first. Face matches leave recipient boxes unchecked until a reviewer selects them.
New suggestions never approve a picture or send a message.

## Camera folders and full-resolution delivery

**Import folder** picks a folder on the photographer's computer, including subfolders. Use JPEG, PNG or WebP up to
40 MB and 120 megapixels per image. Export RAW files as JPEG first. Keep the tab open through import. You can stop
and select the same folder again. Identical files already in this event keep their review and are counted once.

**Attached folder** is an optional shortcut for the organiser when the card or export folder is on the Workshop
computer. Set `WORKSHOP_CAMERA_FOLDER` to the absolute path of a single event's exports before starting Workshop.
For example, in PowerShell in the Workshop folder, with the app stopped, use

```powershell
$env:WORKSHOP_CAMERA_FOLDER = 'E:\DCIM\Awards Night'
npm.cmd start
```

Use a dedicated folder outside the Workshop pictures directory. The organiser confirms which event will receive
the files. **Import and scan** reads the original camera files locally without uploading them through the browser.
The scanner uses temporary copies checked against the imported bytes. Leave the drive connected until the scan
finishes. No paths can be supplied from a staff device. Remove the setting and restart when you disconnect the folder.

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

Each personal link contains only the approved photo versions previewed when it was made. New imports and later
edits never expand an old link. Make a new link to include a changed selection. **Edit details** closes the previous
link when a contact changes. **Withdraw person** closes their link, removes the Workshop reference picture and
excludes pictures tagged with that person from everyone else's links. Hold any other shots that show them.

The organiser controls the computer and the original files. Withdrawal cannot recall downloaded copies. It leaves
the event records, scan history, original event pictures and any backups in place. Set a retention policy for those
copies and the Photo Attribution roster. Back up the [pictures folder](../../README.md#pictures) separately from
Recued. Use HTTPS for staff and customer pages.

## Development

The layout and kit live here. Edit `pack.mjs` and `matches/pack.mjs` for recipe changes and run `npm run packs`.
The base pack needs Shop App. The optional adapter reads Photo Attribution records without changing them.

```sh
npm run test:packs -- event-photos
node --test "industries/event-photos/test/*.test.mjs"
```

Set `WORKSHOP_FACE_RECOGNITION` to the full command path to include real Python matching in the browser test.
The [Workshop testing notes](../../README.md#for-developers) describe the Recued source checkout used by the tests.
