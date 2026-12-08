// Planos ópticos e marcas de aferição abstratas. Os selos pertencem ao HTML.
const panes = [
  {
    points: [[-.10,.77],[.27,.12],[.67,.25],[.42,.83]],
    light: [[.27,.12],[.67,.25]], ink: '#d8c2f2',
  },
  {
    points: [[.44,.25],[.76,.015],[1.04,.53],[.72,.71]],
    light: [[.76,.015],[1.04,.53]], ink: '#ded7f6',
  },
  {
    points: [[.10,.59],[.62,.36],[.86,.84],[.39,1.03]],
    light: [[.10,.59],[.62,.36]], ink: '#b5a6dc',
  },
  {
    points: [[.60,.54],[.93,.15],[1.08,.73],[.91,.93]],
    light: [[.60,.54],[.93,.15]], ink: '#efcdb6',
  },
];

const fog = [
  [.26, .59, .39, .27, -.24, '#8273b453', '#7367a526'],
  [.54, .47, .47, .28, -.27, '#b0a2d34f', '#7866a424'],
  [.77, .31, .29, .28, -.43, '#b9afd84e', '#897aae19'],
  [.55, .84, .38, .17, -.11, '#8d68b43d', '#5b418a19'],
];

const noEffect = () => {};
const rest = { x: .52, y: .44 };
const keys = node => node.dataset.observe || node.dataset.character;

