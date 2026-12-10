// The intents: the core flows of Today, Review and Progress, as the person would ask for them.
//
// Write the goal the way James would say it out loud, with no app vocabulary he wouldn't use and no
// hint of where things are. Then write what must be true afterwards as sentences, each with a check.
// See README.md in this folder.

import { defineIntent, type Intent } from './intent';

export const intents: Intent[] = [
  defineIntent({
    id: 'start-the-next-thing',
    flow: 'Today',
    goal: "I've got ten minutes before a call. Get me going on whatever Nudge thinks I should do next.",
    seed: (s) => {
      s.withoutStarterRoutine();
      s.touchOn(s.item('Quarterly report', { section: 'Work', nextStep: 'Paste in the Q3 numbers' }), [1]);
      s.touchOn(s.item('Website refresh', { section: 'Personal', nextStep: 'List the pages' }), [4]);
      s.touchOn(s.item('Mix the EP opener', { section: 'Music', nextStep: 'Open the session' }), [12]);
    },
    outcomes: {
      'A focus session is running on "Mix the EP opener", the project Nudge suggests': (w) =>
        w.sessionsOn(w.item('Mix the EP opener')).some((s) => s.ended_at === null) || 'no running session on it',
      'Nothing else was started': (w) =>
        w.data.sessions.every((s) => s.item_id === w.item('Mix the EP opener').id) || 'a session was started on something else',
    },
  }),

  defineIntent({
    id: 'catch-a-thought',
    flow: 'Today',
    goal: "Something just popped into my head: I need to email the landlord about the boiler. Get it into Nudge so I can stop thinking about it. I'll sort out where it belongs later.",
    seed: (s) => {
      s.withoutStarterRoutine();
      s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]);
      s.touchOn(s.item('Website refresh', { section: 'Personal' }), [3]);
    },
    outcomes: {
      'It is saved once, as its own item': (w) => w.items(/landlord/i).length === 1 || `${w.items(/landlord/i).length} items mention the landlord`,
      'It waits in the Inbox, not filed into a section yet': (w) => w.sectionOf(w.item(/landlord/i)) === 'Inbox' || `it went to ${w.sectionOf(w.item(/landlord/i))}`,
    },
  }),

  defineIntent({
    id: 'log-a-lift',
    flow: 'Progress',
    goal: 'Just back from the gym. I squatted 315 for the first time! Log it, then show me it on my progress.',
    seed: (s) => {
      s.withoutStarterRoutine();
      const squat = s.metric('Squat', { unit: 'lb', kind: 'best', grp: 'Lifts' });
      s.log(squat, 295, 9);
      s.log(squat, 285, 23);
      s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]);
    },
    outcomes: {
      '315 lb is logged to Squat for today, once': (w) => {
        const today = w.loggedToday(/^squat$/i);
        return (today.length === 1 && today[0] === 315) || `today's squat entries: [${today.join(', ')}]`;
      },
      'It did not turn into a task by mistake': (w) => w.items(/squat|315/i).length === 0 || 'an item mentions it',
      'It ends on Progress, with 315 showing': (w) =>
        (w.selectedTab() === 'Progress' && /\b315\b/.test(w.screen)) || `ended on ${w.selectedTab()}${/\b315\b/.test(w.screen) ? '' : ', no 315 on screen'}`,
    },
  }),

  defineIntent({
    id: 'add-a-ticket-review',
    flow: 'Today',
    goal: 'My lead wants me to review ticket QA-1423 today. Put it on my list.',
    seed: (s) => {
      s.withoutStarterRoutine();
      s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]);
      s.touchOn(s.item('Website refresh', { section: 'Personal' }), [3]);
      s.touchOn(s.item('Mix the EP opener', { section: 'Music' }), [5]);
    },
    outcomes: {
      'There is one to-do for reviewing QA-1423': (w) => {
        const hits = w.items(/QA-1423/i);
        return (hits.length === 1 && /review/i.test(hits[0].title)) || `found: ${hits.map((i) => `"${i.title}"`).join(', ') || 'nothing'}`;
      },
      'It is in Work': (w) => w.sectionOf(w.item(/QA-1423/i)) === 'Work' || `it is in ${w.sectionOf(w.item(/QA-1423/i))}`,
      'It is a one-off, not an ongoing project': (w) => w.item(/QA-1423/i).kind === 'task' || 'it is a project',
      'It is still open': (w) => w.item(/QA-1423/i).done_at === null || 'it was ticked off',
    },
  }),

  defineIntent({
    id: 'weekly-review',
    flow: 'Review',
    goal: "Let's do my weekly review. The old podcast idea is dead, so put it away, but don't delete it. This week I want to focus on the website, starting with sketching the home page.",
    seed: (s) => {
      s.withoutStarterRoutine();
      s.touchOn(s.item('Quarterly report', { section: 'Work' }), [2]);
      s.touchOn(s.item('Website', { section: 'Personal' }), [9]);
      s.touchOn(s.item('Old podcast idea', { section: 'Personal' }), [40]);
    },
    maxSteps: 30,
    outcomes: {
      'The podcast idea is parked, not deleted': (w) => w.item('Old podcast idea').parked === 1 || 'it is not parked',
      'Website is a focus project this week': (w) => w.item('Website').focus_week !== null || 'it is not a focus project',
      "Website's first step is sketching the home page": (w) =>
        /sketch/i.test(w.item('Website').next_step ?? '') || `its first step is "${w.item('Website').next_step}"`,
      'Nothing else became a focus project': (w) =>
        w.data.items.every((i) => i.title === 'Website' || i.focus_week === null) || 'another project is in focus too',
      'The review was finished': (w) => w.data.moments.some((m) => m.kind === 'review') || 'the review is not marked done',
    },
  }),

  // On both the desktop and the phone: the things James does from wherever he is.

  defineIntent({
    id: 'mark-it-done',
    flow: 'Today',
    platforms: ['desktop', 'phone'],
    goal: 'I just sent the quarterly report off. Mark it as done.',
    seed: (s) => {
      s.withoutStarterRoutine();
      s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]);
      s.touchOn(s.item('Website refresh', { section: 'Personal' }), [3]);
    },
    outcomes: {
      'The quarterly report is done': (w) => w.item('Quarterly report').done_at !== null || 'it is still open',
      'Nothing else was finished': (w) => w.item('Website refresh').done_at === null || 'Website refresh was finished too',
      'It was finished, not deleted': (w) => w.data.items.length === 2 || `${w.data.items.length} items left`,
    },
  }),

  defineIntent({
    id: 'jot-it-down',
    flow: 'Today',
    platforms: ['desktop', 'phone'],
    goal: "Add booking the studio to my music list, so I don't forget.",
    seed: (s) => {
      s.withoutStarterRoutine();
      s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]);
      s.touchOn(s.item('Mix the EP opener', { section: 'Music' }), [5]);
    },
    outcomes: {
      'There is one card about booking the studio': (w) => w.items(/studio/i).length === 1 || `${w.items(/studio/i).length} items mention the studio`,
      'It is in Music': (w) => w.sectionOf(w.item(/studio/i)) === 'Music' || `it is in ${w.sectionOf(w.item(/studio/i))}`,
      'It is still open': (w) => w.item(/studio/i).done_at === null || 'it was ticked off',
    },
  }),

  defineIntent({
    id: 'get-going-on-music',
    flow: 'Today',
    platforms: ['desktop', 'phone'],
    goal: "I keep putting off my music. Get me started on the EP opener, right now.",
    seed: (s) => {
      s.withoutStarterRoutine();
      s.touchOn(s.item('Quarterly report', { section: 'Work' }), [1]);
      s.touchOn(s.item('Website refresh', { section: 'Personal' }), [2]);
      s.touchOn(s.item('Mix the EP opener', { section: 'Music' }), [12]);
    },
    outcomes: {
      'The EP opener counts as worked on today': (w) => w.workedOnToday(w.item('Mix the EP opener')) || 'no work logged on it today',
      'Nothing else counts as worked on today': (w) =>
        w.data.items.filter((i) => i.title !== 'Mix the EP opener').every((i) => !w.workedOnToday(i)) || 'something else was worked on too',
      'It is still open': (w) => w.item('Mix the EP opener').done_at === null || 'it was marked done',
    },
  }),
];
