import { getPreference, setPreference } from './storage.js';

const motionPreference = 'reduceMotion';

function applyMotion(reduced) {
  document.documentElement.dataset.motion = reduced ? 'reduced' : 'default';
}

export async function configureMotion(input, status) {
  try {
    input.checked = (await getPreference(motionPreference)) === true;
    applyMotion(input.checked);
  } catch {
    status.textContent = 'Armazenamento local indisponível. A preferência pode ser usada nesta página.';
  }

  let pendingSave = Promise.resolve();
  input.addEventListener('change', () => {
    applyMotion(input.checked);
    status.textContent = '';

    // Mantém as gravações na ordem das mudanças, mesmo se houver cliques rápidos.
    const reduced = input.checked;
    pendingSave = pendingSave.then(async () => {
      try {
        await setPreference(motionPreference, reduced);
        status.textContent = 'Preferência salva neste navegador.';
      } catch {
        status.textContent = 'Preferência aplicada nesta página. O navegador não pôde salvá-la.';
      }
    });
  });
  input.disabled = false;
}
