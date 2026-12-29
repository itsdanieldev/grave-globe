import { h } from './card'

interface Turn { /** 오른쪽·위로 얼마나 돌릴지 (도) */ by(right: number, up: number): void; reset(): void; name: string }

const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>'
const SPEED = 62

/** 누르고 있는 동안 각도가 바뀌는 둥근 조절판. 지도와 무덤 장면이 함께 쓴다. */
export function dial({ by, reset, name }: Turn) {
  const middle = h('button', { type: 'button', className: 'middle', title: '처음 각도로', ariaLabel: '처음 각도로', onclick: reset }, h('i', {}))
  const arrow = (side: string, label: string, right: number, up: number) => {
    const b = h('button', { type: 'button', className: side, title: label, ariaLabel: label })
    b.innerHTML = ARROW
    let held = 0, last = 0
    // 짧게 누르면 조금만, 길게 누르면 계속 돈다. 화면이 느려도 누른 시간만큼 돌린다.
    const turn = (now: number) => { if (now <= last) return; const d = (Math.min(now - last, 1500) / 1000) * SPEED; last = now; by(right * d, up * d) }
    const stop = () => { if (!held) return; cancelAnimationFrame(held); held = 0; turn(performance.now()) }
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return
      b.setPointerCapture(e.pointerId)
      stop()
      last = performance.now() + 160
      by(right * 3, up * 3)
      const run = (now: number) => { turn(now); held = requestAnimationFrame(run) }
      held = requestAnimationFrame(run)
    })
    for (const e of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) b.addEventListener(e, stop)
    b.addEventListener('contextmenu', (e) => e.preventDefault())
    b.addEventListener('click', (e) => { if (e.detail === 0) by(right * 12, up * 12) })
    return b
  }
  const el = h('div', { className: 'dial', role: 'group', ariaLabel: name },
    arrow('up', '위에서 보기', 0, 1), arrow('left', '왼쪽으로 돌기', -1, 0), middle, arrow('right', '오른쪽으로 돌기', 1, 0), arrow('down', '낮게 보기', 0, -1))
  return { el, /** 가운데 바늘이 정면을 가리키게 한다. */ point(deg: number) { middle.style.setProperty('--turn', `${deg}deg`) } }
}
