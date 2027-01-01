export const slots = Array.from({ length: 10 }, (_, i) => 's' + (i + 1));
export const source = ['Source', 'UserID', 'SyncID', 'ID', 'DateUpdate', 'isDeleted'];
const contacts = ['Name', 'FirstName', 'LastName', 'Company', 'Category', 'CategoryID', 'Mobile', 'Email', 'Work', 'Home', 'Fax',
  'Address', 'Birthday', 'Gender', 'CreateDate', 'Notes', 'Latitude', 'Longitude'];
const entries = ['ClientID', 'Description', 'Date', 'Duration', 'BellTime', 'Kind', 'Stage', 'Notes', 'Address', 'ActivityType', 'NextAction', 'Amount', ...slots];
const aliases = {
  Source: ['external_source'], UserID: ['external_account_id', 'User ID'], SyncID: ['external_id', 'Sync ID'],
  Name: ['Display name', 'Full name'], FirstName: ['First name'], LastName: ['Last name'], CategoryID: ['Category ID'],
  Work: ['Work phone'], Home: ['Home phone'], Mobile: ['Mobile phone'], Birthday: ['Date of birth'], CreateDate: ['Create date'],
  DateUpdate: ['Date updated'], isDeleted: ['Is deleted'], ClientID: ['Client ID'], BellTime: ['Bell time'],
};
export const spec = (entry) => {
  const columns = [...source, ...(entry ? entries : contacts)];
  const example = { Source: 'address-book', UserID: '07', SyncID: entry ? 'call-001' : 'client-001', FirstName: 'Robin', LastName: 'Lee',
    ClientID: 'client-001', Description: 'Discussed opening hours', Date: '2026-12-14T15:00:00-08:00', Duration: '5', Kind: 'log' };
  return { name: entry ? 'Import activities' : 'Import contacts', columns,
    aliases: columns.map((c) => aliases[c] ?? []),
    example: columns.map((key) => example[key] ?? ''),
    help: entry ? 'Import contacts first. Match ClientID to their external ID in the same source and account. Use minutes and include the time zone.' :
      'Choose up to 200 contacts. Keep identifiers and dates as text. Include Source, UserID and SyncID for repeat imports.' };
};

export const contactFields = {
  Name: ['Full name', 'Name', 'Display name', 'Contact name'], Mobile: ['Mobile phone', 'Mobile', 'Phone', 'Phone number', 'Cell'],
  Email: ['Email', 'Email address'], Company: ['Company', 'Organization', 'Company name'],
  FirstName: ['First name', 'Given name'], LastName: ['Last name', 'Family name', 'Surname'],
  Work: ['Work phone', 'Work', 'Business phone'], Home: ['Home phone', 'Home'], Address: ['Address', 'Postal address'],
  Category: ['Category', 'Group'], Notes: ['Notes', 'Comments'], Fax: ['Fax'], Birthday: ['Birthday', 'Date of birth'],
};
