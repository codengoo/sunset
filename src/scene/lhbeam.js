/* Chùm sáng hải đăng (về đêm): ánh sáng tán xạ trong không khí ẩm, không phải khối nón đặc.
 *  - Nón thể tích giả: vẽ MẶT SAU của nón kín (cả đáy) rồi trong shader cắt tia máy quay với nón giải tích, dò tia (ray-march)
 *    từ điểm vào (hoặc từ máy quay nếu đang đứng trong chùm) tới mặt sau -> không bao giờ thấy viền / mặt trong của nón.
 *    Mật độ = hồ sơ Gauss theo góc lệch trục (mờ hẳn về 0 ở mép) × suy giảm theo khoảng cách × bụi ẩm (nhiễu 3D trôi chậm,
 *    trong toàn cảnh chứ không quay theo chùm) + hạt li ti lấp lánh gần máy quay. Dưới mặt biển = 0.
 *  - Vệt sáng trên mặt biển: đĩa cộng sáng sát mặt nước; độ rọi tính từ góc giữa điểm trên biển và trục chùm
 *    (chùm chúc xuống 3°, nửa góc mở 5°: mép dưới chạm sóng từ ~250 m), lấp lánh theo pháp tuyến sóng giả.
 *  - Loé: billboard ở bầu đèn, sáng bừng + tia sao khi trục chùm quét qua máy quay; bị che bởi địa hình / thân tháp.
 *  - Đậm hơn khi sương / mưa (đọc weather.params). Tất cả cộng sáng, không ghi chiều sâu, không đổ / nhận bóng. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { SEA } from './sealevel.js';
import { hAt } from './terrain.js';

const K = Math.tan((5 * Math.PI) / 180), // nửa góc mở chùm
  TILT = (3 * Math.PI) / 180, // chúc xuống
  L = 560, // độ dài nón
  COL = new THREE.Color(1, 0.88, 0.68);

const NOISE3 = `float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+1.),f.x),f.y),f.z);}`;

function beamMat(steps, shared, U, inside) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...U },
    transparent: true,
    depthWrite: false,
    // ngoài vỏ: vẽ mặt trước của vỏ nón (có depth test: chùm bị địa hình / tháp che đúng chỗ);
    // trong vỏ (đứng trong / sát chùm): quad toàn màn hình, tia dựng lại từ ma trận máy quay -> không có mặt nào của nón để thấy
    depthTest: !inside,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    toneMapped: false,
    fog: false,
    // ro lấy từ cameraPosition của lượt vẽ hiện tại (lượt phản chiếu nước dùng máy quay riêng)
    vertexShader: inside
      ? `uniform mat4 uIMW;varying vec4 vH;varying vec3 vRo;void main(){vH=uIMW*inverse(projectionMatrix*viewMatrix)*vec4(position.xy,1.,1.);
vRo=(uIMW*vec4(cameraPosition,1.)).xyz;gl_Position=vec4(position.xy,0.,1.);}`
      : `uniform mat4 uIMW;varying vec4 vH;varying vec3 vRo;void main(){vH=vec4(position,1.);vRo=(uIMW*vec4(cameraPosition,1.)).xyz;
gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform vec3 uCol;uniform mat4 uMW;uniform float uK,uL,uT,uI,uSea,uDust;varying vec4 vH;varying vec3 vRo;${NOISE3}
void main(){
 vec3 ro=vRo,rd=normalize(vH.xyz/vH.w-ro);float k2=uK*uK;
 // khoảng [t0,t1] của tia trong nón kín y²+z²<k²x², 0<x<L (đỉnh ở bầu đèn, trục +x) — tập lồi nên chỉ một khoảng
 float tn=1e9,tx=-1e9;
 float a=rd.y*rd.y+rd.z*rd.z-k2*rd.x*rd.x,b=2.*(ro.y*rd.y+ro.z*rd.z-k2*ro.x*rd.x),c=ro.y*ro.y+ro.z*ro.z-k2*ro.x*ro.x;
 if(abs(a)>1e-7){float D=b*b-4.*a*c;if(D>=0.){float sq=sqrt(D);
  for(int s=0;s<2;s++){float r=(-b+(s==0?-sq:sq))/(2.*a);float x=ro.x+r*rd.x;if(x>0.&&x<uL){tn=min(tn,r);tx=max(tx,r);}}}}
 else if(abs(b)>1e-7){float r=-c/b;float x=ro.x+r*rd.x;if(x>0.&&x<uL){tn=min(tn,r);tx=max(tx,r);}}
 if(abs(rd.x)>1e-6){float r=(uL-ro.x)/rd.x;vec3 q=ro+r*rd;if(dot(q.yz,q.yz)<k2*uL*uL){tn=min(tn,r);tx=max(tx,r);}}
 bool ins=c<0.&&ro.x>0.&&ro.x<uL;
 float t0=ins?0.:tn,t1=tx;
 // dưới mặt biển không có chùm: cắt tia ở mặt nước
 float wy0=(uMW*vec4(ro,1.)).y,wdy=(uMW*vec4(rd,0.)).y;
 if(wdy<-1e-5)t1=min(t1,(uSea-.2-wy0)/wdy);
 t0=max(t0,0.);
 if(t1<=t0+1e-3)discard;
 float tF=t1;
 const int N=${steps};float dt=(tF-t0)/float(N);
 float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float acc=0.,mo=0.;
 for(int i=0;i<N;i++){
  float t=t0+(float(i)+j)*dt;vec3 p=ro+rd*t;float x=max(p.x,1e-3);
  float s=length(p.yz)/(uK*x);if(s>=1.||x>uL)continue;
  float rad=exp(-3.2*s*s)*(1.-smoothstep(.5,1.,s));
  float ax=smoothstep(0.,3.,x)/(1.+x*.12)*exp(-x/260.)*(1.-smoothstep(.6*uL,uL,x));
  float wgt=rad*ax;if(wgt<2e-4)continue;
  vec3 w=(uMW*vec4(p,1.)).xyz;
  float sea=smoothstep(uSea-.2,uSea+1.2,w.y);
  vec3 q=w*.06+vec3(uT*.31,uT*.04,uT*.19);
  float dn=n3(q)*.62+n3(q*2.9+5.3)*.38;
  float dens=.3+1.4*smoothstep(.32,.82,dn)*uDust;
  acc+=wgt*sea*dens;
  if(t<28.){float m=n3(w*2.1+vec3(uT*.13,-uT*.05,uT*.09));mo+=smoothstep(.83,.95,m)*rad*sea*(1.-t/28.)*smoothstep(.5,2.,t);}
 }
 float v=acc*dt*uI+mo*uI*3./float(N);v=2.5*(1.-exp(-v/2.5)); // nén mềm: nhìn dọc chùm không thành đĩa cháy sáng viền gắt
 gl_FragColor=vec4(uCol*v,1.);
}`,
  });
}

function seaMat(shared) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uLamp: { value: new THREE.Vector3() },
      uDir: { value: new THREE.Vector2(1, 0) },
      uTilt: { value: TILT },
      uW: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
    vertexShader: `uniform float uSea;varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);w.y=uSea+.35;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 uLamp,uCol;uniform vec2 uDir;uniform float uK,uTilt,uW,uT;varying vec3 vW;${NOISE3}
float hw(vec2 p){return n3(vec3(p*.35,uT*.45))*.6+n3(vec3(p*1.1+3.,uT*.8))*.4;}
void main(){
 vec2 d=vW.xz-uLamp.xz;float D=length(d);if(D<6.)discard;vec2 n=d/D;
 float H=max(uLamp.y-vW.y,1.),r2=H*H+D*D,elev=atan(H,D);
 // góc ngang tới chùm gần nhất (hai chùm ngược nhau) và góc dọc tới trục chùm (chúc xuống uTilt)
 float c=dot(n,uDir),sn=n.x*uDir.y-n.y*uDir.x,hz=atan(abs(sn),abs(c));
 float s=length(vec2(hz,elev-uTilt))/uK;
 float core=exp(-3.2*s*s)*(1.-smoothstep(.55,1.,s));
 float E=core*(H/sqrt(r2))/(1.+r2/40000.)*smoothstep(900.,600.,D);
 if(E<1e-4)discard;
 // pháp tuyến sóng giả (sai phân nhiễu) -> lấp lánh phản xạ về phía máy quay + tán xạ khuếch tán của bọt
 float h0=hw(vW.xz),gx=hw(vW.xz+vec2(.4,0.))-h0,gz=hw(vW.xz+vec2(0.,.4))-h0;
 vec3 nr=normalize(vec3(-gx*3.,1.,-gz*3.)),Ld=normalize(uLamp-vW),V=normalize(cameraPosition-vW);
 float sp=pow(max(dot(nr,normalize(Ld+V)),0.),90.)*30.;
 float df=.35+.65*smoothstep(.35,.8,h0);
 gl_FragColor=vec4(uCol*E*(df+sp)*uW,1.);
}`,
  });
}

function flareMat() {
  return new THREE.ShaderMaterial({
    uniforms: { uF: { value: 0 }, uG: { value: 0 }, uCol: { value: COL.clone() } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
    vertexShader: `uniform float uF;varying vec2 vQ;varying float vS;
void main(){vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);float dist=-c.z;
float sz=max(.9,dist*.022)*(1.+5.*uF);c.xy+=position.xy*sz;vQ=position.xy;vS=sz;gl_Position=dist<.3?vec4(0.,0.,2.,1.):projectionMatrix*c;}`,
    fragmentShader: `uniform float uF,uG;uniform vec3 uCol;varying vec2 vQ;varying float vS;
void main(){vec2 q=vQ;float r=length(q);if(r>1.)discard;
float core=exp(-r*r*220.)*3.,glow=exp(-r*9.)*.9+exp(-r*3.)*.25*(1.-r);
float st=(exp(-abs(q.y)*90.)*exp(-abs(q.x)*2.2)+exp(-abs(q.x)*140.)*exp(-abs(q.y)*4.)*.35)*(1.-r);
float a=(core+glow)*(uG+uF)+st*uF*1.4;
gl_FragColor=vec4(uCol*a,1.);}`,
  });
}

/**
 * rot: nhóm quay đặt ở bầu đèn (trục quay y). group: nhóm thế giới của hải đăng (để đặt vệt biển và loé).
 * tower: { x, z, r, yTop } để biết máy quay ở trong thân tháp (che loé).
 */
