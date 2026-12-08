import { createEye } from './observatorio-eye.js';

const root = document.documentElement;
const main = document.querySelector('#observatorio');
const canvas = document.querySelector('#eye');
const access = document.querySelector('#access');
const motion = document.querySelector('#motion');
const entryForm = document.querySelector('#watch-entry');
const entryStatus = document.querySelector('#watch-entry-status');
const password = document.querySelector('#watch-password');
const watchEnter = document.querySelector('#watch-enter');
const watchHost = document.querySelector('#watch-host');
let watch;
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
const linkMotion = new URLSearchParams(location.search).get('motion') === 'still';

const fade = (value, from, duration) => Math.min(1, Math.max(0, (value - from) / duration));
const ease = value => value * value * (3 - 2 * value);
const between = (from, to) => from + (to - from) * Math.random();

let eye;
try {
  eye = createEye(canvas);
} catch {
  // A gravura e os links HTML continuam disponíveis.
}

let phase = 'waking';
let paused = false;
let time = 0;
let activeTime = 0;
let frame = 0;
let previousFrame = null;
let nextBlink = between(2800, 4900);
let blinkDuration = 330;
let nextSaccade = 0;
let saccadeX = 0;
let saccadeY = 0;
let gazeX = 0;
let gazeY = 0;
let pupil = .55;
let target;
const still = () => paused || systemMotion.matches || linkMotion || !eye;

function paint(openness = 1, reveal = 1) {
  eye?.draw({ openness, reveal, gazeX, gazeY, pupil });
}

function setPhase(next) {
  phase = next;
  time = 0;
  main.dataset.phase = phase;
  access.inert = phase === 'waking' || phase === 'watch';
  updateMotionControl();
  if (phase === 'watch') {
    stop();
    window.scrollTo(0, 0);
    watch.open();
  }
}

function updateMotionControl() {
  motion.hidden = !eye || systemMotion.matches || linkMotion || phase === 'watch';
  motion.textContent = paused ? 'Retomar animação' : phase === 'waking' ? 'Passar sem animação' : 'Pausar animação';
}

function requestFrame() {
  if (!frame && !document.hidden && !still() && phase !== 'watch') {
    frame = requestAnimationFrame(tick);
  }
}

function stop() {
  cancelAnimationFrame(frame);
  frame = 0;
  previousFrame = null;
}

function follow(dt) {
  if (activeTime > nextSaccade) {
    saccadeX = between(-.038, .038);
    saccadeY = between(-.047, .047);
    nextSaccade = activeTime + between(420, 1700);
  }

  const engagement = target ? fade(target.until - activeTime, 0, 450) : 0;
  const idleX = .16 * Math.sin(activeTime / 2380) + .075 * Math.sin(activeTime / 940);
  const idleY = .12 * Math.sin(activeTime / 1850 + .5);
  const destinationX = engagement ? idleX + (target.x - idleX) * engagement : idleX;
  const destinationY = engagement ? idleY + (target.y - idleY) * engagement : idleY;
  const approach = 1 - Math.exp(-dt / 103);
  gazeX += (destinationX + saccadeX - gazeX) * approach;
  gazeY += (destinationY + saccadeY - gazeY) * approach;

  // A pupila contrai ao fixar um ponto e volta lentamente ao repouso.
  const dilation = .62 - .26 * engagement + .045 * Math.sin(activeTime / 730);
  pupil += (dilation - pupil) * (1 - Math.exp(-dt / 270));
}

function eyelid() {
  if (time < nextBlink) return 1;
  const progress = fade(time, nextBlink, blinkDuration);
  if (progress === 1) {
    nextBlink = time + between(2200, 6700);
    blinkDuration = between(250, 425);
    return 1;
  }
  return 1 - (progress < .37 ? ease(progress / .37) : 1 - ease((progress - .37) / .63));
}

function tick(now) {
  frame = 0;
  if (document.hidden || still()) return;
  const elapsed = previousFrame === null ? 34 : now - previousFrame;
  if (elapsed < 29) {
    requestFrame();
    return;
  }
  previousFrame = now;
  const dt = Math.min(elapsed, 65);
  time += dt;
  activeTime += dt;
  if (phase === 'waking') {
    const open = ease(fade(time, 520, 1000));
    follow(dt);
    paint(open, ease(fade(time, 70, 570)));
    if (time >= 1630) setPhase('ready');
  } else if (phase === 'closing') {
    paint(1 - ease(fade(time, 0, 565)), 1 - ease(fade(time, 325, 340)));
    if (time >= 700) setPhase('watch');
  } else {
    follow(dt);
    paint(eyelid());
  }
  requestFrame();
}

function applyMotion() {
  root.dataset.motion = still() ? 'still' : 'full';
  if (still()) {
    stop();
    if (phase === 'waking') setPhase('ready');
    if (phase === 'closing') setPhase('watch');
    gazeX = 0;
    gazeY = 0;
    paint();
  } else {
    requestFrame();
  }
  updateMotionControl();
}

function point(event) {
  if (phase === 'watch' || still()) return;
  const bounds = canvas.getBoundingClientRect();
  const range = (value, center, radius) => Math.max(-.95, Math.min(.95, (value - center) / radius));
  target = {
    x: range(event.clientX, bounds.left + bounds.width / 2, Math.max(1, bounds.width * .45)),
    y: range(event.clientY, bounds.top + bounds.height / 2, Math.max(1, bounds.height * .66)),
    until: event.pointerType === 'touch' ? activeTime + 1450 : Infinity,
  };
}

function enter() {
  if (['closing', 'watch'].includes(phase)) return;
  if (still()) setPhase('watch');
  else setPhase('closing');
}

motion.addEventListener('click', () => {
  paused = !paused;
  applyMotion();
  if (paused) watchEnter.focus({ preventScroll: true });
});
entryForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!watch || watchEnter.disabled || !password.value) return;
  watchEnter.disabled = true;
  setEntryStatus('Verificando acesso…');
  try {
    if (await watch.authenticate(password.value)) {
      password.value = '';
      setEntryStatus('');
      enter();
    }
  } catch (error) {
    password.value = '';
    setEntryStatus([400, 401, 403].includes(error.status)
      ? 'Senha incorreta ou conta sem autorização.'
      : 'O acesso não pôde ser verificado. Tente novamente.');
    password.focus();
  } finally {
    watchEnter.disabled = false;
  }
});

function setEntryStatus(message) {
  entryStatus.textContent = message;
  entryStatus.hidden = !message;
}

function lockWatch(message) {
  password.value = '';
  setEntryStatus(message);
  setPhase('ready');
  eye?.resize();
  applyMotion();
  password.focus({ preventScroll: true });
}

if (eye) {
  canvas.hidden = false;
  const resize = () => {
    if (document.hidden || phase === 'watch') return;
    eye.resize();
    if (still()) paint();
    else requestFrame();
  };
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', point, { passive: true });
  window.addEventListener('pointerdown', point, { passive: true });
  document.documentElement.addEventListener('pointerleave', event => {
    if (target && event.pointerType !== 'touch') target.until = activeTime + 450;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else resize();
  });
  systemMotion.addEventListener('change', applyMotion);
  resize();
}
setPhase(phase);
applyMotion();

import('./observatorio-vigilancia.js')
  .then(module => module.prepareWatch(watchHost, lockWatch))
  .then(session => {
    watch = session;
    watchEnter.disabled = !watch;
    if (!watch) setEntryStatus('O acesso ao Observatório está indisponível.');
  })
  .catch(() => setEntryStatus('A Câmara de Observação está indisponível.'));
