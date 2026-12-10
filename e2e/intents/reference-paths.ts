// One known way through each intent, written as scripted tool calls. These are not what the agent
// does (it never sees them); they test the intents themselves. harness.spec.ts replays each one and
// checks that its outcomes hold, and checks that none of them hold on the untouched app. Together
// that shows an outcome can pass and can fail, so a red nightly run means the agent or the app,
// not a broken check. Like the scripted suite, these follow the UI, so a redesign may need them updated.

import { ref, type Move } from './harness/scripted-model';

const snapshot: Move = () => ({ tool: 'browser_snapshot', input: {} });
const click = (line: RegExp, element = String(line)): Move => (snap) =>
  ({ tool: 'browser_click', input: { element, target: ref(snap, line) } });
const type = (line: RegExp, text: string, submit = false): Move => (snap) =>
  ({ tool: 'browser_type', input: { element: String(line), target: ref(snap, line), text, submit } });
const key = (k: string): Move => () => ({ tool: 'browser_press_key', input: { key: k } });

export const referencePaths: Record<string, Move[]> = {
  // Up next already has Nudge's pick selected; its plain "Start" goes with it.
  'start-the-next-thing': [snapshot, click(/button "Start" \[/)],
  'catch-a-thought': [
    key('Control+d'), snapshot,
    type(/textbox "Brain dump, one thing per line"/, 'Email the landlord about the boiler'),
    key('Control+Enter'),
  ],
  'log-a-lift': [snapshot, type(/combobox "New item"/, 'squat 315', true), snapshot, click(/tab "Progress"/)],
  'add-a-ticket-review': [snapshot, type(/combobox "New item"/, 'review QA-1423', true)],
  'weekly-review': [
    snapshot, click(/tab "Progress"/), snapshot, click(/button "Weekly review"/), snapshot,
    click(/button "Park"/), snapshot, click(/button "Website"/), snapshot,
    type(/textbox "First step for Website"/, 'Sketch the home page'), snapshot,
    click(/button "Start the week"/),
  ],
  // Drag the card's progress bar past its end and let go in the green, then give it a second to save.
  'mark-it-done': [
    snapshot,
    (snap) => ({ tool: 'browser_drag', input: {
      startElement: 'Quarterly report progress', startTarget: ref(snap, /slider "How close Quarterly report is to done"/),
      endElement: 'Start Quarterly report', endTarget: ref(snap, /button "Start Quarterly report"/),
    } }),
    () => ({ tool: 'browser_wait_for', input: { time: 1 } }),
  ],
  'jot-it-down': [snapshot, type(/combobox "New item"/, '#music Book the studio', true)],
  'get-going-on-music': [snapshot, click(/button "Start Mix the EP opener"/)],
};