export function addLighthouseBeam(rot, group, { tower, level = 'mid' } = {}) {
  const shared = {
    uCol: { value: COL.clone() },
    uK: { value: K },
    uL: { value: L },
    uT: { value: 0 },
    uI: { value: 0 },
    uSea: SEA,
    uDust: { value: 1 },
  };
  // vệt trên biển: hình quạt ±9° dưới mỗi chùm, 160–900 m (chỉ vẽ nơi chùm có thể chạm sóng)
  const seaM = seaMat(shared),
    seaGeo = new THREE.RingGeometry(160, 900, 6, 24, -0.16, 0.32).rotateX(-Math.PI / 2);
  const seas = [];
  // vỏ proxy = nón cụt rộng 2.5 m ở gốc (bao trọn nón giải tích): máy quay đứng sát bầu đèn (ban công) vẫn ở trong vỏ,
  // không có mặt sau nào sát máy quay bị mặt phẳng gần cắt thành viền cứng
  const fsGeo = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.CylinderGeometry(2.5, K * L * 1.03 + 2.5, L + 3, 48, 1, false).rotateZ(Math.PI / 2).translate((L + 3) / 2 - 3, 0, 0);
  const beams = [];
  for (const yaw of [0, Math.PI]) {
    const pivot = new THREE.Group();
    pivot.rotation.y = yaw;
    const U = { uMW: { value: new THREE.Matrix4() }, uIMW: { value: new THREE.Matrix4() } },
      st = level == 'low' ? 10 : 16;
    const m = new THREE.Mesh(geo, beamMat(st, shared, U, false));
    const fsq = new THREE.Mesh(fsGeo, beamMat(st, shared, U, true));
    fsq.frustumCulled = false;
    fsq.renderOrder = 4;
    fsq.visible = false;
    group.add(fsq);
    m.userData.fsq = fsq;
    m.userData.U = U;
    m.rotation.z = -TILT;
    m.castShadow = m.receiveShadow = false;
    m.renderOrder = 4;
    m.visible = false;
    const sm = new THREE.Mesh(seaGeo, seaM);
    sm.renderOrder = 2;
    sm.visible = false;
    pivot.add(m, sm);
    rot.add(pivot);
    seas.push(sm);
    beams.push(m);
  }


  const flare = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), flareMat());
  flare.frustumCulled = false;
  flare.renderOrder = 10;
  flare.visible = false;
  moving(flare);
  group.add(flare);

  const lamp = new THREE.Vector3(),
    ax = new THREE.Vector3(),
    cl = new THREE.Vector3(),
    toC = new THREE.Vector3(),
    p = new THREE.Vector3();
  let t = 0,
    occ = 1,
    wDense = 1;

  /** night 0..1, cam: máy quay, wx: weather.params (rain, mist, storm) nếu có */
  function update(dt, night, cam, wx) {
    t += dt;
    shared.uT.value = t;
    const on = night > 0.01;
    for (const b of beams) b.visible = b.userData.fsq.visible = on;
    for (const sm of seas) sm.visible = on;
    flare.visible = on;
    if (!on) return 0;
    rot.updateMatrixWorld(true);
    rot.getWorldPosition(lamp);
    const rain = wx ? wx.rain || 0 : 0,
      mist = wx ? wx.mist || 0 : 0,
      storm = wx ? wx.storm || 0 : 0;
    // không khí ẩm / hạt nước -> tán xạ mạnh hơn (đêm quang chỉ thấy chùm nhạt)
    const goal = 1 + 1.8 * mist + 1.3 * rain + 0.5 * storm;
    wDense += (goal - wDense) * (1 - Math.exp(-dt * 0.5));
    shared.uI.value = night * 0.2 * wDense;
    shared.uDust.value = 1 / (0.6 + 0.4 * wDense); // sương dày: bụi đều hơn, ít lốm đốm
    seaM.uniforms.uW.value = (night * 9) / (1 + 0.8 * mist + 0.5 * rain);
    seaM.uniforms.uLamp.value.copy(lamp);

    let face = 0;
    toC.subVectors(cam.position, lamp);
    const dist = toC.length();
    toC.divideScalar(Math.max(dist, 1e-3));
    beams.forEach((b, i) => {
      const U = b.userData.U;
      U.uMW.value.copy(b.matrixWorld);
      U.uIMW.value.copy(b.matrixWorld).invert();
      // máy quay trong vỏ proxy (hoặc sát vỏ dưới 0.5 m) -> quad toàn màn hình thay cho vỏ
      cl.copy(cam.position).applyMatrix4(U.uIMW.value);
      const rr = 2.5 + K * 1.03 * Math.max(cl.x, 0) + 0.5;
      const ins = cl.x > -3.5 && cl.x < L + 0.5 && Math.hypot(cl.y, cl.z) < rr;
      b.visible = !ins;
      b.userData.fsq.visible = ins;
      ax.set(1, 0, 0).transformDirection(b.matrixWorld);
      if (i == 0) seaM.uniforms.uDir.value.set(ax.x, ax.z).normalize();
      const th = Math.acos(THREE.MathUtils.clamp(ax.dot(toC), -1, 1)) / Math.atan(K);
      face = Math.max(face, Math.exp(-th * th * 2.2));
    });

    // che loé: máy quay trong thân tháp, hoặc địa hình chắn đường nhìn
    let vis = 1;
    const cx = cam.position.x - tower.x,
      cz = cam.position.z - tower.z;
    if (Math.hypot(cx, cz) < tower.r && cam.position.y < tower.yTop - 0.3) vis = 0;
    else
      for (let i = 1; i < 20 && vis; i++) {
        p.lerpVectors(cam.position, lamp, i / 20);
        if (hAt(p.x, p.z) > p.y + 0.3) vis = 0;
      }
    occ += (vis - occ) * (1 - Math.exp(-dt * 12));
    const near = THREE.MathUtils.smoothstep(dist, 4, 14); // đứng sát bầu đèn (ban công): không loé
    const fu = flare.material.uniforms;
    flare.position.copy(lamp);
    fu.uF.value = face * occ * near * night * (1 + 0.4 * mist);
    fu.uG.value = 0.28 * occ * near * night;
    return face;
  }
  return { update };
}
