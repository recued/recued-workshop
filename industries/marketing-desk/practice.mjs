/** Fictional companies. No originals to open and no provider calls. */
const agencies = [
  ['Birch Lane', 'birchlane.example', 'match', 'United States', 22, 'CRM services',
    'The services page describes HubSpot implementation and the directory gives a team size.',
    'Published a guide to getting approval for CRM updates.'],
  ['Studio Hill', 'studiohill.example', 'unknown', 'United States', null, 'CRM services',
    'The team page does not give a staff count.'],
  ['Redwood Partners', 'northbend.example', 'mismatch', 'United States', 38, 'Consulting',
    'The listed company and the name on the website disagree. Check the identity.'],
  ['Daybreak Digital', 'daybreak.example', 'match', 'United States', 15, 'CRM services',
    'The agency lists HubSpot deployments for small teams.', 'Hiring a project coordinator.'],
  ['Paper Kite', 'paperkite.example', 'mismatch', 'Canada', 80, 'Consulting',
    'Outside both the location and size criteria.'],
  ['Brook & Finch', 'brookfinch.example', 'unknown', null, 9, null,
    'Only the team size is documented. The directory does not confirm the office or services.'],
];

export const practiceCompanies = agencies.map(([name, domain, fit, location, employees, industry, why, signal], i) => {
  const technology = industry === 'CRM services' ? 'HubSpot' : null;
  const facts = { identity: name, industry, location, employees, technology, signal };
  return { id: String(i + 1), name, domain, fit, reasons: [why], location, industry, employees, technology,
    evidence: Object.entries(facts).filter(([, value]) => value != null).map(([field, value]) =>
      ({ field, value: String(value), url: 'https://' + domain + '/', days: i + 1 })) };
});
