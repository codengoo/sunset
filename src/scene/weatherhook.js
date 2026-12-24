/* Thời tiết — móc vật liệu toàn cục (nạp TRƯỚC mọi module cảnh khác).
 * Mọi vật liệu của three đi qua onBeforeCompile; ta bọc thuộc tính này ở Material.prototype để chèn thêm,
 * sau phần vá riêng của từng module (chuỗi onBeforeCompile cũ vẫn chạy nguyên vẹn):
 *  - ướt: mặt hướng lên + lộ ra trời (bản đồ che mưa nhìn từ trên xuống) tối màu, bóng lên (roughness giảm);
 *    vũng nước trên đất / đường đất (phẳng, không phải cỏ): gần như gương, gợn tròn khi mưa rơi
 *  - sương thấp: tích phân giải tích sương mật độ giảm theo hàm mũ độ cao, nhiễu trôi chậm (ôm thung lũng, mặt biển)
 *  - gió: nhân biên độ lay của mọi shader cây / cỏ / hoa (biến `kk` trong windy() và treeWind()) */
import * as THREE from 'three';
import { WIND } from './util.js';

const occ0 = new THREE.DataTexture(new Float32Array([0, 0, 0, 1]), 1, 1, THREE.RGBAFormat, THREE.FloatType);
occ0.needsUpdate = true;

/** Đồng phục dùng chung (gán cùng một object vào mọi chương trình -> đổi một chỗ là đổi cả cảnh) */
export const WXU = {
  wxWet: { value: 0 }, // độ ướt bề mặt 0..1
  wxPud: { value: 0 }, // vũng nước 0..1
  wxRain: { value: 0 }, // mưa đang rơi (gợn trong vũng)
  wxWind: { value: 1 }, // hệ số lay cây cỏ
  wxT: WIND,
  wxOcc: { value: occ0 }, // R = độ cao mặt trên cùng + 1000 (0 = trống)
  wxOccM: { value: new THREE.Vector4(0, 0, 1 / 384, 0) }, // tâm x, z, 1/cạnh, bật
  wxHF: { value: new THREE.Vector4(0, 0.12, 0, 0) }, // mật độ, độ giảm theo cao (1/m), độ cao gốc, độ phủ
  wxHFC: { value: new THREE.Color(1, 1, 1) },
};

export const WX_GLSL = `uniform float wxWet,wxPud,wxRain,wxWind,wxT;uniform sampler2D wxOcc;uniform vec4 wxOccM,wxHF;uniform vec3 wxHFC;
float wxH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float wxN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wxH(i),wxH(i+vec2(1,0)),f.x),mix(wxH(i+vec2(0,1)),wxH(i+1.),f.x),f.y);}
float wxOccH(vec2 p){if(wxOccM.w<.5)return -1e4;vec2 uv=vec2(p.x-wxOccM.x,wxOccM.y-p.y)*wxOccM.z+.5;
 if(any(lessThan(uv,vec2(.002)))||any(greaterThan(uv,vec2(.998))))return -1e4;float v=texture2D(wxOcc,uv).r;return v<1.?-1e4:v-1000.;}
float wxExposed(vec3 w){return smoothstep(-.8,-.35,w.y-wxOccH(w.xz));}
vec2 wxRipple(vec2 p,float t){vec2 g=vec2(0.);
 for(int k=0;k<3;k++){float fk=float(k);vec2 q=p*(2.3+fk*.8)+fk*17.3;vec2 i=floor(q),f=fract(q);
  float h=wxH(i+fk*3.1);vec2 c=vec2(wxH(i+1.7),wxH(i+4.3))*.6+.2;float tt=fract(t*(.8+.25*fk)+h);
  vec2 d=f-c;float r=length(d),x=r-tt*.5;g+=d/(r+1e-3)*sin(x*52.)*smoothstep(.07,0.,abs(x))*(1.-tt)*(1.-tt);}
 return g*.7;}`;

const WET_FS = `#ifdef WX_WET
{float wxE=wxExposed(vWxW);vec3 wxWn=inverseTransformDirection(normal,viewMatrix);
 float wxW=wxWet*wxE*(.4+.6*smoothstep(-.3,.8,wxWn.y));
 diffuseColor.rgb*=1.-.5*wxW;
 roughnessFactor=mix(roughnessFactor,roughnessFactor*.28+.05,wxW);
 #ifdef WX_PUD
 float pn=wxN(vWxW.xz*.19)*.62+wxN(vWxW.xz*.77+7.)*.38;
 float gr=diffuseColor.g-max(diffuseColor.r,diffuseColor.b)*1.02;
 float pud=wxPud*wxE*smoothstep(.95,.988,wxWn.y)*smoothstep(.555,.63,pn)*smoothstep(.03,-.01,gr);
 float pk=smoothstep(0.,.35,pud);
 vec2 rr=pk>.001&&wxRain>.01?wxRipple(vWxW.xz,wxT)*wxRain:vec2(0.);vec3 rn=normalize(vec3(rr.x,1.,rr.y));
 normal=normalize(mix(normal,normalize((viewMatrix*vec4(rn,0.)).xyz),pk));
 roughnessFactor=mix(roughnessFactor,.02,pk);diffuseColor.rgb*=1.-.6*smoothstep(0.,.5,pud);
 #endif
}
#endif
`;

