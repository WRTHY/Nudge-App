// The quick-capture box opened by the global hotkey. Enter saves and closes; Esc closes.
const api = window.tracker;
const input = document.getElementById('capText');
const hint = document.getElementById('capHint');
const form = document.getElementById('cap');
const HINT = hint.textContent;

function reset() {
  input.value = '';
  hint.textContent = HINT;
  hint.className = 'cap-hint';
  input.focus();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) { api.closeCapture(); return; }
  try {
    const res = await api.capture(text);
    hint.textContent = res.template
      ? (res.titles.length > 1 ? `Made ${res.titles.length} in ${res.section}: ${res.titles.join(', ')}.` : `Made "${res.title}" in ${res.section}.`)
      : `Saved to ${res.section}.`;
    hint.className = 'cap-hint ok';
    form.classList.remove('saved'); void form.offsetWidth; form.classList.add('saved');
    input.value = '';
    setTimeout(() => api.closeCapture(), res.template ? 900 : 450);
  } catch (err) {
    hint.textContent = `Couldn't save: ${err.message || err}`;
    hint.className = 'cap-hint err';
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') api.closeCapture(); });
api.onCaptureOpen(reset);
reset();
