const svgNamespace = 'http://www.w3.org/2000/svg';
const labelRadius = 250;
// Metade do viewBox. As coordenadas SVG e a camada HTML compartilham o mesmo centro.
const extent = 380;

export function polar(radius, degrees) {
  const radians = degrees * Math.PI / 180;
  return [radius * Math.sin(radians), -radius * Math.cos(radians)];
}

function sectorPath(center, step) {
  const edge = step / 2 - 1.25;
  const left = center - edge;
  const right = center + edge;
  return `M ${polar(295, left)} A 295,295 0 0 1 ${polar(295, right)}
    L ${polar(204, right)} A 204,204 0 0 0 ${polar(204, left)} Z`;
}

export function buildWheelArt(wheel, characters, step) {
  const rotor = wheel.querySelector('#wheel-rotor');
  const sectors = wheel.querySelector('#wheel-sectors');
  const labels = wheel.querySelector('#wheel-labels');
  const steps = characters.length * 12;
  const ticks = Array.from({ length: steps }, (_, index) => {
    const bearing = index * 360 / steps;
    const length = index % 6 === 0 ? 9 : index % 2 === 0 ? 5 : 3;
    return `M ${polar(307, bearing)} L ${polar(307 - length, bearing)}`;
  });
  wheel.querySelector('#wheel-ticks').setAttribute('d', ticks.join(' '));

  const marks = characters.map((character, index) => {
    const bearing = index * step;
    const path = document.createElementNS(svgNamespace, 'path');
    path.classList.add('wheel-sector');
    path.dataset.index = index;
    path.setAttribute('d', sectorPath(bearing, step));
    sectors.append(path);

    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'wheel-label';
    label.dataset.index = index;
    label.setAttribute('role', 'radio');
    label.textContent = character.name;
    labels.append(label);

    return { bearing, path, label };
  });

  function draw(angle) {
    rotor.setAttribute('transform', `rotate(${angle})`);
    for (const { bearing, label } of marks) {
      const [x, y] = polar(labelRadius, angle + bearing);
      label.style.left = `${50 + x * 50 / extent}%`;
      label.style.top = `${50 + y * 50 / extent}%`;
    }
  }

  function markSelection(selected) {
    marks.forEach(({ path, label }, index) => {
      const active = index === selected;
      path.classList.toggle('is-selected', active);
      label.setAttribute('aria-checked', String(active));
      label.tabIndex = active ? 0 : -1;
    });
  }

  return { draw, markSelection, labels: marks.map(({ label }) => label) };
}
