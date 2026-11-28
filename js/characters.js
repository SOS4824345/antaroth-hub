export function configureCharacterPanel(panel, dialog) {
  const name = panel.querySelector('#character-name');
  const characterClass = panel.querySelector('#character-class');
  const openButton = panel.querySelector('#open-sheet');
  const sheetName = dialog.querySelector('#sheet-name');
  let selected;

  openButton.addEventListener('click', () => {
    if (selected.sheetUrl) {
      window.location.assign(selected.sheetUrl);
      return;
    }
    dialog.dataset.theme = selected.theme;
    sheetName.textContent = selected.name;
    dialog.showModal();
  });

  return (character) => {
    if (selected === character) return;
    selected = character;
    document.body.dataset.theme = character.theme;
    name.textContent = character.name;
    characterClass.textContent = character.className ?? 'Classe não informada';
    openButton.setAttribute('aria-label', `Abrir ficha de ${character.name}`);
    if (character.sheetUrl) openButton.removeAttribute('aria-haspopup');
    else openButton.setAttribute('aria-haspopup', 'dialog');

    panel.hidden = false;
  };
}
