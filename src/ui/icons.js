/* Icon Tabler (npm @tabler/icons, MIT) nhúng SVG nội tuyến — chỉ các file được import mới vào bundle */
import sunrise from '@tabler/icons/outline/sunrise.svg?raw';
import sunset from '@tabler/icons/outline/sunset.svg?raw';
import playerPlay from '@tabler/icons/outline/player-play.svg?raw';
import playerPause from '@tabler/icons/outline/player-pause.svg?raw';
import orbit from '@tabler/icons/outline/orbit.svg?raw';
import compass from '@tabler/icons/outline/compass.svg?raw';
import adjustmentsHorizontal from '@tabler/icons/outline/adjustments-horizontal.svg?raw';
import chartLine from '@tabler/icons/outline/chart-line.svg?raw';
import chevronDown from '@tabler/icons/outline/chevron-down.svg?raw';
import chevronUp from '@tabler/icons/outline/chevron-up.svg?raw';
import link from '@tabler/icons/outline/link.svg?raw';
import x from '@tabler/icons/outline/x.svg?raw';
import mapPin from '@tabler/icons/outline/map-pin.svg?raw';
import clock from '@tabler/icons/outline/clock.svg?raw';
import history from '@tabler/icons/outline/history.svg?raw';
import calendarEvent from '@tabler/icons/outline/calendar-event.svg?raw';
import gitCompare from '@tabler/icons/outline/git-compare.svg?raw';
import volume from '@tabler/icons/outline/volume.svg?raw';
import volumeOff from '@tabler/icons/outline/volume-off.svg?raw';
import loader2 from '@tabler/icons/outline/loader-2.svg?raw';
import cpu from '@tabler/icons/outline/cpu.svg?raw';
import walk from '@tabler/icons/outline/walk.svg?raw';
import mouse from '@tabler/icons/outline/mouse.svg?raw';
import settings from '@tabler/icons/outline/settings.svg?raw';
import gauge from '@tabler/icons/outline/gauge.svg?raw';
import home from '@tabler/icons/outline/home.svg?raw';
import buildingLighthouse from '@tabler/icons/outline/building-lighthouse.svg?raw';
import windmill from '@tabler/icons/outline/windmill.svg?raw';
import buildingTunnel from '@tabler/icons/outline/building-tunnel.svg?raw';
import anchor from '@tabler/icons/outline/anchor.svg?raw';
import plus from '@tabler/icons/outline/plus.svg?raw';
import minus from '@tabler/icons/outline/minus.svg?raw';
import navigationNorth from '@tabler/icons/outline/navigation-north.svg?raw';
import buildingBridge from '@tabler/icons/outline/building-bridge-2.svg?raw';
import buildingWarehouse from '@tabler/icons/outline/building-warehouse.svg?raw';
import bolt from '@tabler/icons/outline/bolt.svg?raw';
import doorExit from '@tabler/icons/outline/door-exit.svg?raw';
import aerialLift from '@tabler/icons/outline/aerial-lift.svg?raw';
import buildingPavilion from '@tabler/icons/outline/building-pavilion.svg?raw';
import buildingCastle from '@tabler/icons/outline/building-castle.svg?raw';
import tent from '@tabler/icons/outline/tent.svg?raw';
import directions from '@tabler/icons/outline/directions.svg?raw';
import map from '@tabler/icons/outline/map.svg?raw';
import currentLocation from '@tabler/icons/outline/current-location.svg?raw';
import world from '@tabler/icons/outline/world.svg?raw';
import ripple from '@tabler/icons/outline/ripple.svg?raw';
import bell from '@tabler/icons/outline/bell.svg?raw';
import buildingArch from '@tabler/icons/outline/building-arch.svg?raw';
import droplet from '@tabler/icons/outline/droplet.svg?raw';
import helicopterLanding from '@tabler/icons/outline/helicopter-landing.svg?raw';
import tree from '@tabler/icons/outline/tree.svg?raw';
import ship from '@tabler/icons/outline/ship.svg?raw';
import beach from '@tabler/icons/outline/beach.svg?raw';
import scubaMask from '@tabler/icons/outline/scuba-mask.svg?raw';
import coffee from '@tabler/icons/outline/coffee.svg?raw';
import bed from '@tabler/icons/outline/bed.svg?raw';
import sailboat from '@tabler/icons/outline/sailboat.svg?raw';
import wheat from '@tabler/icons/outline/wheat.svg?raw';
import buildingCottage from '@tabler/icons/outline/building-cottage.svg?raw';
import layoutDashboard from '@tabler/icons/outline/layout-dashboard.svg?raw';
import layoutOff from '@tabler/icons/outline/layout-off.svg?raw';
import road from '@tabler/icons/outline/road.svg?raw';
import parking from '@tabler/icons/outline/parking.svg?raw';
import buildingBridge1 from '@tabler/icons/outline/building-bridge.svg?raw';
import roadSign from '@tabler/icons/outline/road-sign.svg?raw';
import train from '@tabler/icons/outline/train.svg?raw';

