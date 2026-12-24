/** A made-up QuickBooks, and below it a made-up Xero, for the tests of the shop's invoices. Nothing here has seen the real ones: they are written from what each
 *  says of its API, and refuse what that says is refused, so a call that the real one would not take does not pass here either. */
type Row = Record<string, any>;
export const TOKEN = 'a-key-of-the-shops';
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
type Answers = (url: URL, init: RequestInit & { headers: Headers }) => Response | Promise<Response>;
/** Where each of them renews a sign-in. A key it gives out counts for an hour or less, so most days begin with this. */
const RENEWS: Record<string, string> = { quickbooks: 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer', xero: 'https://identity.xero.com/connect/token' };
/** The app's own server is reached as ever; any other address but the made-up one's is a mistake. */
const real = globalThis.fetch;
const stand = (vendor: string, host: string, next: { ended: boolean; away: boolean }, answer: Answers) => {
  const renews = new URL(RENEWS[vendor]!);
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (['127.0.0.1', 'localhost'].includes(url.hostname)) return real(input as never, init);
    if (![host, renews.hostname].includes(url.hostname)) throw new Error(`the test reached for ${url.origin}`);
    if (next.away) throw new TypeError('fetch failed');
    if (url.href !== renews.href) return answer(url, { ...init, headers: new Headers(init.headers ?? (input instanceof Request ? input.headers : {})) });
    return next.ended ? json({ error: 'invalid_grant' }, 400) : json({ token_type: 'bearer', access_token: TOKEN, refresh_token: 'and-the-next-time', expires_in: 1800 });
  }) as typeof fetch;
};
export const noBooks = (): void => { globalThis.fetch = real; };

/** The owner's connection, as Recued is told of it once they have signed in there: its key has run out, and is renewed. Without a `name` of its own it has the one
 *  a pack looks for. */
export const connectionTo = (vendor: string, base_url: string, name = vendor) => ({ name, kind: 'api', display_name: name, config: { vendor, base_url },
  auth: { type: 'oauth2_refresh', refresh_token: 'to-renew-it', client_id: 'the-shops-own-app', client_secret: 'its-secret', token_endpoint: RENEWS[vendor]!, current_access_token: 'one-that-ran-out', expires_at: 1 } });

