// The name at the foot of the page. The o is the dial, and the four letters around it are the four messages:
// a filled letter goes out on its own, an outlined one waits. Whatever the setting, "yu" stays an outline.
import { LETTERS, LOGO, STOPS } from '../three/geo.js';
import { $, $$ } from './ui.js';
import { dialControl } from './dialcontrol.js';
import { MESSAGES, SETTINGS, goesOut } from './rules.js';
const pc = (x, y) => `left:${((x / 2272) * 100).toFixed(2)}%;top:${(((y + 118) / 1050) * 100).toFixed(2)}%`;
export function bigName(root, { id = 'foot', start = 1 } = {}) {
  const R = LOGO.R, spot = (a) => [LOGO.cx + Math.sin((a * Math.PI) / 180) * R * 1.48, LOGO.cy - Math.cos((a * Math.PI) / 180) * R * 1.48];
  $('.bn', root).innerHTML = `<svg viewBox="0 -118 2272 1050" role="img" aria-label="Folyu">${['F', 'l', 'y', 'u'].map((k) => `<g class="bl" data-l="${k}"><path class="bo" d="${LETTERS[k]}"/><path class="bf" d="${LETTERS[k]}"/></g>`).join('')}<circle class="bk" cx="${LOGO.cx}" cy="${LOGO.cy}" r="${R}"/><g transform="translate(${LOGO.cx} ${LOGO.cy})"><rect class="bp" x="-26" y="-210" width="52" height="186" rx="26"/></g>${STOPS.map((a) => { const [x, y] = spot(a); return `<circle class="bs" cx="${x}" cy="${y}" r="30"/>`; }).join('')}</svg>
    <div class="grab" aria-hidden="true" style="left:${((LOGO.cx - R) / 2272) * 100}%;top:${((LOGO.cy + 118 - R) / 1050) * 100}%;width:${((2 * R) / 2272) * 100}%;height:${((2 * R) / 1050) * 100}%"></div>
    <fieldset class="setting"><legend class="sr">Turn the dial in the name</legend>${SETTINGS.map((s, i) => { const [x, y] = spot(STOPS[i]); return `<label class="lb l${i}" style="${pc(x, y)}"><input class="sr" type="radio" name="${id}" value="${i}"${i === start ? ' checked' : ''}><span>${s.name}</span></label>`; }).join('')}</fieldset>
    <ul class="bm">${[[0, 0], [998, -24], [1147, 200], [1748, 200]].map(([x, y], i) => `<li style="${pc(x, y)}"><b style="font-weight:${MESSAGES[i].wght}">${MESSAGES[i].name}</b><span></span></li>`).join('')}</ul>`;
  const box = $('.bn', root), p = $('.bp', root), tags = $$('.bm span', root), L = $$('.bl', root), S = $$('.bs', root), say = $('.bn-say', root);
  return dialControl({
    value: start, grab: $('.grab', box), radios: $$('input', box), arrows: $$('.arrow[data-turn]', root),
    toDesk: (x, y) => { const k = box.clientWidth / 2272; return [x / k - LOGO.cx, LOGO.cy + 118 - y / k]; },
    onTurn: (a) => { p.setAttribute('transform', `rotate(${a.toFixed(2)})`); },
    onChange: (i) => { MESSAGES.forEach((m, k) => { const go = goesOut(m, i); L[k].classList.toggle('on', go); tags[k].textContent = !go ? 'waits for you' : i === 1 ? 'goes out after three approvals' : 'goes out on its own'; }); S.forEach((s, k) => s.classList.toggle('on', k === i)); if (say) say.innerHTML = `<b>${SETTINGS[i].name}</b> <span>${SETTINGS[i].line}</span>`; },
  });
}
