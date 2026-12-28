// Small helpers for the screens
import { WORDS } from './words.js';

export const find = (id) => document.getElementById(id);
export const onClick = (id, action) => find(id).addEventListener('click', action);

export function makeButton(name, action) {
  const button = document.createElement('button');
  button.type = 'button';
  if (name) button.textContent = name;
  button.addEventListener('click', action);
  return button;
}

export function makeColourButton({ en, hex }, action) {
  const button = makeButton('', () => action(hex));
  const swatch = document.createElement('span');
  const name = document.createElement('span');
  swatch.style.background = hex;
  name.textContent = en;
  button.dataset.colour = hex;
  button.append(swatch, name);
  return button;
}

export function pressOnly(buttons, isPressed) {
  for (const button of buttons) button.setAttribute('aria-pressed', String(isPressed(button)));
}

export function showMessage(text) {
  find('message').querySelector('p').textContent = text;
  find('message').hidden = false;
}

// Gives a canvas one pixel for each pixel of the screen. Returns its size before and now, or null if it is not showing.
export function fitCanvas(canvas) {
  const { clientWidth: width, clientHeight: height } = canvas;
  if (!width) return null;
  const before = { width: canvas.width / devicePixelRatio, height: canvas.height / devicePixelRatio };
  canvas.width = Math.round(width * devicePixelRatio);
  canvas.height = Math.round(height * devicePixelRatio);
  return { before, width, height };
}

export function fillWords() {
  for (const element of document.querySelectorAll('[data-word]')) element.textContent = WORDS[element.dataset.word];
  for (const element of document.querySelectorAll('[data-label]')) element.setAttribute('aria-label', WORDS[element.dataset.label]);
}