export const QUICKBOOKS = 'https://quickbooks.api.intuit.com/v3/company/123';
/** `rates`: its tax codes, each with a percentage. `automatic`: what a company in the United States adds by itself. */
export const quickBooks = ({ country = 'ES', currency = 'EUR', rates = { 'IVA 21%': 21, 'IVA 10%': 10 } as Record<string, number>, automatic = 0, numbers = true, name = 'Taller Rueda SL' } = {}) => {
  const us = country === 'US', codes = [...(us ? [{ Id: 'TAX', Name: 'TAX', rate: 0 }, { Id: 'NON', Name: 'NON', rate: 0 }] : []), ...Object.entries(rates).map(([Name, rate], i) => ({ Id: String(i + 2), Name, rate }))].map((one) => ({ ...one, Active: true }));
  const items: Row[] = [['Labour', 'Service'], ['Parts', 'NonInventory'], ['Workshop', 'Category']].map(([Name, Type], i) => ({ Id: String(i + 11), Name, Type, Active: true }));
  const customers: Row[] = [], invoices: Row[] = [], answered = new Map<string, Row>(), asked: Array<{ method: string; what: string; body?: Row }> = [], others: string[] = [];
  /** `lose`: the next invoice is made, and its answer never comes. `refuse`: the next one is refused, as with a period that was closed. `status`: until it is 0
   *  again, nothing is done and this is the answer, as when the sign-in was ended there (401), there were too many calls (429), or it is out of order (500).
   *  `ended`: it does not renew the sign-in any more. `away`: nobody reaches it. */
  const next = { lose: false, refuse: '', status: 0, ended: false, away: false };
  const fault = (code: string, Message: string, Detail: string) => json({ Fault: { Error: [{ Message, Detail, code, element: '' }], type: 'ValidationFault' }, time: '2026-12-24T09:00:00.000-08:00' }, 400);
  const only = (row: Row) => { const { rate: _rate, ...shown } = row; return shown; };
  const query = (text: string): Response => {
    const [, entity, where] = /^SELECT \* FROM (\w+)(?: WHERE (.+?))?(?: ORDERBY MetaData\.CreateTime DESC)?(?: MAXRESULTS \d+)?$/.exec(text) ?? [];
    const rows = ({ Customer: customers, Item: items, Invoice: [...invoices].reverse(), TaxCode: codes, CompanyInfo: [{ CompanyName: name, Country: country }], Preferences: [{ CurrencyPrefs: { HomeCurrency: { value: currency } } }] } as Record<string, Row[]>)[entity ?? ''];
    if (rows === undefined) return fault('4000', 'Error parsing query', `QueryParserError: ${text}`);
    if (where === undefined) return json({ QueryResponse: rows.length > 0 ? { [entity!]: rows.map(only) } : {} });
    if (where === 'Active = true') return json({ QueryResponse: { [entity!]: rows.filter((row) => row.Active !== false).map(only) } });
    // Between two apostrophes, and one that is part of the name has a backslash before it.
    const [, field, value] = /^(\w+) = '((?:[^'\\]|\\.)*)'$/.exec(where) ?? [];
    if (field === undefined) return fault('4000', 'Error parsing query', `QueryParserError: ${where}`);
    const wanted = value!.replace(/\\(.)/g, '$1'), found = rows.filter((row) => row.Active !== false && (field === 'CustomerRef' ? row.CustomerRef.value : row[field]) === wanted);
    return json({ QueryResponse: found.length > 0 ? { [entity!]: found.map(only) } : {} });
  };
  const hasNull = (value: unknown): boolean => value === null || (typeof value === 'object' && Object.values(value as Row).some(hasNull));
  const invoice = (body: Row, requestid: string | null): Response => {
    if (requestid !== null && requestid.length > 50) return fault('2050', 'Invalid String Length', 'The request id is too long.');
    if (requestid !== null && answered.has(requestid)) return json({ Invoice: answered.get(requestid) });
    if (next.refuse !== '') { const why = next.refuse; next.refuse = ''; return fault('6210', 'Account Period Closed, Cannot Update Through Services API', why); }
    if (hasNull(body)) return fault('2010', 'Request has invalid or unsupported property', 'A property has no value.');
    if (!customers.some((one) => one.Id === body.CustomerRef?.value)) return fault('610', 'Object Not Found', 'Object Not Found : CustomerRef');
    if (us && body.GlobalTaxCalculation !== undefined) return fault('6000', 'A business validation error has occurred while processing your request', 'GlobalTaxCalculation is not for companies in the United States.');
    if (!us && !['TaxExcluded', 'NotApplicable'].includes(body.GlobalTaxCalculation)) return fault('6000', 'A business validation error has occurred while processing your request', 'GlobalTaxCalculation is needed.');
    let net = 0, tax = 0; const perCode = new Map<string, number>();
    for (const line of body.Line as Row[]) {
      const code = line.SalesItemLineDetail?.TaxCodeRef?.value;
      if (line.DetailType !== 'SalesItemLineDetail' || typeof line.Amount !== 'number' || cents(line.Amount) !== line.Amount) return fault('2020', 'Required param missing, need to supply the required value for the API', 'Amount');
      // A line that names nothing the company sells counts for nothing.
      if (!items.some((one) => one.Id === line.SalesItemLineDetail?.ItemRef?.value && one.Type !== 'Category')) return fault('2500', 'Invalid Reference Id', 'Invalid Reference Id : Item');
      if (us ? !['TAX', 'NON'].includes(code) : (body.GlobalTaxCalculation === 'TaxExcluded') !== codes.some((one) => one.Id === code)) return fault('6000', 'A business validation error has occurred while processing your request', 'Make sure all your transactions have a tax rate before you save.');
      net = cents(net + line.Amount); if (code !== undefined && code !== 'NON') perCode.set(code, cents((perCode.get(code) ?? 0) + line.Amount));
    }
    // On the sum of what has one rate, not line by line.
    for (const [code, sum] of perCode) tax = cents(tax + sum * (us ? codes.find((one) => one.Id === body.TxnTaxDetail?.TxnTaxCodeRef?.value)?.rate ?? automatic : codes.find((one) => one.Id === code)!.rate) / 100);
    const made: Row = { ...body, Id: String(invoices.length + 145), ...(numbers ? { DocNumber: String(invoices.length + 1043) } : {}), TxnTaxDetail: { ...body.TxnTaxDetail, TotalTax: tax }, TotalAmt: cents(net + tax), CurrencyRef: { value: currency } };
    invoices.push(made); if (requestid !== null) answered.set(requestid, made);
    if (next.lose) { next.lose = false; throw new TypeError('fetch failed'); }
    return json({ Invoice: made });
  };
  stand('quickbooks', 'quickbooks.api.intuit.com', next, (url, { method = 'GET', headers, body: sent }) => {
    const what = url.pathname.replace('/v3/company/123', ''), body = typeof sent === 'string' ? JSON.parse(sent) as Row : undefined, text = url.searchParams.get('query');
    asked.push({ method, what: text ?? what, ...(body ? { body } : {}) });
    // Nobody who did not ask for JSON gets it.
    if (!(headers.get('accept') ?? '').includes('application/json')) return new Response('<IntuitResponse/>', { headers: { 'content-type': 'application/xml' } });
    if (headers.get('authorization') !== `Bearer ${TOKEN}`) return json({ fault: { type: 'AUTHENTICATION' } }, 401);
    if (next.status > 0) return json({}, next.status);
    if (method === 'GET' && what === '/query') return query(text ?? '');
    if (method === 'POST' && what === '/invoice') return invoice(body!, url.searchParams.get('requestid'));
    if (method === 'POST' && what === '/customer') {
      if (hasNull(body)) return fault('2010', 'Request has invalid or unsupported property', 'A property has no value.');
      if ([...customers.map((one) => one.DisplayName), ...others].includes(body!.DisplayName)) return fault('6240', 'Duplicate Name Exists Error', 'The name supplied already exists. : Another customer, vendor or employee is already using this name.');
      const made = { ...body!, Id: String(customers.length + 58), Active: true }; customers.push(made); return json({ Customer: made });
    }
    return fault('500', 'Unsupported Operation', `${method} ${what}`);
  });
  /** What was sent to be made there. */
  const sent = (what: string) => asked.filter((one) => one.method === 'POST' && one.what === `/${what}`).map((one) => one.body!);
  return { customers, invoices, items, asked, next, others, sent };
};

