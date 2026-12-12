const sources = [
  'js/eblis-offline.js', 'js/eblis-page.js', 'js/eblis-dom.js', 'js/eblis-import.js',
  'js/eblis-rules.js', 'js/eblis-combat.js', 'js/eblis-liturgy.js', 'js/eblis-records.js',
  'js/eblis-mobile.js', 'js/sheet-format.js', 'js/sheet-inventory.js', 'data/characters.js',
];
const stylesheets = ['css/themes.css', 'css/character-symbol.css', 'css/eblis.css'];
const assets = {
  '../assets/fonts/cormorant-garamond-latin.woff2': ['assets/fonts/cormorant-garamond-latin.woff2', 'font/woff2'],
  '../assets/art/fibra.webp': ['assets/art/fibra.webp', 'image/webp'],
};

async function localFile(root, path, type = 'text') {
  const result = await fetch(new URL(path, root));
  if (!result.ok) throw new Error('Não foi possível incorporar um recurso da ficha. Tente exportar novamente.');
  return result[type]();
}

function dataURL(bytes, type = 'text/javascript') {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
  }
  return 'data:' + type + ';base64,' + btoa(binary);
}

async function offlineModules(root, sources, entry) {
  const files = new Map(await Promise.all(sources.map(async path => [path, await localFile(root, path)])));
  const encoded = new Map();

  function packageModule(path) {
    if (encoded.has(path)) return encoded.get(path);
    const source = files.get(path);
    if (source == null) throw new Error('O pacote offline contém uma dependência desconhecida.');
    const rewritten = source.replace(/(\bfrom\s+)(['"])(\.[^'"]+)\2/g, (_, prefix, quote, specifier) => {
      const dependency = new URL(specifier, new URL(path, root));
      if (!dependency.href.startsWith(root.href)) throw new Error('Dependência offline fora do projeto.');
      return prefix + quote + packageModule(dependency.href.slice(root.href.length)) + quote;
    });
    const packaged = dataURL(new TextEncoder().encode(rewritten));
    encoded.set(path, packaged);
    return packaged;
  }
  return packageModule(entry);
}

export function buildOfflineHTML(root, snapshot, reducedMotion) {
  return buildCharacterOfflineHTML(root, snapshot, reducedMotion, {
    id: 'eblis', sources, stylesheets, entry: 'js/eblis-offline.js',
  });
}

export async function buildCharacterOfflineHTML(root, snapshot, reducedMotion, { id, sources, stylesheets, entry: entryPath, assetPaths }) {
  const [template, entry, styles, embeddedAssets, fontLicense] = await Promise.all([
    localFile(root, 'fichas/' + id + '.html'),
    offlineModules(root, sources, entryPath),
    Promise.all(stylesheets.map(path => localFile(root, path))),
    Promise.all(Object.entries({ ...assets, ...assetPaths }).map(async ([key, [path, mime]]) =>
      [key, dataURL(new Uint8Array(await localFile(root, path, 'arrayBuffer')), mime)])),
    localFile(root, 'assets/fonts/OFL-Cormorant-Garamond.txt'),
  ]);
  let css = styles.join('\n');
  for (const [key, uri] of embeddedAssets) css = css.replaceAll('url("' + key + '")', 'url("' + uri + '")');
  const document = new DOMParser().parseFromString(template, 'text/html');
  if (reducedMotion) document.documentElement.dataset.motion = 'reduced';
  const style = document.createElement('style');
  style.textContent = css;
  document.querySelectorAll('link[rel="stylesheet"]').forEach(link => link.remove());
  document.head.append(style);
  document.head.append(document.createComment('\n' + fontLicense.replaceAll('-->', '-- >') + '\n'));
  document.querySelector('[data-hub-link]')?.remove();
  document.querySelector('#' + id + '-sync')?.remove();
  document.querySelector('#' + id + '-access')?.remove();
  const script = document.querySelector('script[type="module"]');
  script.src = entry;
  const data = document.createElement('script');
  data.id = 'embedded-data';
  data.type = 'application/json';
  data.textContent = snapshot;
  document.body.append(data);
  return new Blob(['<!doctype html>\n' + document.documentElement.outerHTML], { type: 'text/html' });
}
