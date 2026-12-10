// Shared by the scripted suite (fixtures.ts) and the intent runners, so every world starts the same.

/**
 * Settings every test starts from. Anything that follows the clock, rotates by day or depends on
 * past data is off: evening cards and nudges, daily variety, learned suggestions, celebrations
 * (and the badge banner) and the evening AI check-in. A test turns on what it covers.
 */
export const E2E_SETTINGS = {
  strip: false, theme: 'light', launch: false, windDown: false, nudgeStyle: 'off',
  novelty: false, learning: false, celebrations: false, checkIn: false, onboarded: true, dueReminder: 0, artFocus: false,
};
