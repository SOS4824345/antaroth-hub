const extraSpaces = 2;
const physicalAttributes = ['FOR', 'AGI', 'VIG'];

export function inventoryLoad(capacity, used, normalSpeed) {
  const maximum = capacity === null ? null : capacity + extraSpaces;
  const overloaded = capacity !== null && used > capacity;
  const excess = maximum === null ? 0 : Math.max(0, used - maximum);
  const extraAvailable = maximum === null ? null : Math.max(0, Math.min(extraSpaces, maximum - used));
  const effectiveSpeed = overloaded && normalSpeed !== null ? normalSpeed / 2 : normalSpeed;
  return { capacity, used, maximum, extraAvailable, excess, overloaded, effectiveSpeed };
}

export function mayIncreaseLoad(beforeUsed, load) {
  return load.used <= beforeUsed || (load.maximum !== null && load.excess === 0);
}

export function hasLoadDisadvantage(load, ...attributes) {
  return load.overloaded && attributes.some(attribute => physicalAttributes.includes(attribute));
}

export function formatMovement(speed) {
  return speed === null ? '—' : String(speed).replace('.', ',') + ' m';
}

export function inventoryLoadLabel({ capacity, used, extraAvailable }) {
  const occupied = used + (used === 1 ? ' espaço ocupado' : ' espaços ocupados');
  if (capacity === null) return occupied + ' · capacidade normal a informar · até +' + extraSpaces + ' por sobrecarga';
  return occupied + ' · capacidade normal ' + capacity + ' · até +' + extraSpaces + ' por sobrecarga (' +
    extraAvailable + (extraAvailable === 1 ? ' livre)' : ' livres)');
}

export function inventoryLoadNotice({ overloaded, effectiveSpeed, excess }) {
  if (!overloaded) return '';
  const movement = effectiveSpeed === null ? '' : ' (' + formatMovement(effectiveSpeed) + ')';
  const overLimit = excess ? ' Acima do limite máximo em ' + excess + (excess === 1 ? ' espaço.' : ' espaços.') : '';
  return 'Sobrecarga · Deslocamento −50%' + movement + ' · Desvantagem em FOR, AGI e VIG.' + overLimit;
}
