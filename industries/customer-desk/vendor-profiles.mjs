/** Only supported headings enter the register. Keep the example downloads
 * and the ZIP names alongside each provider's mapping. */
import { jobber } from './jobber.mjs';

const table = (contacts, activities, notes) => name => {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  return notes?.test(stem) ? 'notes' : activities?.test(stem) ? 'activities' : contacts.test(stem) ? 'contacts' : '';
};

export const profiles = {
  'contact-log': { name: 'Contact log', sections: ['contacts', 'activities', 'categories', 'settings'], accountInFile: true, individual: true },
  hubspot: {
    name: 'HubSpot', history: 'Notes',
    guide: 'Open CRM → Contacts in HubSpot. Choose the contacts you want, then Export. Choose CSV with English headings and include Record ID. Notes need a separate file.',
    example: 'Record ID,First Name,Last Name,Email,Phone Number\r\n101,Robin,Lee,robin@example.com,5550101',
    historyExample: 'Record ID,Associated Contact IDs,Note Body,Activity date\r\n201,101,Called about opening hours,2026-02-03T16:00:00Z',
    table: table(/\bcontacts?\b/i, /\bnotes?\b/i),
    contacts: { SyncID: ['Record ID', 'hs_object_id'], FirstName: ['First Name'], LastName: ['Last Name'], Email: ['Email'],
      Company: ['Company Name', 'Company'], Mobile: ['Mobile Phone Number', 'mobilephone'], Work: ['Phone Number', 'phone'],
      Street: ['Street Address', 'address'], City: ['City'], Region: ['State/Region', 'State'], Postcode: ['Postal Code', 'Zip'],
      Country: ['Country/Region', 'Country'], CreateDate: ['Create Date'], DateUpdate: ['Last Modified Date'] },
    activities: { SyncID: ['Record ID', 'hs_object_id'], ClientID: ['Associated Contact IDs', 'Contact ID'],
      Description: ['Note Body', 'hs_note_body'], Date: ['Activity date', 'hs_timestamp'] },
    streams: { contacts: 'import-hubspot-contacts', activities: 'import-hubspot-notes' },
  },
  salesforce: {
    name: 'Salesforce', history: 'Tasks',
    guide: 'Ask your Salesforce administrator for Contact.csv and optionally Task.csv and the older Note.csv from Setup → Data Export. You can also use a ZIP containing those files.',
    example: 'Id,FirstName,LastName,Email,MobilePhone\r\n003Example,Robin,Lee,robin@example.com,5550101',
    historyExample: 'Id,WhoId,Subject,Description,CreatedDate\r\n00TExample,003Example,Call,Asked about opening hours,2026-02-03T16:00:00Z',
    table: table(/^contacts?\b/i, /^tasks?\b/i, /^notes?\b/i),
    notesExample: 'Id,ParentId,Title,Body,CreatedDate\r\n002Example,003Example,Enquiry,Asked for a quote,2026-02-03T16:00:00Z',
    notes: { SyncID: ['Id', 'Note ID'], ClientID: ['ParentId'], Description: ['Title'], Notes: ['Body'], Date: ['CreatedDate'] },
    contacts: { SyncID: ['Id', 'Contact ID'], FirstName: ['FirstName'], LastName: ['LastName'], Email: ['Email'], Mobile: ['MobilePhone'],
      Work: ['Phone'], Home: ['HomePhone'], Fax: ['Fax'], Birthday: ['Birthdate'], Notes: ['Description'],
      Street: ['MailingStreet'], City: ['MailingCity'], Region: ['MailingState'], Country: ['MailingCountry'], Postcode: ['MailingPostalCode'],
      CreateDate: ['CreatedDate'], DateUpdate: ['LastModifiedDate'] },
    activities: { SyncID: ['Id', 'Task ID'], ClientID: ['WhoId'], Description: ['Subject'], Notes: ['Description'], Date: ['CreatedDate'], ActivityType: ['Type'] },
    simplified: 'Tasks become history at creation time. They do not schedule work or reminders.',
  },
  pipedrive: {
    name: 'Pipedrive', history: 'Activities',
    guide: 'In Pipedrive open Tools and apps → Export data. Export People as CSV or Excel. For history, export Activities or Notes separately with the person ID.',
    example: 'Person - ID,Person - Name,Person - Email - Work\r\n101,Robin Lee,robin@example.com',
    historyExample: 'Activity - ID,Activity - Contact person ID,Activity - Subject,Activity - Add time\r\n201,101,Called about opening hours,2026-02-03T16:00:00Z',
    table: table(/\b(people|persons?|contacts?)\b/i, /\bactivities\b/i, /\bnotes?\b/i),
    notesExample: 'Note - ID,Note - Person ID,Note - Content,Note - Add time\r\n201,101,Asked for a quote,2026-02-03T16:00:00Z',
    notes: { SyncID: ['Note - ID', 'ID'], ClientID: ['Note - Person ID', 'Person - ID', 'Note - Contact person ID'],
      Description: ['Note - Content', 'Content'], Date: ['Note - Add time', 'Add time'] },
    contacts: { SyncID: ['Person - ID', 'ID'], Name: ['Person - Name', 'Name'], FirstName: ['Person - First name'], LastName: ['Person - Last name'],
      Company: ['Person - Organization', 'Organization'], Mobile: ['Person - Phone - Mobile', 'Mobile'], Work: ['Person - Phone - Work', 'Phone'],
      Email: ['Person - Email - Work', 'Email'], Address: ['Person - Postal address'] },
    activities: { SyncID: ['Activity - ID', 'ID'], ClientID: ['Activity - Contact person ID', 'Person ID'], Description: ['Activity - Subject', 'Subject'],
      Notes: ['Activity - Note', 'Note'], ActivityType: ['Activity - Type', 'Type'], Date: ['Activity - Add time', 'Add time'] },
    simplified: 'Activities become history at creation time. Task status and scheduling stay in the source file.',
  },
  zoho: {
    name: 'Zoho CRM', history: 'Notes',
    guide: 'In Zoho CRM use Setup → Data Administration → Export. Export Contacts with Record ID. For Notes, choose Contacts as the parent module. Keep Record ID, Parent ID and Note Content. You can use both ZIPs directly.',
    example: 'Record Id,First Name,Last Name,Account Name,Email,Mobile\r\nzcrm_101,Robin,Lee,Bluebird,robin@example.com,5550101',
    historyExample: 'Record Id,Parent Id,Note Title,Note Content,Created Time\r\nzcrm_201,zcrm_101,Called about opening hours,Call again on Thursday,2026-02-03T16:00:00Z',
    table: table(/\bcontacts?\b/i, /\bnotes?\b/i),
    contacts: { SyncID: ['Record Id', 'Contact Id', 'Id'], Name: ['Full Name'], FirstName: ['First Name'], LastName: ['Last Name'],
      Email: ['Email'], Company: ['Account Name'], Mobile: ['Mobile'], Work: ['Phone'], Home: ['Home Phone'], Fax: ['Fax'],
      Street: ['Mailing Street'], City: ['Mailing City'], Region: ['Mailing State'], Country: ['Mailing Country'], Postcode: ['Mailing Zip'],
      Birthday: ['Date of Birth'], Notes: ['Description'], CreateDate: ['Created Time'], DateUpdate: ['Modified Time'] },
    activities: { SyncID: ['Record Id', 'Note Id', 'Id'], ClientID: ['Parent Id', 'Parent Id.id', 'Contact Id'],
      ParentModule: ['Parent Module', 'se_module'], Description: ['Note Title', 'Title'], Notes: ['Note Content', 'Content'],
      Date: ['Created Time'], DateUpdate: ['Modified Time'] },
    mapping: { ParentModule: 'Contact links only' },
    simplified: 'Only notes linked to contacts are included. A note without a title uses its text as the subject.',
  },
  onepagecrm: {
    name: 'OnePageCRM', prefer: ['Email', 'Work', 'Mobile', 'Home'],
    guide: 'Open Import and Export → Contacts Export to file. Choose Contacts including notes and calls, then CSV. Keep the Contact ID column. History comes from that same file.',
    example: 'Contact ID,First Name,Last Name,Organization,Email (Work),Phone (Mobile),Call notes\r\n101,Robin,Lee,Bluebird,robin@example.com,5550101,Called about opening hours',
    table: table(/\bcontacts?\b/i),
    contacts: { SyncID: ['Contact ID'], FirstName: ['First Name'], LastName: ['Last Name'], Company: ['Organization', 'Organization name', 'Organisation'],
      Mobile: ['Phone (Mobile)', 'Phone Mobile', 'Mobile', 'Mobile phone'], Work: ['Phone (Work)', 'Phone Work', 'Work phone', 'Phone'],
      Home: ['Phone (Home)', 'Phone Home', 'Home phone'], Email: ['Email (Work)', 'Email Work', 'Email', 'Email (Home)', 'Email Home'],
      Street: ['Contact address', 'Address', 'Address line 1', 'Street'], City: ['City'], Region: ['State'], Postcode: ['Zip/Postcode', 'Zip'], Country: ['Country'],
      Notes: ['Background'], Category: ['Status label', 'Status'], CreateDate: ['Date added'] },
    inline: { notes: ['Notes', 'Contact Notes', 'Note'], calls: ['Call notes', 'Calls'], meetings: ['Meeting notes', 'Meetings'] },
    simplified: 'Notes, calls and meetings each become one undated history entry per filled column. Next actions and assignments are not scheduled.',
  },
  capsule: {
    name: 'Capsule CRM', prefer: ['Email', 'Work', 'Mobile', 'Home'],
    guide: 'Use the ZIP from Account Settings → Export Data or its Contacts CSV. Keep Contact ID and the history column. Check that the preview finds the history you need.',
    example: 'Contact ID,First Name,Last Name,Organization,Email Address,History\r\n101,Robin,Lee,Bluebird,robin@example.com,Called about opening hours',
    table: table(/\b(contacts?|parties)\b/i),
    contacts: { SyncID: ['Contact ID', 'Party ID', 'ID'], Name: ['Name', 'Full Name'], FirstName: ['First Name'], LastName: ['Last Name'],
      Company: ['Organization', 'Organisation', 'Organization Name', 'Organisation Name'], Email: ['Email Address', 'Email', 'Email - Work', 'Work Email'],
      Mobile: ['Mobile', 'Mobile Number', 'Phone - Mobile', 'Mobile Phone'], Work: ['Phone Number', 'Phone - Work', 'Work Phone', 'Phone'],
      Home: ['Phone - Home', 'Home Phone'], Notes: ['About', 'Description'], Street: ['Street', 'Address', 'Address - Street'], City: ['City', 'Address - City'],
      Region: ['State', 'County', 'Address - State'], Postcode: ['Zip', 'Postcode', 'Postal Code', 'Address - Zip'], Country: ['Country', 'Address - Country'],
      CreateDate: ['Created On'], DateUpdate: ['Updated On'] },
    inline: { history: ['History', 'History of Notes', 'Notes and Emails', 'Note History', 'Notes', 'Contact History'] },
    simplified: 'Combined note and email history stays together in one undated entry per contact. Organizations are contacts or company names. Projects and opportunities stay outside the register.',
  },
  jobber,
};

for (const profile of Object.values(profiles)) {
  if (profile.sections) continue;
  profile.files = [{ section: 'contacts', label: profile.primary || 'Contacts', example: profile.example }];
  if (profile.history) profile.files.push({ section: 'activities', label: profile.history, example: profile.historyExample });
  if (profile.notes) profile.files.push({ section: 'notes', label: 'Notes', example: profile.notesExample });
}
