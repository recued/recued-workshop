# Event Photos

A photographer can check who still needs a picture before everyone leaves. A reviewer chooses who may see each
picture, and the organiser previews each person's selection before giving them a private link.

## Try it from source

The preview needs the [full Recued development checkout](../../README.md#for-developers) and its dependencies.
It looks for `recued-dev` beside the Workshop folder, or you can set `RECUED_SOURCE` to its location.

Run `npm run preview:photos` from the Workshop folder. Open the printed address in a private window on this
computer. Enter a staff name and press **Start**. Try a sample picture, review it and open its private link.
The preview uses a temporary Recued with five sample guests, a local test mailbox and local-only links.
Press Enter to discard it.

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
4. Tap **Take photo** next to a name for a proposed match, or **Add photos** to import one or more JPEG, PNG or WebP
   files from a camera. Keep the originals. The app stores JPEG copies up to 2000 pixels on each side, without embedded
   metadata, and makes small previews separately. Keep the tab open and connected until the import finishes.
5. Tap a name to mark **Taken · awaiting import** or request a retake and say why. The counts filter the list.
   **No match** means there is no suggestion or approved photo yet. Check for unimported or unreviewed shots.
   **Covered** requires at least one approved photo. Open tabs check for changes every 15 seconds. Use **Refresh**
   to check immediately.
6. Under **Review**, open a photo. Compare the picture with the references, check or uncheck each recipient, and
   edit the caption. **Approve** allows the selected people to receive the whole photo. **Hold** keeps it out of
   delivery. Review group pictures carefully, including people the scanner missed.
7. Under **Delivery**, preview the person's pictures. Verify identity, contact details and permission, then press
   **Make private link**. Give the link only to that person. Anyone with it can view and save those pictures.
   A customer address is required for links. The organiser can also turn on **Email private links** in setup and
   fill in **Event photo mailbox** with a sending mailbox from Recued. Each email takes a separate confirmation.
   **Emailed** records a successful send. If **Check email** appears, check the sending mailbox before retrying.

## Optional Photo Attribution

Manual capture, review and delivery work without a face scanner. For suggestions, turn on **Use Photo Attribution
suggestions** in setup. This installs the read-only adapter and Recued's Photo Attribution dependencies. The owner
sets up `face_recognition` and libvips separately on the Recued computer and allows the local tools in Recued.
The Workshop PowerShell installer does not install these tools.

Open **Scan folders** as the organiser. On the same computer, copy both paths into **Scan an event folder** in
Recued. Rescan after importing more photos. Only files added through Workshop have a review record. A check-in
selfie is named with the guest's unique id. The adapter reads suggestions for those ids and files in this event
only. It never grants staff the owner's scan, describe or send commands. **Latest match** reports the newest
matched result recorded by the scanner. Scans with no matches do not create results.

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
node --test industries/event-photos/test/day.test.mjs
```

The [Workshop testing notes](../../README.md#for-developers) describe the Recued source checkout used by the tests.
