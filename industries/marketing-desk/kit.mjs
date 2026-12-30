import { practiceCompanies } from './practice.mjs';

const companies = {
  read: 'recued-core/read-audience-companies', decide: 'recued-core/decide-audience-company',
  requirement: { slug: 'marketing-audience-growth', publisher: 'recued-core', oldest: 6,
    message: 'Company samples require Marketing & Audience Growth v6 in Recued. You can still review public questions on v5.' },
};
const shortlist = {
  companies,
  read: 'recued-core/read-audience-review', decide: 'recued-core/decide-audience-find',
  setup: 'In Recued, choose a campaign with daily review enabled. Saving its Setup clears existing shares. Share the review with the person’s Marketing Desk contract. Match its ID in People and screens. Workshop grants the review recipes and operations. Recued still asks for approvals.',
};
const read = ['recipe.' + shortlist.read, 'core.work-entity.campaign.review'];
const decide = ['recipe.' + shortlist.decide, 'core.work-entity.campaign.decide'];
const recipes = ['set-up-shop-phone'];
const unavailable = 'You need Marketing & Audience Growth v5 in Recued. Version 26.12.28 does not include it. Try the practice review now. When available, update Recued and install v5 in Recued first.';
const tasks = [
  ['owner', 'Check the campaign and daily review in Recued. Share with one named contract at a time.'],
  ['reader', 'Compare two sources for the same question. Check who asked first.'],
  ['reviewer', 'Read the whole group before choosing a lead. Keep uses weekly capacity.'],
];
const practice = {
  companies: practiceCompanies, label: 'Try a morning review', title: 'Practice · Marketing Desk', shortlist: [
    { name: 'Cedar Inn · Independent hotels', access: 'decide', groups: [
      [
        ['hn', 'How do small hotels cover last-minute shift changes?', 'We have 18 rooms and two night staff. Is there a way to cover a shift without waking the whole team?', 3],
        ['forum', 'A rota that works for the night desk', 'Our night auditor called in sick. How do you ask only the staff available for that shift?', 28],
      ],
      [['feed', 'How we cut the check-in line on Friday nights', 'Update from the author — the readers suggested a simple handover sheet. We tried it and the problem is solved.', 7]],
      [['dev', 'Keeping a shared maintenance list up to date', 'How do you keep housekeeping and the front desk from reporting the same broken tap twice?', 46]],
    ] },
    { name: 'Cedar Inn · Local weekends', access: 'read', groups: [
      [['forum', 'What can we do before our room is ready?', 'We arrive by train at 10 am. Are there local walks where we can leave our bags nearby?', 12]],
    ] },
  ],
};
export default {
  name: 'Marketing Desk', pathWord: 'marketing', shortlist,
  for: 'Compare public questions from shared campaigns. Keep a group for later or pass on one find. Nothing is posted or sent.',
  brings: { 'marketing-audience-growth': { name: 'Marketing & Audience Growth', publisher: 'recued-core', oldest: 5, missing: unavailable } },
  // Explicit opt-in per role. The campaign operations are already present
  // for public questions. Never restore one an owner has turned off.
  extras: ['reader', 'reviewer'].map(role => ({
    recipe: 'companies-' + role, jobs: [role], requiresPack: companies.requirement,
    also: ['recipe.' + companies.read, ...(role === 'reviewer' ? ['recipe.' + companies.decide] : [])],
    name: role === 'reader' ? 'Company samples for Readers' : 'Company decisions for Reviewers',
    needs: 'Requires Marketing & Audience Growth v6. ' + (role === 'reader' ? 'Compare companies only.' :
      'Compare, keep or dismiss selected companies. Only kept companies can be offered to Customer Desk.') +
      ' In Recued, open Companies and share the saved sample separately with each named contract. Replacement or saving Setup removes sharing.',
  })),
  jobs: [
    { id: 'reviewer', name: 'Reviewer', recipes, also: [...read, ...decide],
      says: 'Read shared public groups. Where allowed, keep a group or pass on one find. Normal approvals apply.' },
    { id: 'reader', name: 'Reader', recipes, also: read,
      says: 'Compare shared public questions and open originals. Cannot keep or pass.' },
  ],
  starts: 'Share the daily review in Recued with the new Marketing Desk contract before opening live questions.',
  intro: { practice, options: [], sheets: [], requirement: unavailable,
    presets: [{ id: 'review', name: 'Morning review', help: 'Use your existing campaigns. ' + shortlist.setup }] },
  start: { async check({ can }) {
    return [['Reviewer access in Recued', await can('set-up-shop-phone', 'reviewer'), 'Check the reviewer’s account and grants, then share a campaign in Recued.', 'people']];
  } },
  templates: [{ name: 'Daily public questions', plan: { preset: 'review', options: [] }, accent: '#126359', tasks }],
  training: {
    title: 'Check a public question', advice: 'Readers compare sources. Only a reviewer with decision access can keep a group or pass.',
    handover: 'Check pending approvals in Recued before making another choice. Remove sharing when access is no longer needed.',
    steps: [
      { role: 'Reader', jobs: ['reader', 'reviewer'], screen: 'morning', title: 'Compare two sources',
        detail: 'Two hotel owners ask how to cover a night shift. One post came yesterday and one this morning.',
        action: 'Compare questions', result: 'Both questions belong to the same group' },
      { role: 'Reviewer', jobs: ['reviewer'], screen: 'morning', title: 'Choose a lead',
        detail: 'The first post gives enough detail for a useful response. What will Keep take?',
        options: ['Only the lead', 'Both questions'], answer: 1, hint: 'Keep takes the entire group.', action: 'Keep both', result: 'Saved for the owner in Recued' },
    ],
    practice: {
      reader: { screen: 'morning', title: 'Check your access', detail: 'You can see two related questions but no decision buttons. What can you do?',
        options: ['Open the originals', 'Pass on one question'], answer: 0, hint: 'You have read access.', result: 'Sources compared' },
      reviewer: { screen: 'morning', title: 'Pass on one find', detail: 'One question is already answered. Which action affects just that question?',
        options: ['Keep the group', 'Pass on the answered find'], answer: 1, hint: 'Keep uses the whole group.', result: 'One question remains' },
    },
  },
};
