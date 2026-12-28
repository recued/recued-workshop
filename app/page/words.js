/** Every word the app itself says. A layout may change any of them by its name (`words` in the layout), so a shop can have the
 *  whole app in its own language and its own tone. {thing}, {things}, {customer} and {offer} are the layout's words. */
export const WORDS = {
  lang: '',
  thing: 'item', things: 'items', customer: 'customer', offer: 'offer',

  back: 'Back', close: 'Close', cancel: 'Cancel', save: 'Save', more: 'More', change: 'Change', remove: 'Remove', wait: 'One moment…', try_again: 'Try again', copy: 'Copy', copied: 'Copied', choose: 'Choose', send: 'Send', missing: 'Fill in: {what}', not_an_email: '“{what}” is not an email address.', not_a_number: '{what} is not a number.', missing_one: 'Fill in one of these: {what}', today: 'today', tomorrow: 'tomorrow', yesterday: 'yesterday', just_now: 'just now',

  paused: 'Recued is paused.', behind: 'The newest is still on its way.', seen_at: 'What you see is from {time}.',
  silent: 'Recued does not answer.',
  offline: 'No connection to the shop’s computer. Points and pictures are kept on this phone and sent later.',
  board_off: 'The board cannot be read. Tell the owner to look at the app’s own key.',
  to_send: '{count} still to send', 
  storage_unavailable: 'This device cannot keep work after closing. Stay connected and save before leaving.',
  storage_low: 'Storage is running low. Send waiting work and free up space before adding files.',
  storage_temporary: 'This browser may remove saved work. Sync soon and keep the original files.',
  storage_protected: 'Browser storage protection is on. Clearing site data can still erase work.',
  draft_saved: 'Saved on phone · Draft', draft_failed: 'Draft could not be saved. Keep this page open.',
  asked: 'Waiting for the owner: {what}', asked_first: 'The owner is asked the first time you do this. You can go on working.',
  problem_off: 'This is not turned on for you. Ask the owner.',
  problem_level: 'A pack may only read in Recued, so nothing was changed. Tell the owner: in Recued, install the packs this app works with again, with “Read + write”.',
  problem_paused: 'Recued is paused, so nothing was changed. Try again once the owner starts it.',
  problem_silent: 'No answer came. Tap again: it is not done twice.',
  problem_offline: 'No connection, so nothing was changed. This cannot wait on the phone, because someone else may change it first.',
  problem_busy: 'Too much at once. Try again in a moment.',
  problem_no_address: 'The {customer}’s page has no address on the internet yet, so nothing was sent. The owner can give it one in the app’s setup.',
  problem_ai: 'The AI gave no answer that can be used. Try again, or write it yourself. If it goes on, tell the owner.', problem_no: 'The owner said no.', problem_moved: 'Someone else changed this at the same moment. Look again.',
  problem_account: 'The service this goes to does not let the shop in. Tell the owner: it is connected again in Recued, under “Connections”.', problem_unsure: 'It was sent, and no answer came back, so it may be done already. Look there before you try again.',
  problem_there: 'The service this goes to did not do it, and gave no reason. Try again later. If it goes on, tell the owner.',
  problem_unreached: 'Recued could not get the files from this app, so nothing was sent. Tell the owner: in the app’s setup, turn off what sends files by email, then turn it on again.', file_gone: 'One of the files is not on the shop’s computer any more, so nothing was sent. Take it off, and add it again.',
  problem_app: 'The app could not do this. Try again.',
  was_first: '{who} was first', look_again: 'Look again',

  signed_out: 'This device is signed out', signed_out_help: 'Ask the owner for a new code and scan it with the camera, or paste its link here.', paste_link: 'The link', signing_in: 'Setting up…', bad_key: 'This code does not work any more. Ask the owner for a new one.',
  who_are_you: 'Who uses this device?', your_name: 'Your name', name_help: 'Your changes are kept under this name.', start: 'Start',
  nothing_on: 'Nothing is turned on for this key yet. The owner turns recipes on in Recued, on this person’s contract.',

  all: 'All', nothing_now: 'No {things} here now.', find: 'Find', not_found: 'Nothing matches.', came: 'since {time}', due: 'for {day}', late: 'was for {day}', 

  move_to: 'Move to “{stage}”', facts: 'Details', what_happened: 'What happened', found: 'Found', pictures: 'Pictures', before: 'Here before', before_no: 'Said no to', before_done: 'Done before', closed: 'This is finished.', question: '{customer} asks', answered: 'Answered', waiting_answer: 'With the {customer}: no answer yet', said_yes: 'The {customer} said yes', said_no: 'The {customer} said no',

  picture_take: 'Take a picture', picture_choose: 'Choose from this device', photo: 'Photo', video: 'Video', take: 'Take', record: 'Record', stop: 'Stop', done: 'Done', light: 'Light', camera_off: 'The camera cannot be opened. Allow it for this page, or choose pictures from this device.', camera_none: 'This device has no camera the page can use.', picture_failed: 'The picture was not kept. Take it again.', picture_large: 'This picture is too large. Take it with the camera in the app.', picture_format: 'This picture is in a format the shop’s computer cannot open. Take it with the camera in the app.', picture_unknown: 'This file is not a picture or a video the app knows.', picture_missing: 'A part of this did not arrive. Take it again.', picture_gone: 'This video was deleted after its time.', picture_waiting: 'Waiting to be sent', picture_pdf_large: 'This PDF is too large. It can have up to 20 MB.', picture_held: 'This goes out once you save.', pdf: 'PDF', pdf_open: 'Open the PDF', file_choose: 'Choose a file', paper_help: 'A photo of each page, or a PDF.', video_not_here: 'This device cannot record video in the page. Choose one from the device.', phone_full: 'This device has no room left. Send what waits, then go on.', kept_here: '{count} kept on this phone', shown: 'The {customer} may see it',

  times_when: 'Day and time', times_day: 'Day', times_time: 'Time', times_more: 'More days', times_full: 'full', times_closed: 'closed', times_none: 'No time is free here now.', times_gone: 'That time is not free any more. Choose another one.', times_unread: 'The free times cannot be read now.',

  marked: '{count} of {all}', note: 'Note', reading: 'Reading', write: 'Add a reading or a note', not_marked: '{count} points have no mark yet', send_first: 'What you filled in is still being sent. One moment.', keep_theirs: 'Keep theirs', use_mine: 'Use mine', theirs: '{who} marked this: {mark}',

  lines_none: 'No lines yet.', line_add: 'Add: {kind}', from_checks: 'From the check', add_again: 'Declined last time', total: 'Total', before_tax: 'Before tax', tax_within: 'including {amount} {tax}', tax_change: 'Change the tax', tax_of: '{tax} for this {thing}', tax_usual: 'The usual is {percent}.', tax_own: '{tax} for this {thing}: {taxes}', tax_instead: '{percent} instead of {usual}', no_price: 'no price', lines_unpriced: '{count} without a price', hours: '{n} h', decided: 'Decided', versions: 'What was sent', state_open: 'not sent', state_offered: 'sent', state_accepted: 'yes', state_declined: 'no', state_ordered: 'ordered', state_done: 'done', state_returned: 'sent back', state_kept: 'kept',
  words_write: 'Write it for the {customer}', words_busy: 'Writing…',
  offer_send: 'Send the {offer}', offer_send_again: 'Send the new version', offer_pictures: 'Pictures the {customer} sees', offer_note: 'A word to the {customer}', offer_until: 'Valid until', offer_link: 'The {customer}’s link', offer_share: 'Share', offer_text: 'Text message', offer_whatsapp: 'WhatsApp', offer_email: 'Email', offer_email_to: 'Email address', offer_message: 'Here is your {offer} from {shop}: {link}', offer_subject: 'Your {offer} from {shop}', offer_body: 'Hello {name},\n\nHere is your {offer}. You can choose what you want and answer on the page:\n\n{link}\n\n{shop}', offer_scan: 'Or let them scan this:', offer_nowhere: 'The {customer}’s page has no address on the internet yet, so no link can be opened. Tell them the {offer} yourself, then write down their answer here. The owner can give the page an address in the app’s setup.', 
  message: 'Message', message_called: 'I called', message_skip: 'Nothing to send', message_never: 'No more offers', message_never_sure: 'Send this {customer} no more offers? They still hear about what is here or booked.', message_undo: 'Put it back on the list', message_again: 'Send it again', message_next: 'Next: {what}', message_open: 'Open “{screen}”', message_subject: '{shop}: {title}', message_subject_name: 'Subject', message_no_link: 'Lines with a link are left out: the {customer}’s page has no address on the internet yet. The owner can give it one in the app’s setup.', message_nowhere: 'The {customer}’s page has no address on the internet yet, so nobody can open this there. The owner can give it one in the app’s setup.', message_nowhere_email: 'The {customer}’s page has no address on the internet yet, so this goes by email, with the files in it.', message_attach: 'Attach the files ({count})', message_attached: 'Files that go with it: {count}',
  answer_record: 'Record the answer', answer_yes: 'They said yes', answer_no: 'They said no', answer_choose: 'What did they say yes to?',
  version: 'Version {n}', version_sent: 'sent', version_replaced: 'replaced', version_accepted: 'yes', version_declined: 'no',

  hello: 'Hello {name}', offer_yes: 'Yes, go ahead', offer_no: 'No, thank you', offer_no_sure: 'Say no to all of it?', offer_left: '{count} left out', offer_valid: 'Valid until {day}', offer_over: 'This {offer} is no longer valid. Ask the shop for a new one.', offer_changing: 'The shop is changing this {offer}. The new one comes at this same link.', offer_closed: 'This is finished. Call the shop if you have a question.', offer_ask: 'Ask a question', offer_question: 'Your question', offer_held: 'Your answer is with the shop. They confirm it in a moment.', offer_not_taken: 'The shop did not take this answer. Please call them.', offer_asked: 'The shop has your question.', offer_not_asked: 'Your question may not have reached the shop. Please call them.', offer_accepted: 'You said yes.', offer_declined: 'You said no.', offer_thanks: 'Thank you.', offer_bad_link: 'This link does not open anything', offer_bad_link_help: 'It may have been cut off on the way. Ask the shop to send it again.', offer_later: 'The shop’s computer does not answer now. Try again in a few minutes.', offer_extra: 'This is on top of what you already agreed to.', call: 'Call {shop}',

  book_title: 'Book a time', book_send: 'Book this time', book_ask: 'Ask for this time', book_other: 'Something else', book_confirms: 'The shop confirms each booking first.', book_confirms_this: 'The shop confirms this one first.', book_closed: 'The shop takes no bookings here now. Please call.', book_enough: 'There are several bookings from here already. Please call the shop.', book_no_more: 'The shop does not offer this any more. Choose something else.', book_private: 'What you write here goes to the shop’s own computer, and to nobody else.', price_from: 'from {price}', price_plus: 'plus {tax}', price_open: 'The price depends on the {thing}.', field_full: 'No more than {most} characters fit here.',
  booking_booked: 'You are booked.', booking_asked: 'The shop has your request and confirms it soon. This page will say so.', booking_cancelled: 'This booking is cancelled.', booking_over: 'This booking is over.', booking_calendar: 'Add to my calendar', booking_move: 'Choose another time', booking_moved: 'Your booking has a new time.', booking_move_waits: 'You asked for {when} instead. The shop confirms it soon.', booking_cancel_waits: 'You asked to cancel this booking. The shop confirms it soon.', booking_first: 'The shop has moved this booking meanwhile. Nothing was changed.', booking_enough: 'This booking was changed many times already. Please call the shop.', booking_not_taken: 'The shop did not confirm this. Please call them.', booking_cancel: 'Cancel the booking', booking_cancel_sure: 'Cancel this booking?', booking_keep: 'Keep the link to this page. It shows your booking, and later how your {thing} is doing.', calendar_title: 'Take the {thing} to {shop}',
  way_step: 'Step {n} of {of}', way_promised: 'It should be ready: {day}.', visit_cancelled: 'This visit was cancelled.',

  number_none: '–', number_before: 'Before',

  draft: 'Draft', draft_none: 'No layout has a draft now.', draft_good: 'This draft can be used. It is shown here with made-up {things}. Publish it in Recued with “Change the layout”.', draft_bad: 'This draft cannot be used yet:', draft_published_bad: 'What was published cannot be used, so every screen still shows the one before:', draft_format: 'Copy the format for your AI', draft_copy: 'Copy this for your AI',
};

/** Says one of the app's words, with the layout's own in place of the app's and values put where they belong. */
export const makeSay = (own = {}) => {
  const word = (name) => (typeof own[name] === 'string' && own[name] !== '' ? own[name] : WORDS[name] ?? name);
  const say = (name, values = {}) => word(name).replace(/\{(\w+)\}/g, (all, slot) => (values[slot] !== undefined && values[slot] !== null ? String(values[slot]) : Object.hasOwn(WORDS, slot) ? word(slot) : all));
  // "{customer} asks" starts a line, so it starts with a capital.
  return (name, values) => { const text = say(name, values); return word(name).startsWith('{') && text !== '' ? text[0].toUpperCase() + text.slice(1) : text; };
};