const RAW = {
  'sunrise': sunrise,
  'sunset': sunset,
  'player-play': playerPlay,
  'player-pause': playerPause,
  'orbit': orbit,
  'compass': compass,
  'adjustments-horizontal': adjustmentsHorizontal,
  'chart-line': chartLine,
  'chevron-down': chevronDown,
  'chevron-up': chevronUp,
  'link': link,
  'x': x,
  'map-pin': mapPin,
  'clock': clock,
  'history': history,
  'calendar-event': calendarEvent,
  'git-compare': gitCompare,
  'volume': volume,
  'volume-off': volumeOff,
  'loader-2': loader2,
  'cpu': cpu,
  'walk': walk,
  'mouse': mouse,
  'settings': settings,
  'gauge': gauge,
  'home': home,
  'building-lighthouse': buildingLighthouse,
  'windmill': windmill,
  'building-tunnel': buildingTunnel,
  'anchor': anchor,
  'plus': plus,
  'minus': minus,
  'navigation-north': navigationNorth,
  'building-bridge-2': buildingBridge,
  'building-warehouse': buildingWarehouse,
  'bolt': bolt,
  'door-exit': doorExit,
  'aerial-lift': aerialLift,
  'building-pavilion': buildingPavilion,
  'building-castle': buildingCastle,
  tent,
  'directions': directions,
  'map': map,
  'current-location': currentLocation,
  'world': world,
  'ripple': ripple,
  bell,
  'building-arch': buildingArch,
  'droplet': droplet,
  'helicopter-landing': helicopterLanding,
  'tree': tree,
  'ship': ship,
  'beach': beach,
  'scuba-mask': scubaMask,
  'coffee': coffee,
  'bed': bed,
  'sailboat': sailboat,
  'wheat': wheat,
  'building-cottage': buildingCottage,
  'layout-dashboard': layoutDashboard,
  'layout-off': layoutOff,
  'road': road,
  'parking': parking,
  'building-bridge': buildingBridge1,
  'road-sign': roadSign,
  'train': train,
};
/** SVG gốc (đã chuẩn hóa nét) để vẽ lên canvas */
export function rawIcon(name) {
  return icon(name).replace(' class="ic"', '');
}
const HEAD = '<svg xmlns="http://www.w3.org/2000/svg" class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
const CACHE = {};
/** Chuỗi SVG của icon (cỡ theo CSS .ic = 1.15em, nét 1.8) */
export function icon(name) {
  if (!CACHE[name]) {
    const raw = RAW[name];
    if (!raw) throw new Error('Thiếu icon ' + name);
    CACHE[name] = raw
      .replace(/<svg[^>]*>/, name == 'loader-2' ? HEAD.replace('class="ic"', 'class="ic spin"') : HEAD)
      .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none" \/>/, '')
      .replace(/\s*\n\s*/g, '');
  }
  return CACHE[name];
}
/** Thay mọi <i data-ic="tên"></i> bằng SVG */
export function hydrateIcons(root = document) {
  root.querySelectorAll('i[data-ic]').forEach((el) => (el.outerHTML = icon(el.dataset.ic)));
}
/** Đặt nội dung nút = icon + nhãn */
export function setIconLabel(el, name, text) {
  el.innerHTML = icon(name) + (text ? '<span>' + text + '</span>' : '');
}
/** Icon thành ảnh (nét màu `col`) để vẽ lên canvas */
export function iconImage(name, col = '#fff', sw = 2.3) {
  const svg = rawIcon(name).replace('stroke="currentColor"', `stroke="${col}"`).replace('stroke-width="1.8"', `stroke-width="${sw}"`).replace('<svg ', '<svg width="48" height="48" ');
  const im = new Image();
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return im;
}
