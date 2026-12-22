import { start } from './wire.js';

const root = document.documentElement;
root.classList.add('gl');
let wire;
try {
  wire = start(document.getElementById('wire'), [...document.querySelectorAll('.scene')]);
} catch (err) {
  console.error(err);
  root.classList.add('flat');
}
if (root.classList.contains('flat')) root.classList.remove('gl');
else {
  const button = document.getElementById('pause');
  button.hidden = false;
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', on);
    wire.pause(on);
  });
}