export const XERO = 'https://api.xero.com';
/** A made-up Xero, written from its published API description. `opens`: the organisations the sign-in opens; none, as with a “custom connection”, and it does not say which. */
export const xero = ({ opens = ['Taller Rueda SL'] as string[], currency = 'EUR', rates = { 'IVA 21%': 21, 'IVA 10%': 10, 'Exento': 0 } as Record<string, number> } = {}) => {
  const tenants = opens.map((tenantName, i) => ({ id: `link-${i}`, tenantId: `org-${i}`, tenantType: 'ORGANISATION', tenantName }));
  const accounts: Row[] = [['200', 'Sales', 'REVENUE'], ['210', 'Parts sold', 'REVENUE'], ['400', 'Advertising', 'EXPENSE'], [undefined, 'Business bank', 'ASSET']].map(([Code, Name, Class], i) => ({ AccountID: `acc-${i}`, ...(Code ? { Code } : {}), Name, Class, Status: 'ACTIVE' }));
  accounts.push({ AccountID: 'acc-9', Code: '299', Name: 'Old sales', Class: 'REVENUE', Status: 'ARCHIVED' });
  const taxRates: Row[] = [...Object.entries(rates).map(([Name, EffectiveRate], i) => ({ Name, TaxType: `OUTPUT${i + 1}`, EffectiveRate, Status: 'ACTIVE', CanApplyToRevenue: true })), { Name: 'IVA soportado 21%', TaxType: 'INPUT', EffectiveRate: 21, Status: 'ACTIVE', CanApplyToRevenue: false }];
  const contacts: Row[] = [], invoices: Row[] = [], answered = new Map<string, Row>(), asked: Array<{ method: string; what: string; tenant: string | null; body?: Row }> = [], next = { lose: false, refuse: '', ended: false, away: false };
  const refused = (Message: string) => json({ ErrorNumber: 10, Type: 'ValidationException', Message: 'A validation exception occurred', Elements: [{ ValidationErrors: [{ Message }] }] }, 400);
  const holds = (value: unknown, term: string) => String(value ?? '').toLowerCase().includes(term.toLowerCase());
  const make = (body: Row, key: string | null): Response => {
    if (key !== null && key.length > 128) return refused('The idempotency key is too long.');
    if (key !== null && answered.has(key)) return json({ Invoices: [answered.get(key)] });
    if (next.refuse !== '') { const why = next.refuse; next.refuse = ''; return refused(why); }
    if (JSON.stringify(body).includes('null')) return refused('A field has no value.');
    if (body.Type !== 'ACCREC' || !['DRAFT', 'AUTHORISED'].includes(body.Status) || body.LineAmountTypes !== 'Exclusive') return refused('Invoice type, status or line amount type is not valid.');
    if (![body.Date, body.DueDate].every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)) || body.DueDate < body.Date) return refused('Invoice due date is not valid.');
    if (body.CurrencyCode !== currency) return refused(`Organisation is not subscribed to currency ${body.CurrencyCode}`);
    let total = 0;
    for (const line of body.LineItems as Row[]) {
      if (![line.Quantity, line.UnitAmount, line.TaxAmount].every((one) => typeof one === 'number')) return refused('An amount is not a number.');
      if (!accounts.some((one) => one.Code === line.AccountCode && one.Status === 'ACTIVE')) return refused(`Account code '${line.AccountCode}' is not a valid code for this document.`);
      if (line.TaxType !== 'NONE' && !taxRates.some((one) => one.TaxType === line.TaxType && one.CanApplyToRevenue)) return refused(`The TaxType code '${line.TaxType}' does not exist or cannot be used for this type of transaction.`);
      if (line.TaxType === 'NONE' && line.TaxAmount !== 0) return refused('A line without tax has a tax amount.');
      total = cents(total + cents(line.Quantity * line.UnitAmount) + line.TaxAmount);
    }
    // One of this name is taken, however it is written, and otherwise one is made.
    let contact = contacts.find((one) => (body.Contact.ContactID ? one.ContactID === body.Contact.ContactID : one.Name.toLowerCase() === body.Contact.Name?.toLowerCase()));
    if (contact === undefined && body.Contact.ContactID) return refused('The contact does not exist.');
    if (contact === undefined) { contact = { ContactID: `contact-${contacts.length + 1}`, ContactStatus: 'ACTIVE', ...body.Contact }; contacts.push(contact!); }
    const made: Row = { ...body, Contact: { ContactID: contact!.ContactID, Name: contact!.Name }, InvoiceID: `invoice-${invoices.length + 1}`, InvoiceNumber: `INV-${String(invoices.length + 43).padStart(4, '0')}`, Total: total };
    invoices.push(made); if (key !== null) answered.set(key, made);
    if (next.lose) { next.lose = false; throw new TypeError('fetch failed'); }
    return json({ Id: 'one', Status: 'OK', Invoices: [made] });
  };
  stand('xero', 'api.xero.com', next, (url, { method = 'GET', headers, body: sent }) => {
    const what = url.pathname.replace('/api.xro/2.0', ''), body = typeof sent === 'string' ? JSON.parse(sent) as Row : undefined, tenant = headers.get('xero-tenant-id'), term = url.searchParams.get('searchTerm') ?? '';
    asked.push({ method, what, tenant, ...(body ? { body } : {}) });
    if (!(headers.get('accept') ?? '').includes('application/json')) return new Response('<Response/>', { headers: { 'content-type': 'text/xml' } });
    if (headers.get('authorization') !== `Bearer ${TOKEN}`) return json({ Type: null, Title: 'Unauthorized', Status: 401, Detail: 'AuthenticationUnsuccessful' }, 401);
    if (what === '/connections') return tenants.length > 0 ? json(tenants) : json({ Type: null, Title: 'Forbidden', Status: 403, Detail: 'AuthenticationUnsuccessful' }, 403);
    if (tenants.length > 0 && !tenants.some((one) => one.tenantId === tenant)) return json({ Type: null, Title: 'Forbidden', Status: 403, Detail: 'AuthenticationUnsuccessful' }, 403);
    if (method === 'POST' && what === '/Invoices') return make(body!, headers.get('idempotency-key'));
    if (what === '/Organisation') return json({ Organisations: [{ Name: tenants.find((one) => one.tenantId === tenant)?.tenantName ?? 'Taller Rueda SL', BaseCurrency: currency, CountryCode: 'ES' }] });
    if (what === '/Accounts') return json({ Accounts: accounts });
    if (what === '/TaxRates' && url.searchParams.get('where') === 'Status=="ACTIVE"') return json({ TaxRates: taxRates });
    if (what === '/Contacts') return json({ Contacts: contacts.filter((one) => holds(one.Name, term) || holds(one.EmailAddress, term)) });
    if (what === '/Invoices' && url.searchParams.get('where') === 'Type=="ACCREC"') {
      const kept = url.searchParams.get('Statuses')?.split(',');
      return json({ Invoices: invoices.filter((one) => (holds(one.Reference, term) || holds(one.InvoiceNumber, term)) && (kept === undefined || kept.includes(one.Status))) });
    }
    return json({ Title: 'Not found', Status: 404 }, 404);
  });
  return { contacts, invoices, accounts, taxRates, asked, next, sent: () => asked.filter((one) => one.method === 'POST').map((one) => one.body!) };
};
