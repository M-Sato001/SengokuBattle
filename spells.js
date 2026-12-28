/* 公家の火球・氷・気弾の見た目。飛んでいる姿、手元で育つ姿、当たったときの爆発や砕け方を作る。
   農民の虫送りの炎もここ。描き方は「気」（火と気弾と爆発で共用）と「氷」と「炎の壁」の3つだけ。ここで光源は足さない（足すと、全部の材質の準備をやり直すことになり、画面が止まる） */
(function () {
  window.Spells = ({ THREE, M, scene, camera, puff, burst, highAt, onGround, flashOf, waveGeo, sheen }) => {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), UP = V(0, 1, 0), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), now = { value: 0 };
    const FIRE = 0, ICE = 2, KI = 3, col = c => V((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255);
    /* ---------- 気: ゆらめく玉 ----------
       tail: 後ろ（-y）へ引く尾の長さ  wob: 表面のゆらぎ  rim: 1なら芯が明るく、-1ならふちが明るい  burn: 0から1で、模様の濃い所を残して燃え尽きる */
    const NOISE = `float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
    const aura = ({ c, tail = 0, wob = 0, rim = 1, grain = 2.6, flow = 3, alpha = 1, twist = 0, cut = 0.3, add = false }) => new THREE.ShaderMaterial({
      uniforms: { t: now, seed: { value: rnd(0, 50) }, tail: { value: tail }, wob: { value: wob }, rim: { value: rim }, grain: { value: grain }, flow: { value: flow }, alpha: { value: alpha }, twist: { value: twist }, cut: { value: cut }, burn: { value: 0 }, a: { value: col(c[0]) }, b: { value: col(c[1]) }, d: { value: col(c[2]) } },
      vertexShader: `uniform float t,seed,tail,wob,flow;varying vec3 vN,vP,vE;varying float vB;${NOISE}
        void main(){vec3 p=position;float n=vn(p*2.3+vec3(seed,t*flow,seed)),back=smoothstep(.35,-1.,p.y);p+=normal*(n-.5)*wob*(1.+back);
        p.y-=back*back*tail*(.55+.9*n);p.xz*=1.-back*back*.55*step(.001,tail);vec4 e=modelViewMatrix*vec4(p,1.);vP=position;vB=back*step(.001,tail);vN=normalize(normalMatrix*normal);vE=normalize(-e.xyz);gl_Position=projectionMatrix*e;}`,
      fragmentShader: `uniform float t,seed,rim,grain,flow,alpha,twist,cut,burn;uniform vec3 a,b,d;varying vec3 vN,vP,vE;varying float vB;${NOISE}
        void main(){float w=twist*vP.y+t*twist*.8,cs=cos(w),sn=sin(w);vec3 q=vec3(vP.x*cs-vP.z*sn,vP.y,vP.x*sn+vP.z*cs)*grain+vec3(seed,t*flow,0.);
        float n=vn(q)*.65+vn(q*2.1+7.)*.35,f=abs(dot(normalize(vN),vE)),g=rim>0.?f:1.-f,h=g*.85+(n-.5)*1.15-vB*.2-burn*1.25+.12,o=smoothstep(cut,cut+.1,h);if(o<.02)discard;
        vec3 k=mix(a,b,smoothstep(cut+.1,cut+.24,h));k=mix(k,d,smoothstep(cut+.4,cut+.56,h));gl_FragColor=vec4(k,o*alpha);}`,
      transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    /* ---------- 氷: 面ごとに光り、中にひびが走る結晶 ---------- */
    const iceMat = new THREE.ShaderMaterial({ uniforms: { t: now }, transparent: true,
      vertexShader: 'varying vec3 vE,vP;varying float vH;void main(){vec4 e=modelViewMatrix*vec4(position,1.);vE=e.xyz;vP=position*22.;vH=uv.y;gl_Position=projectionMatrix*e;}',
      fragmentShader: `uniform float t;varying vec3 vE,vP;varying float vH;${NOISE}
        void main(){vec3 n=normalize(cross(dFdx(vE),dFdy(vE))),e=normalize(-vE);float f=1.-abs(dot(n,e)),l=dot(n,normalize(vec3(.35,.8,.45)))*.5+.5,c=abs(vn(vP)-.5),g=pow(max(0.,dot(reflect(-e,n),normalize(vec3(.3,.75,.5)))),14.);
        vec3 k=mix(vec3(.16,.47,.80),vec3(.70,.92,1.),clamp(l*.75+vH*.45,0.,1.));k+=vec3(.55,.7,.75)*(1.-smoothstep(0.,.05,c))*.55;k=mix(k,vec3(.95,1.,1.),pow(f,2.2)*.85);k+=g*1.1+.1*sin(t*9.+vH*12.);gl_FragColor=vec4(k,.84+.16*f);}` });
    // 六角の結晶を、大きいもの1本と、根元から斜めに開く小さいもの6本。先が +y
    const gem = (l, r) => { const g = new THREE.LatheGeometry([[0, -0.32], [0.62, -0.2], [1, 0.02], [0.78, 0.4], [0, 1]].map(([x, y]) => new THREE.Vector2(x * r, y * l)), 6).toNonIndexed(); const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, 0, clamp(p.getY(i) / l + 0.3, 0, 1)); g.deleteAttribute('normal'); return g; };
    const merge = l => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['uv', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(l.flatMap(q => [...q.attributes[k].array]), n)); return g; };
    const shardGeo = merge([gem(0.34, 0.062), ...[0, 1, 2, 3, 4, 5].map(i => gem(0.15 + 0.05 * (i % 3), 0.03).rotateZ(-0.5 - 0.16 * (i % 2)).translate(0.03, -0.08 - 0.012 * (i % 3), 0).rotateY(i * 1.047 + 0.3))]), chipGeo = gem(0.5, 0.17), spikeGeo = merge([0, 1, 2, 3, 4, 5, 6].map(i => i ? gem(0.42 + 0.16 * (i % 3), 0.1 + 0.02 * (i % 2)).rotateZ(-0.42 - 0.2 * (i % 2)).translate(0.14, 0, 0).rotateY(i * 1.047) : gem(0.8, 0.13)));
    // 霜の模様。雪の結晶を散らす
    const flake = (x, r) => { x.lineCap = 'round'; for (let i = 0; i < 6; i++) { x.save(); x.rotate(i * Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -r); for (const k of [0.38, 0.62, 0.82]) { const b = r * 0.36 * (1.15 - k); x.moveTo(-b, -r * k - b * 0.8); x.lineTo(0, -r * k); x.lineTo(b, -r * k - b * 0.8); } x.stroke(); x.restore(); } };
    const flakeTex = M.kit.canvasTex(64, 64, (x, w) => { x.clearRect(0, 0, w, w); x.translate(32, 32); x.strokeStyle = '#fff'; x.lineWidth = 3.4; flake(x, 27); }), frostTex = M.kit.canvasTex(256, 256, (x, w) => {
      x.clearRect(0, 0, w, w); const g = x.createRadialGradient(128, 128, 0, 128, 128, 124); g.addColorStop(0, 'rgba(236,250,255,.85)'); g.addColorStop(0.55, 'rgba(214,241,255,.45)'); g.addColorStop(1, 'rgba(214,241,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); x.strokeStyle = 'rgba(255,255,255,.9)'; x.translate(128, 128); x.lineWidth = 4; flake(x, 112); for (let i = 0; i < 6; i++) { x.save(); x.rotate(i * 1.047 + 0.52); x.translate(0, -78); x.lineWidth = 2.4; flake(x, 26); x.restore(); } });
    // 光の粒と、風の筋
    const glowTex = M.kit.canvasTex(64, 64, (x, w) => { x.clearRect(0, 0, w, w); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.35, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
    const haloOf = (c, s, o) => { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })); q.scale.setScalar(s); return q; };
    const wind = new THREE.TorusGeometry(1, 0.026, 5, 40, Math.PI * 1.25), windMat = new THREE.MeshBasicMaterial({ color: 0x9dffd8, transparent: true, opacity: 0.55, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
    { const p = wind.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let a = Math.atan2(y, x); if (a < -0.01) a += 6.283; const k = Math.sin(clamp(a / (Math.PI * 1.25)) * Math.PI), r = Math.hypot(x, y), q = 1 + (r - 1) * k; p.setXYZ(i, x / r * q, y / r * q, z * k); } }      // 両端ほど細い
    const ball = new THREE.SphereGeometry(1, 28, 20), pool = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), FLAMES = [0xc92a08, 0xff8a1c, 0xfff1b0], JADE = [0x0fa574, 0x4fe8b0, 0xe6fff5], fires = [];
    /* ---------- 虫送り: 炎の壁が輪になって広がる ----------
       low は、輪の下の地面の高さ。広がるたびに測り直すので、坂でも裾が浮かない。lean は、先が外へ倒れる量 */
    const WALL = 72, wallMat = () => new THREE.ShaderMaterial({ uniforms: { t: now, seed: { value: rnd(0, 50) }, R: { value: 1 }, H: { value: 1 }, lean: { value: 0.3 }, burn: { value: 0 }, alpha: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute float low;uniform float R,H,lean;varying vec2 vU;varying float vD;void main(){float y=position.y;vec3 p=vec3(position.x*(R+lean*y*y),low+y*H-.04,position.z*(R+lean*y*y));vU=vec2(uv.x,y);vec4 e=modelViewMatrix*vec4(p,1.);vD=-e.z;gl_Position=projectionMatrix*e;}',
      fragmentShader: `uniform float t,seed,burn,alpha,R;varying vec2 vU;varying float vD;${NOISE}
        void main(){float a=vU.x*6.28318,y=vU.y;vec3 d=vec3(cos(a),0.,sin(a))*(1.6+R*.75);float big=vn(d*1.1+vec3(seed,-t*2.6+y*.7,seed)),fine=vn(d*2.6+vec3(7.,y*3.2-t*7.5,seed));
        float lick=vn(d*vec3(5.2,1.,5.2)+vec3(seed,y*2.2-t*9.,3.)),top=.22+.78*big+.34*(lick-.4)-burn*1.15,h=(top-y)*1.25+(fine-.5)*1.15*(.3+y)-.16*lick,o=smoothstep(0.,.14,h)*alpha*smoothstep(.5,2.,vD)*smoothstep(-.02,.2,y+(fine-.5)*.16)*(1.-smoothstep(.8,.99,y));if(o<.02)discard;h=h*(.62+.55*lick)-burn*.25;
        vec3 k=mix(vec3(.72,.10,.02),vec3(1.,.42,.06),smoothstep(.05,.32,h));k=mix(k,vec3(1.,.80,.30),smoothstep(.32,.62,h));k=mix(k,vec3(1.,.96,.76),smoothstep(.72,1.05,h));gl_FragColor=vec4(k,o*mix(.82,1.,smoothstep(.1,.5,h)));}` });
    const wallGeo = () => { const g = new THREE.CylinderGeometry(1, 1, 1, WALL, 7, true).translate(0, 0.5, 0); g.setAttribute('low', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1)); return g; };
    function inferno(x, z, r, mine) {      // mine: 自分が使った。輪の真ん中に目があるので、前がふさがらないように、低く、早く引かせる
      const ring = (wait, reach, high, life) => { const g = wallGeo(), m = wallMat(), u = m.uniforms, l = g.attributes.low, p = g.attributes.position; flashOf(g, m, life, (o, k) => {
        const s = Math.max(0, k * life - wait), q = 1 - (1 - clamp(s / 0.42)) ** 2.6; u.R.value = 0.9 + (reach - 0.9) * q; u.H.value = high * clamp(0.25 + s * 4) * (1 - 0.25 * k); u.lean.value = 0.7 * (1 - q) + 0.12; u.burn.value = clamp((k - 0.42) / 0.58) ** 1.3; u.alpha.value = s > 0 ? clamp(s * 14) : 0;
        for (let i = 0; i <= WALL; i++) { const h = highAt(x + p.getX(i) * u.R.value, z + p.getZ(i) * u.R.value); for (let j = i; j < l.count; j += WALL + 1) l.setX(j, h); } l.needsUpdate = true; o.position.set(x, 0, z); }, () => g.dispose()); };
      ring(0, r, mine ? 2 : 2.9, mine ? 0.95 : 1.2); ring(0.1, r * 0.68, mine ? 1.1 : 1.9, mine ? 0.7 : 1);
      const at = (a, d, y) => onGround(x + Math.cos(a) * d, y, z + Math.sin(a) * d), a0 = rnd(0, 6);
      for (let i = 0; i < 9; i++) { const a = a0 + i * 0.698, d = r * rnd(0.72, 0.92), p = at(a, d, 0), q = at(a, 1, 0.25); if (mine || Math.hypot(p.x - camera.position.x, p.z - camera.position.z) > 2.6) bloom(q, FLAMES, 0.12, rnd(0.45, 0.75), rnd(0.6, 0.9), p.sub(q).add(V(0, rnd(0.5, 1.1), 0)), { cut: 0.16, wob: 0.8 }); }      // 炎の玉が、壁といっしょに外へ走り、噴き上がる
      for (let i = 0; i < 34; i++) { const a = rnd(0, 6.283), v = rnd(4, 9); puff(at(a, 1.4, rnd(0.2, 0.9)), V(Math.cos(a) * v, rnd(1.5, 6), Math.sin(a) * v), i % 2 ? 0xffd070 : 0xff8a30, rnd(0.04, 0.09), rnd(0.7, 1.3), 0.1, 1, true); }
      for (let i = 0; i < 9; i++) { const a = a0 + i * 0.7; puff(at(a, r * 0.75, 0.9), V(Math.cos(a) * 1.4, rnd(1, 2), Math.sin(a) * 1.4), 0x3c322c, rnd(0.6, 1), rnd(1, 1.6), 1.5, 0.3); } wave(V(x, highAt(x, z), z), 0xffc07a, r * 1.15, 0.5);
    }
    /* ---------- 飛んでいる姿。進む向きが +y ---------- */
    const make = {
      [FIRE]() { const g = new THREE.Group(), a = new THREE.Mesh(ball, aura({ c: FLAMES, tail: 2.6, wob: 0.5, flow: 5, cut: 0.2 })), b = new THREE.Mesh(ball, aura({ c: [0xff9a24, 0xffd75a, 0xffffff], tail: 1.9, wob: 0.3, flow: 6, cut: 0.1 })); a.scale.setScalar(0.24); b.scale.setScalar(0.15); b.renderOrder = 1; g.add(haloOf(0xff7a24, 1.5, 0.5), a, b); return g; },
      [ICE]() { const g = new THREE.Group(); g.add(haloOf(0x7fd0ff, 0.95, 0.42), new THREE.Mesh(shardGeo, iceMat)); return g; },
      [KI]() { const g = new THREE.Group(), core = new THREE.Mesh(ball, aura({ c: JADE, wob: 0.16, grain: 2.2, flow: 1.5, twist: 3, cut: 0.12 })), shell = new THREE.Mesh(ball, aura({ c: [0x25c492, 0xa5ffdc, 0xffffff], rim: -1, wob: 0.1, grain: 3, flow: 1, twist: 5, cut: 0.42, alpha: 0.85 })); core.scale.setScalar(0.17); shell.scale.setScalar(0.3); shell.renderOrder = 1; g.add(haloOf(0x54f0b4, 1.35, 0.45), core, shell); for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(wind, windMat); o.scale.setScalar(0.33 + i * 0.045); o.rotation.set(rnd(0, 6), rnd(0, 6), 0); o.renderOrder = 2; o.userData.w = [rnd(5, 9), rnd(4, 8) * (i % 2 ? -1 : 1)]; g.add(o); } return g; },
    };
    const has = i => !!make[i], done = o => { o.removeFromParent(); o.traverse(q => { if (q.material && q.material !== iceMat && q.material !== windMat) q.material.dispose(); }); };
    // 気弾の風の筋を回す
    const whirl = (o, dt) => { for (const q of o.children) if (q.userData.w) { q.rotation.x += q.userData.w[0] * dt; q.rotation.y += q.userData.w[1] * dt; } };
    // 足もとの照り返し
    const shine = (i, c) => { const o = new THREE.Mesh(pool, new THREE.MeshBasicMaterial({ map: glowTex, color: c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); o.renderOrder = -1; return o; }, GLOW = { [FIRE]: 0xff7a24, [ICE]: 0x4aa8e8, [KI]: 0x35d69a };
    function trail(i, p, dir, dt) {      // 後ろに残るもの
      const far = clamp(p.distanceTo(camera.position) / 4), big = i === KI ? 1 : 1.7, at = p.clone().addScaledVector(dir, -0.35 * big), side = () => V(rnd(-0.08, 0.08), rnd(-0.08, 0.08), rnd(-0.08, 0.08)).multiplyScalar(big * 1.3); if (far < 0.3) return;      // big: 火球と氷は大きいので、尾も太くする
      if (i === FIRE) { if (Math.random() < 0.8) puff(at.add(side()), V(rnd(-0.7, 0.7), rnd(0.3, 1.5), rnd(-0.7, 0.7)), Math.random() < 0.5 ? 0xffc04a : 0xff7a24, rnd(0.03, 0.07) * far * big, rnd(0.3, 0.6), 0.1, 1, true); if (Math.random() < 0.4) puff(at.addScaledVector(dir, -0.3), V(rnd(-0.2, 0.2), rnd(0.4, 0.9), rnd(-0.2, 0.2)), 0x4a3a30, rnd(0.16, 0.26) * far * big, 0.7, 1.8, 0.3); }
      if (i === ICE) { if (Math.random() < 0.65) puff(at.add(side()), V(rnd(-0.3, 0.3), rnd(-0.5, 0.1), rnd(-0.3, 0.3)), 0xffffff, rnd(0.06, 0.13) * far * big, rnd(0.4, 0.8), 0.2, 1, false, flakeTex); if (Math.random() < 0.45) puff(at, V(rnd(-0.2, 0.2), rnd(-0.1, 0.1), rnd(-0.2, 0.2)), 0xdff4ff, 0.14 * far * big, 0.5, 2, 0.4); }
      if (i === KI && Math.random() < 0.7) puff(at.add(side()), V(rnd(-0.8, 0.8), rnd(-0.5, 0.8), rnd(-0.8, 0.8)), Math.random() < 0.5 ? 0xb8ffe2 : 0x54f0b4, rnd(0.04, 0.1) * far, rnd(0.25, 0.5), 0.2, 0.9, true);
    }
    /* ---------- 当たったとき ----------
       near: 自分に当たった。目の前に描くと何も見えなくなるので、少し前の足もとに、小さく出す */
    const inFront = (at, d = 1.7, y = 0.75) => { const q = camera.getWorldDirection(V(0, 0, 0)).setY(0).normalize(); return onGround(camera.position.x + q.x * d, y, camera.position.z + q.z * d); };
    let over = 0; const lift = o => { if (over) o.renderOrder = over; return o; };      // 光の壁の手前で弾けたときは、壁より後に描く
    const bloom = (at, c, s0, s1, life, v, o = {}, end) => { const m = aura({ c, wob: 0.55, grain: 1.9, flow: 1.4, cut: 0.2, ...o }); return lift(flashOf(ball, m, life, (q, k) => { const g = 1 - (1 - k) ** 5; q.position.copy(at).addScaledVector(v, g); q.scale.setScalar(s0 + (s1 - s0) * g); m.uniforms.burn.value = k ** 1.6; }, end)); };
    const wave = (at, c, r, life, up = 0.06, flat = true) => { const m = sheen(c); flashOf(waveGeo, m, life, (o, k) => { const q = 1 - (1 - k) ** 2.4; o.position.set(at.x, flat ? highAt(at.x, at.z) + up : at.y, at.z); if (!flat) { o.quaternion.copy(camera.quaternion).multiply(TILT); } o.scale.setScalar(0.15 + r * q); m.opacity = 0.85 * (1 - k); }); }, TILT = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2);
    function explode(at, near, big = 1) {      // 火球の小さな爆発。炎の玉が四方へふくらみ、燃え尽きて煙になる
      const p = near ? inFront(at) : at, k = big * (near ? 0.62 : 1); puff(p, V(0, 0, 0), 0xffe2a0, 1.5 * k, 0.12, 0.6, near ? 0.5 : 0.95, true);
      const smoke = () => { for (let i = 0; i < (near ? 3 : 6); i++) puff(p.clone().add(V(rnd(-0.35, 0.35), rnd(0, 0.5), rnd(-0.35, 0.35))), V(rnd(-0.6, 0.6), rnd(0.6, 1.5), rnd(-0.6, 0.6)), 0x3c322c, rnd(0.3, 0.45) * k, rnd(0.7, 1.2), 1.6, near ? 0.2 : 0.4); };
      bloom(p, FLAMES, 0.2 * k, 0.72 * k, 0.42, V(0, 0.18, 0), { cut: 0.16 }, smoke); for (let i = 0; i < 6; i++) { const a = i * 1.047 + rnd(-0.3, 0.3); bloom(p, FLAMES, 0.12 * k, rnd(0.3, 0.46) * k, rnd(0.34, 0.56), V(Math.cos(a) * rnd(0.45, 0.75), rnd(-0.15, 0.7), Math.sin(a) * rnd(0.45, 0.75)).multiplyScalar(k)); }
      for (let i = 0; i < 16; i++) { const a = rnd(0, 6.283), v = rnd(2.5, 6.5) * k; puff(p, V(Math.cos(a) * v, rnd(0, 4.5), Math.sin(a) * v), Math.random() < 0.5 ? 0xffd070 : 0xff8a30, rnd(0.035, 0.075), rnd(0.4, 0.8), 0.1, 1, true); }
      burst(p, 10, 0xffb04a, 5.5, 0.03, true); wave(p, 0xffc07a, 1.6 * big, 0.36);
    }
    function flare(at) { for (let i = 0; i < 4; i++) bloom(at, FLAMES, 0.12, rnd(0.26, 0.44), rnd(0.3, 0.45), V(rnd(-0.4, 0.4), rnd(0.1, 0.6), rnd(-0.4, 0.4))); for (let i = 0; i < 9; i++) puff(at, V(rnd(-2, 2), rnd(0.5, 3), rnd(-2, 2)), 0xffa040, rnd(0.03, 0.07), rnd(0.35, 0.7), 0.1, 1, true); puff(at, V(0, 0.8, 0), 0x4a3a30, 0.4, 1, 1.8, 0.35); }      // 地面や木に当たった火球は、爆発せずに燃え散る
    const chips = []; function shatter(at, near, big = 1, root = false) {      // 氷が砕ける。root なら、足もとから氷の柱も突き出す
      const p = near ? inFront(at, 1.6, 0.8) : at, n = Math.round((near ? 6 : 10) * big); for (let i = 0; i < n; i++) { const o = lift(new THREE.Mesh(chipGeo, iceMat)); o.position.copy(p); o.scale.setScalar(rnd(0.12, 0.34)); o.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); scene.add(o); chips.push({ o, s: o.scale.x, v: V(rnd(-1, 1), rnd(0.1, 1.5), rnd(-1, 1)).multiplyScalar(rnd(1.6, 4.2)), w: rnd(-14, 14), t: 0, life: rnd(0.7, 1.2) }); }
      while (chips.length > 60) chips.shift().o.removeFromParent();
      for (let i = 0; i < 7 * big; i++) puff(p, V(rnd(-1.7, 1.7), rnd(-0.3, 1.4), rnd(-1.7, 1.7)), 0xffffff, rnd(0.08, 0.17), rnd(0.6, 1), 0.3, 1, false, flakeTex); for (let i = 0; i < 4; i++) puff(p, V(rnd(-1.2, 1.2), rnd(-0.3, 0.6), rnd(-1.2, 1.2)), 0xe6f6ff, 0.26, 0.8, 2, near ? 0.25 : 0.5); wave(p, 0xd6f3ff, 0.55 * big, 0.26, 0, false);
      if (!root) return; const x = p.x, z = p.z, y = highAt(x, z), turn = rnd(0, 6), m = new THREE.MeshBasicMaterial({ map: frostTex, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), out = k => clamp(k / 0.07) * clamp((1 - k) / 0.25);
      flashOf(pool, m, 2.6, (o, k) => { o.position.set(x, y + 0.03, z); o.rotation.y = turn; o.scale.setScalar(0.5 + 0.65 * clamp(k / 0.1)); m.opacity = 0.9 * out(k); }); if (spikes > 3) return; spikes++;
      flashOf(spikeGeo, iceMat.clone(), 1.5, (o, k) => { const g = clamp(k / 0.09), b = 1 + 0.25 * Math.sin(g * Math.PI); o.position.set(x, y - 0.05, z); o.rotation.y = turn; const s = 0.62 * out(k) * b; o.scale.set(s, Math.max(0.001, s * (near ? 0.6 : 1)), s); }, () => { spikes--; for (let i = 0; i < 5; i++) puff(V(x + rnd(-0.3, 0.3), y + rnd(0.1, 0.4), z + rnd(-0.3, 0.3)), V(rnd(-0.5, 0.5), rnd(0, 0.6), rnd(-0.5, 0.5)), 0xffffff, 0.1, 0.6, 0.3, 0.9, false, flakeTex); });
    }
    let spikes = 0;
    function gust(at, near, big = 1) {      // 気弾が弾ける。輪が広がり、風が渦を巻いて土ぼこりが走る
      const p = near ? inFront(at, 1.8, 0.8) : at, low = onGround(p.x, 0.06, p.z); puff(p, V(0, 0, 0), 0xc8ffe8, 1.1 * big, 0.16, 1.2, near ? 0.4 : 0.85, true); bloom(p, JADE, 0.15, 0.62 * big, 0.3, V(0, 0, 0), { rim: -1, twist: 6, cut: 0.4 });
      wave(p, 0xa5ffdc, 0.95 * big, 0.3, 0, false); wave(p, 0xc4f7e2, 1.7 * big, 0.42); for (let i = 0; i < 3; i++) { const m = windMat.clone(), r = [rnd(0, 6), rnd(0, 6)]; lift(flashOf(wind, m, 0.34, (o, k) => { o.position.copy(p); o.rotation.set(r[0] + k * 3, r[1] + k * 5, 0); o.scale.setScalar((0.25 + 0.75 * k) * big); m.opacity = 0.9 * (1 - k); })); }
      for (let i = 0; i < 14; i++) { const a = i / 14 * 6.283; puff(low, V(Math.cos(a) * 5.5, 0.4, Math.sin(a) * 5.5), i % 2 ? 0x8ff0c8 : 0xcdbb98, 0.24, 0.45, 1.8, 0.5); }
    }
    /* ---------- 手元で育つ姿。詠んでいる間、札の先に出す ---------- */
    const seeds = new Map(); function charge(f, i, k, p) { let e = seeds.get(f.id); if (e && (e.i !== i || k === null)) { done(e.o); seeds.delete(f.id); e = 0; } if (k === null) return; if (!e) { e = { i, o: make[i]() }; if (i === FIRE) for (const q of e.o.children) if (q.material.uniforms) q.material.uniforms.tail.value *= 0.45; scene.add(e.o); seeds.set(f.id, e); } e.o.position.copy(p); const s = (0.15 + 0.6 * k) * clamp(p.distanceTo(camera.position) / 1.6, 0.32, i === KI ? 1 : 2); e.o.scale.setScalar(s); if (i === FIRE) e.o.quaternion.set(0, 0, 0, 1); else e.o.rotation.y = now.value * 5; }
    function step(dt) {
      now.value = (now.value + dt) % 600; for (const e of seeds.values()) whirl(e.o, dt);
      for (let i = chips.length - 1; i >= 0; i--) { const c = chips[i], p = c.o.position, g = highAt(p.x, p.z) + 0.03; c.t += dt; if (c.t >= c.life) { c.o.removeFromParent(); chips.splice(i, 1); continue; } c.v.y -= 11 * dt; p.addScaledVector(c.v, dt); if (p.y < g) { p.y = g; c.v.set(c.v.x * 0.5, Math.abs(c.v.y) * 0.3, c.v.z * 0.5); c.w *= 0.5; } c.o.rotation.x += c.w * dt; c.o.rotation.z += c.w * 0.6 * dt; c.o.scale.setScalar(c.s * clamp((c.life - c.t) / 0.25)); }
    }
    const clear = () => { for (const e of seeds.values()) done(e.o); seeds.clear(); for (const c of chips.splice(0)) c.o.removeFromParent(); spikes = 0; };
    // 起動してすぐ、見えない大きさで描いておくもの
    const samples = () => [...Object.values(make).map(f => f()), new THREE.Mesh(chipGeo, iceMat), new THREE.Mesh(waveGeo, sheen(0xffffff)), new THREE.Mesh(wallGeo(), wallMat()), new THREE.Sprite(new THREE.SpriteMaterial({ map: flakeTex, transparent: true, depthWrite: false })), shine(0, 0xffffff), new THREE.Mesh(pool, new THREE.MeshBasicMaterial({ map: frostTex, transparent: true, depthWrite: false, polygonOffset: true }))];
    return { inFrontOf: (n, f) => { over = n; f(); over = 0; }, make: i => make[i](), has, done, whirl, trail, explode, inferno, flare, shatter, gust, charge, step, clear, shine: i => shine(i, GLOW[i]), samples };
  };
})();