export function createEsotericField(canvas, space, nodes) {
  let paint;
  try {
    paint = canvas.getContext('2d');
  } catch {
    return noEffect;
  }
  if (!paint) return noEffect;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const gaze = { ...rest };
  const pointer = { ...rest, present: false };
  let width = 1;
  let height = 1;
  let anchors = new Map();
  let active = 'eblis';
  let crystal = '#df9b8e';
  let frame = 0;
  let lastFrame;
  let elapsed = 0;
  let response = 1;

  function locate() {
    const bounds = canvas.getBoundingClientRect();
    width = Math.max(1, bounds.width);
    height = Math.max(1, bounds.height);
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.ceil(width * density);
    canvas.height = Math.ceil(height * density);
    paint.setTransform(density, 0, 0, density, 0, 0);
    anchors = new Map(nodes.map(node => {
      const orb = node.firstElementChild.getBoundingClientRect();
      return [keys(node), {
        x: orb.left - bounds.left + orb.width / 2,
        y: orb.top - bounds.top + orb.height / 2,
        radius: orb.width / 2,
        ready: node.hasAttribute('data-observe'),
      }];
    }));
    draw();
  }

  function mist(dx, dy) {
    fog.forEach(([x,y,rx,ry,tilt,center,mid], index) => {
      const drift = Math.sin(elapsed * .15 + index * 1.6);
      paint.save();
      paint.translate(x * width + dx * .53 + drift * 10, y * height + dy * .65 + drift * 5);
      paint.rotate(tilt);
      paint.scale(Math.max(1, rx * width), Math.max(1, ry * height));
      const vapor = paint.createRadialGradient(0, .05, 0, 0, 0, 1);
      vapor.addColorStop(0, center);
      vapor.addColorStop(.59, mid);
      vapor.addColorStop(1, '#ac9bd000');
      paint.fillStyle = vapor;
      paint.fillRect(-1, -1, 2, 2);
      paint.restore();
    });
  }

  function facets(dx, dy) {
    for (const [index, pane] of panes.entries()) {
      const shimmer = .81 + .19 * Math.sin(elapsed * .51 + index * 1.45);
      const offsetX = dx * (.32 + index * .13);
      const offsetY = dy * (.22 + index * .12);
      const point = ([x,y]) => [x * width + offsetX, y * height + offsetY];
      const [start, end] = pane.light.map(point);
      const gradient = paint.createLinearGradient(...start, end[0], end[1] + height * .37);
      gradient.addColorStop(0, pane.ink + '1b');
      gradient.addColorStop(.18, pane.ink + '21');
      gradient.addColorStop(.46, pane.ink + '0a');
      gradient.addColorStop(.82, pane.ink + '00');
      gradient.addColorStop(1, pane.ink + '04');
      paint.globalAlpha = shimmer;
      paint.beginPath();
      pane.points.forEach((location, vertex) => {
        if (vertex === 0) paint.moveTo(...point(location));
        else paint.lineTo(...point(location));
      });
      paint.closePath();
      paint.fillStyle = gradient;
      paint.fill();

      // One lit bevel per plane, fading into the dark at both ends.
      const bevel = paint.createLinearGradient(...start, ...end);
      bevel.addColorStop(0, pane.ink + '00');
      bevel.addColorStop(.38, pane.ink + '5a');
      bevel.addColorStop(.57, pane.ink + '2a');
      bevel.addColorStop(1, pane.ink + '00');
      paint.beginPath();
      paint.moveTo(...start);
      paint.lineTo(...end);
      paint.lineWidth = 1;
      paint.strokeStyle = bevel;
      paint.stroke();
    }
    paint.globalAlpha = 1;
  }

  function calibrate(source) {
    const { x, y, radius } = source;
    const burst = (1 - response) ** 2;

    // Straight sightlines make selection visible without covering any seal.
    for (const [id, anchor] of anchors) {
      if (id === active || !anchor.ready) continue;
      const distance = Math.hypot(anchor.x - x, anchor.y - y);
      if (distance <= radius + anchor.radius + 7) continue;
      const alongX = (anchor.x - x) / distance;
      const alongY = (anchor.y - y) / distance;
      const start = [x + radius * alongX, y + radius * alongY];
      const end = [anchor.x - anchor.radius * alongX, anchor.y - anchor.radius * alongY];
      const sight = paint.createLinearGradient(...start, ...end);
      sight.addColorStop(0, crystal + '65');
      sight.addColorStop(.55, '#d3c4ed49');
      sight.addColorStop(1, '#b8adce0b');
      paint.beginPath();
      paint.moveTo(...start);
      paint.lineTo(...end);
      paint.lineWidth = .8;
      paint.strokeStyle = sight;
      paint.stroke();
    }

    const span = radius * 1.22;
    paint.save();
    paint.translate(x, y);
    paint.rotate(-.21);
    paint.strokeStyle = '#dacde37a';
    paint.lineWidth = .75;
    for (const start of [-.76, 2.29]) {
      paint.beginPath();
      paint.arc(0, 0, span, start, start + 1.64);
      paint.stroke();
    }
    paint.strokeStyle = '#d7c9ec40';
    for (let index = 0; index < 12; index++) {
      const point = index * Math.PI / 6;
      const markX = Math.cos(point);
      const markY = Math.sin(point);
      const inner = span + 3;
      const outer = inner + (index % 3 === 0 ? 7 : 3);
      paint.beginPath();
      paint.moveTo(markX * inner, markY * inner);
      paint.lineTo(markX * outer, markY * outer);
      paint.stroke();
    }
    if (burst > 0) {
      paint.globalAlpha = burst * .65;
      paint.strokeStyle = crystal;
      paint.beginPath();
      paint.ellipse(0, 0, span + response * radius * .76, span + response * radius * .42, .13, -.45, 3.85);
      paint.stroke();
    }
    paint.restore();
  }

  function draw() {
    const dx = (gaze.x - rest.x) * 52;
    const dy = (gaze.y - rest.y) * 38;
    paint.clearRect(0, 0, width, height);
    mist(dx, dy);
    facets(dx, dy);
    const source = anchors.get(active);
    if (source) calibrate(source);
  }

  function run(timestamp) {
    frame = 0;
    if (document.hidden || motion.matches) return;
    const interval = lastFrame === undefined ? 32 : timestamp - lastFrame;
    if (interval >= 30) {
      lastFrame = timestamp;
      const step = Math.min(interval, 65) / 1000;
      elapsed += step;
      response = Math.min(1, response + step / .72);
      const target = pointer.present ? pointer : rest;
      const ease = 1 - Math.exp(-step * 3.1);
      gaze.x += (target.x - gaze.x) * ease;
      gaze.y += (target.y - gaze.y) * ease;
      draw();
    }
    resume();
  }

  function resume() {
    if (!frame && !document.hidden && !motion.matches) frame = requestAnimationFrame(run);
  }

  function regulate() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastFrame = undefined;
    if (document.hidden) return;
    if (motion.matches) {
      Object.assign(gaze, rest);
      elapsed = 0;
      response = 1;
      locate();
    } else {
      resume();
    }
  }

  space.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || motion.matches) return;
    const bounds = canvas.getBoundingClientRect();
    pointer.x = (event.clientX - bounds.left) / width;
    pointer.y = (event.clientY - bounds.top) / height;
    pointer.present = true;
  }, { passive: true });
  space.addEventListener('pointerleave', () => { pointer.present = false; });
  document.addEventListener('visibilitychange', regulate);
  motion.addEventListener('change', regulate);
  if (typeof ResizeObserver === 'function') new ResizeObserver(locate).observe(space);
  else addEventListener('resize', locate);
  locate();
  resume();

  return (character, initial) => {
    active = character.id;
    const node = nodes.find(item => keys(item) === active);
    if (node) crystal = getComputedStyle(node).getPropertyValue('--accent').trim() || crystal;
    response = initial || motion.matches ? 1 : 0;
    locate();
  };
}
