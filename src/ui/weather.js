/* Bảng chọn thời tiết: Tự động / Quang đãng / Nhiều mây / Mưa / Giông / Sương sớm / Sau mưa (icon Tabler, MIT) */
import sun from '@tabler/icons/outline/sun.svg?raw';
import cloud from '@tabler/icons/outline/cloud.svg?raw';
import cloudRain from '@tabler/icons/outline/cloud-rain.svg?raw';
import cloudStorm from '@tabler/icons/outline/cloud-storm.svg?raw';
import mist from '@tabler/icons/outline/mist.svg?raw';
import rainbow from '@tabler/icons/outline/rainbow.svg?raw';
import wand from '@tabler/icons/outline/wand.svg?raw';

const RAW = { auto: wand, clear: sun, cloudy: cloud, rain: cloudRain, storm: cloudStorm, mist, after: rainbow };
const HEAD = '<svg xmlns="http://www.w3.org/2000/svg" class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
const ic = (k) =>
  RAW[k]
    .replace(/<svg[^>]*>/, HEAD)
    .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none" \/>/, '')
    .replace(/\s*\n\s*/g, '');
const NAME = { auto: 'Tự động', clear: 'Quang đãng', cloudy: 'Nhiều mây', rain: 'Mưa', storm: 'Giông', mist: 'Sương sớm', after: 'Sau mưa' };
const DESC = {
  auto: 'Đổi theo giờ trong ngày, cùng ngày cùng thời tiết',
  clear: 'Nắng, mây thưa',
  cloudy: 'Mây dày, ánh sáng dịu',
  rain: 'Mưa rơi, đường ướt, vũng nước',
  storm: 'Mưa to, sấm chớp, gió mạnh, sóng lớn',
  mist: 'Sương thấp ôm thung lũng, tan khi nắng lên',
  after: 'Cầu vồng đối diện mặt trời, đất còn ướt',
};
const ORDER = ['auto', 'clear', 'cloudy', 'rain', 'storm', 'mist', 'after'];

export function initWeatherUI({ store }) {
  const btn = document.getElementById('bWx'),
    pop = document.getElementById('wxPop');
  let wx = null,
    mode = ORDER.includes(store.get('sunset.wx', 'auto')) ? store.get('sunset.wx', 'auto') : 'auto';
  const q = new URLSearchParams(location.search).get('wx');
  if (ORDER.includes(q)) mode = q;
  let shown = '';
  function render() {
    const st = wx ? wx.state : 'clear',
      key = mode + st;
    if (key != shown) {
      shown = key;
      btn.innerHTML = ic(mode == 'auto' ? st : mode) + `<span>${mode == 'auto' ? 'Tự động · ' + NAME[st] : NAME[mode]}</span>`;
    }
    if (pop.hidden) return;
    pop.innerHTML =
      `<div class="qh">${ic(st)}<b>Thời tiết</b><small class="wxnow">Hiện tại: ${NAME[st]}</small></div><div class="wxg">` +
      ORDER.map((k) => `<button class="wxo${mode == k ? ' on' : ''}" role="menuitemradio" aria-checked="${mode == k}" data-v="${k}" title="${DESC[k]}">${ic(k)}<b>${NAME[k]}</b><small>${DESC[k]}</small></button>`).join('') +
      '</div><div class="wxhint">Chuyển đổi mượt trong khoảng 30–60 giây.</div>';
  }
  function open(v) {
    pop.hidden = !v;
    btn.setAttribute('aria-expanded', v);
    if (v) {
      shown = '';
      render();
      const f = pop.querySelector('.wxo.on') || pop.querySelector('.wxo');
      f && f.focus();
    }
  }
  btn.onclick = (e) => {
    e.stopPropagation();
    open(pop.hidden);
  };
  pop.onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest('.wxo');
    if (!b) return;
    mode = b.dataset.v;
    store.set('sunset.wx', mode);
    if (wx) wx.set(mode);
    shown = '';
    render();
  };
  pop.onkeydown = (e) => {
    if (e.key == 'Escape') {
      open(false);
      btn.focus();
    }
    const all = [...pop.querySelectorAll('.wxo')],
      i = all.indexOf(document.activeElement),
      d = { ArrowRight: 1, ArrowDown: 2, ArrowLeft: -1, ArrowUp: -2 }[e.key];
    if (d && i >= 0) {
      e.preventDefault();
      all[(i + d + all.length) % all.length].focus();
    }
  };
  document.addEventListener('click', () => pop.hidden || open(false));
  render();
  let tick = 0;
  return {
    /** gắn hệ thời tiết của cảnh (khi cảnh 3D sẵn sàng); ?wx=... vào thẳng trạng thái (không chuyển dần) */
    attach(w) {
      wx = w;
      wx.set(mode, { instant: true });
      render();
    },
    /** gọi mỗi khung hình: cập nhật nhãn khi Tự động đổi trạng thái */
    frame() {
      if (wx && ++tick % 30 == 0) render();
    },
  };
}