/* sương thấp: mật độ a·exp(-b(y-h0)), tích phân dọc tia máy quay -> điểm (máy quay dưới mặt nước khi vẽ phản chiếu: kẹp về 0) */
const HF_FS = `#ifdef WX_HF
if(wxHF.x>1e-6){vec3 rd=vWxW-cameraPosition;float L=min(length(rd),4000.);
 float b=wxHF.y,e0=exp(-b*(max(cameraPosition.y,0.)-wxHF.z)),e1=exp(-b*(max(vWxW.y,-3.)-wxHF.z));
 float dy=rd.y*min(1.,4000./max(length(rd),1.));
 float od=abs(dy)>.02*L?wxHF.x*L*(e0-e1)/(b*dy):wxHF.x*L*.5*(e0+e1);
 float n=wxN(vWxW.xz*.016+wxT*vec2(.012,.005))*.7+wxN(vWxW.xz*.055-wxT*vec2(.007,.011))*.5;
 od*=.12+1.9*smoothstep(.25,.95,n);gl_FragColor.rgb=mix(gl_FragColor.rgb,wxHFC,(1.-exp(-od))*wxHF.w);}
#endif
`;

/* Chèn idempotent theo từng phần: chuỗi onBeforeCompile lồng nhau (module A gọi lại hàm cũ rồi vá thêm)
 * làm inject chạy nhiều lần, có lần trước khi phần vá của module ngoài được thêm vào */
function inject(sh, mat) {
  let vs = sh.vertexShader,
    fs = sh.fragmentShader,
    used = false;
  // gió: mọi shader lay dùng hệ số kk (windy / treeWind)
  if (/float kk=(?!wxWind\*)/.test(vs)) {
    vs = vs.replace(/float kk=(?!wxWind\*)/g, 'float kk=wxWind*');
    used = true;
  }
  const hasFog = vs.includes('#include <fog_vertex>') && fs.includes('#include <fog_fragment>');
  if (hasFog && !vs.includes('vWxW=')) {
    vs = vs.replace('#include <fog_vertex>', '#include <fog_vertex>\nvWxW=transpose(mat3(viewMatrix))*(mvPosition.xyz-viewMatrix[3].xyz);');
    vs = 'varying vec3 vWxW;\n' + vs;
    const defs = [];
    if (mat.fog || mat.userData.wxHFOnly) defs.push('#define WX_HF');
    if (fs.includes('#include <lights_physical_fragment>') && !mat.userData.wxDry) {
      defs.push('#define WX_WET');
      fs = fs.replace('#include <lights_physical_fragment>', WET_FS + '#include <lights_physical_fragment>');
    }
    fs = fs.replace('#include <fog_fragment>', mat.userData.wxHFOnly ? HF_FS : '#include <fog_fragment>\n' + HF_FS);
    fs = defs.join('\n') + '\n//WX_FS\nvarying vec3 vWxW;\n' + WX_GLSL + '\n' + fs;
    used = true;
  }
  // vũng nước: đất (tWet) / đường đất (tDirt) — có thể được vá vào sau lần chèn đầu
  if (fs.includes('//WX_FS') && !fs.includes('#define WX_PUD') && (fs.includes('tWet') || fs.includes('tDirt'))) fs = '#define WX_PUD\n' + fs;
  if (used && !vs.includes('uniform float wxWind;')) vs = 'uniform float wxWind;\n' + vs;
  sh.vertexShader = vs;
  sh.fragmentShader = fs;
  if (used || vs.includes('wxWind')) Object.assign(sh.uniforms, WXU);
}

/* bọc onBeforeCompile ở prototype: gán -> lưu ở _wxObc; đọc -> hàm bọc chụp hàm ĐANG gán lúc đọc
 * (module xâu chuỗi `const ob = mat.onBeforeCompile; mat.onBeforeCompile = (sh) => { ob(sh); ... }` không bị đệ quy) */
if (!THREE.Material.prototype.__wx) {
  const P = THREE.Material.prototype;
  Object.defineProperty(P, '__wx', { value: true });
  Object.defineProperty(P, 'onBeforeCompile', {
    configurable: true,
    get() {
      const self = this,
        f = this._wxObc;
      return function (sh, r) {
        if (f) f.call(self, sh, r);
        inject(sh, self);
      };
    },
    set(f) {
      Object.defineProperty(this, '_wxObc', { value: f, writable: true, configurable: true, enumerable: false });
    },
  });
  P.customProgramCacheKey = function () {
    const o = this && this._wxObc;
    return o ? o.toString() : '';
  };
}
