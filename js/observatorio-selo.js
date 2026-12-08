export function createSeal(character) {
  const mark = document.createElement('span');
  mark.className = 'character-symbol';
  mark.dataset.theme = character.theme;
  mark.setAttribute('aria-hidden', 'true');
  mark.append(document.createElement('span'));
  return mark;
}
