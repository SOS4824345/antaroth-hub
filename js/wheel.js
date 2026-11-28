import { buildWheelArt } from './wheel-art.js';

const modulo = (value, period) => ((value % period) + period) % period;
const shortestTurn = (degrees) => modulo(degrees + 180, 360) - 180;

export function configureWheel(wheel, characters, onSelection) {
  const step = 360 / characters.length;
  const art = buildWheelArt(wheel, characters, step);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const reducedMotion = () => motion.matches || document.documentElement.dataset.motion === 'reduced';

  let angle = 0;
  let selected = 0;
  let frame = 0;
  let gesture = null;
  let suppressClick = false;

  function draw(value) {
    angle = value;
    art.draw(value);
  }

  function select(index, target) {
    cancelAnimationFrame(frame);
    selected = modulo(index, characters.length);
    art.markSelection(selected);
    onSelection(characters[selected]);

    const start = angle;
    const offset = target - start;
    if (reducedMotion() || Math.abs(offset) < .1) {
      draw(target % 360);
      return;
    }

    const duration = Math.min(440, 210 + Math.abs(offset) * 1.1);
    let started;

    function animate(now) {
      started ??= now;
      const progress = (now - started) / duration;
      if (reducedMotion() || progress >= 1) {
        draw(target % 360);
      } else {
        draw(start + offset * (1 - (1 - progress) ** 3));
        frame = requestAnimationFrame(animate);
      }
    }

    frame = requestAnimationFrame(animate);
  }

  function selectIndex(index, direction = 0) {
    const delta = -index * step - angle;
    const offset = direction === 0 ? shortestTurn(delta) : direction * modulo(delta * direction, 360);
    const target = angle + offset;
    select(index, target);
  }

  function bearing(event, pointer) {
    const x = event.clientX - pointer.centerX;
    const y = event.clientY - pointer.centerY;
    if (Math.hypot(x, y) < pointer.deadZone) return null;
    return Math.atan2(y, x) * 180 / Math.PI;
  }

  wheel.addEventListener('pointerdown', (event) => {
    if (gesture || !event.isPrimary || event.button !== 0) return;

    const rect = wheel.getBoundingClientRect();
    suppressClick = false;
    gesture = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      targetIndex: event.target.closest('[data-index]')?.dataset.index,
      centerX: rect.left + rect.width / 2,
      centerY: rect.top + rect.height / 2,
      deadZone: rect.width * .11,
      time: event.timeStamp,
      velocity: 0,
      moved: false,
    };
    gesture.bearing = bearing(event, gesture);
  });

  wheel.addEventListener('pointermove', (event) => {
    if (gesture?.id !== event.pointerId) return;
    const nextBearing = bearing(event, gesture);

    if (!gesture.moved) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 7) return;
      cancelAnimationFrame(frame);
      wheel.setPointerCapture(event.pointerId);
      wheel.classList.add('is-dragging');
      gesture.moved = true;
    }

    if (nextBearing !== null && gesture.bearing !== null) {
      const turn = shortestTurn(nextBearing - gesture.bearing);
      const elapsed = Math.max(8, event.timeStamp - gesture.time);
      gesture.velocity = gesture.velocity * .42 + turn / elapsed * .58;
      draw(angle + turn);
    } else {
      gesture.velocity = 0;
    }

    gesture.bearing = nextBearing;
    gesture.time = event.timeStamp;
  });

  function endGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    const pointer = gesture;
    gesture = null;
    if (!pointer.moved) {
      // Em sequências rápidas após um arraste, o navegador pode omitir o
      // click sintetizado. O fim de um toque sem deslocamento ainda seleciona.
      if (event.type === 'pointerup' && event.pointerType === 'touch' && pointer.targetIndex != null) {
        suppressClick = true;
        selectIndex(Number(pointer.targetIndex));
        art.labels[selected].focus({ preventScroll: true });
      }
      return;
    }

    wheel.classList.remove('is-dragging');
    suppressClick = true;
    const canCoast = event.type === 'pointerup' && !reducedMotion() && event.timeStamp - pointer.time < 90;
    const coast = canCoast ? Math.max(-47, Math.min(47, pointer.velocity * 130)) : 0;
    const slot = Math.round((angle + coast) / step);
    const keepFocus = wheel.contains(document.activeElement);
    select(-slot, slot * step);
    if (keepFocus) art.labels[selected].focus({ preventScroll: true });
  }

  wheel.addEventListener('pointerup', endGesture);
  wheel.addEventListener('pointercancel', endGesture);
  wheel.addEventListener('lostpointercapture', (event) => {
    // No toque, o setor pode ceder a captura implícita quando a roda assume o arraste.
    if (event.target === wheel) endGesture(event);
  });
  wheel.addEventListener('pointerleave', (event) => {
    if (!gesture?.moved) endGesture(event);
  });

  wheel.addEventListener('click', (event) => {
    if (suppressClick && event.detail > 0) return;
    const target = event.target.closest('[data-index]');
    if (!target) return;
    selectIndex(Number(target.dataset.index));
    art.labels[selected].focus({ preventScroll: true });
  });

  wheel.addEventListener('keydown', (event) => {
    if (gesture?.moved || !event.target.matches('.wheel-label')) return;

    let next;
    let direction = 0;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        next = selected - 1;
        direction = 1;
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        next = selected + 1;
        direction = -1;
        break;
      case 'Home': next = 0; break;
      case 'End': next = characters.length - 1; break;
      default: return;
    }

    event.preventDefault();
    selectIndex(next, direction);
    art.labels[selected].focus({ preventScroll: true });
  });

  select(0, 0);
}
