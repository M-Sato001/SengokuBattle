/* 合戦で戦う足軽たち。部品ごとに全員分をまとめて描くので、人数のわりに軽い。
   使い方: const crowd = Crowd({ THREE, M, S, scene, camera, limb, shoulder, elbow, gait, strideOf, hipAim, twistOf, groundY, slopeAt, sinkOn, EX, Pose, gripAt, drop })
   shoulder から twistOf までは、関節の計算。slopeAt と sinkOn は、足元の坂。大将の体と同じもの
   arms(名前) は、弓・銃・矢を1つの形にまとめたもの（銃撃戦だけで使う）
   Pose は武器の姿勢の計算、drop は倒れた体を物理演算に渡す関数（画面側で用意する） */
(function (root) {
  'use strict';
  root.Crowd = function ({ THREE, M, S, scene, camera, limb, shoulder, elbow, gait, strideOf, hipAim, twistOf, groundY, slopeAt, sinkOn, EX, Pose, gripAt, drop, arms }) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), UP = V(0, 1, 0);
    // ROOM: 片方の軍の人数の上限（画面で選べる最大）
    const ROOM = 20, PARTS = ['torso', 'head', 'hat', 'uL', 'lL', 'uR', 'lR', 'tL', 'sL', 'fL', 'tR', 'sR', 'fR', 'spear'], FEET = { fL: 'sL', fR: 'sR' };
    const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), shiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.15 });
    const SPECK = new THREE.Matrix4().makeScale(0.0005, 0.0005, 0.0005); let used = false;      // 最初の合戦の頭で止まらないよう、それまでは見えない大きさで1人ずつ描いておく
    const sides = [{ color: 0x8f1f18, sign: -1 }, { color: 0x23406b, sign: 1 }].map(o => {
      const g = M.crowdAshigaru(o.color), geo = { torso: g.torso, head: g.head, hat: g.hat, uL: g.uarm, uR: g.uarm, lL: g.farmL, lR: g.farmR, tL: g.thigh, tR: g.thigh, sL: g.shin, sR: g.shin, fL: g.foot, fR: g.foot, spear: g.spear }, mesh = {};
      for (const k of PARTS) { const m = mesh[k] = new THREE.InstancedMesh(geo[k], k === 'head' ? skin : k === 'hat' || k === 'spear' ? shiny : body, ROOM); m.frustumCulled = false; m.castShadow = k !== 'head'; m.receiveShadow = k !== 'head'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setMatrixAt(0, SPECK); scene.add(m); }
      mesh.head.setColorAt(0, new THREE.Color(1, 1, 1)); mesh.head.setMorphAt(0, { morphTargetInfluences: M.MORPHS.map(() => 0) });      // 全員分の枠を先に取る。数を1に減らすのは、そのあと
      for (const k of PARTS) mesh[k].count = 1;
      return { ...o, mesh, looks: { ashigaru: geo } };
    });
    /* 銃撃戦の支度。体を身分に合わせ、弓と銃を持たせる。初めて使うときに作る。弦は1張りにつき2本の線で、引いた所で折れる */
    const far2 = {}, cordAt = new THREE.Matrix4(), ENDS = [V(0, -0.7147, 0.1319), V(0, 1.4291, 0.1223)], REST = V(0, 0.03, 0.135), SLOT = V(0.014, 0.035, 0), W4 = ['bow', 'gun', 'cord', 'arrow'];
    const lookOf = (s, kind) => s.looks[kind] ??= (() => { const a = s.looks.ashigaru, g = M.crowdSamurai(s.color, { torso: a.torso, head: a.head, hat: a.hat, uarm: a.uL, farmL: a.lL, farmR: a.lR, thigh: a.tL, shin: a.sL, foot: a.fL }); return { ...a, torso: g.torso, hat: g.hat, uL: g.uarm, uR: g.uarm, lL: g.farmL, lR: g.farmR, sL: g.shin, sR: g.shin }; })();
    function dress(kind) { for (const s of sides) { const l = lookOf(s, kind); for (const k in l) s.mesh[k].geometry = l[k]; } }
    function* supply() {      // 少しずつ作る。描く準備のために、作った物を1つずつ返す
      for (const s of sides) { lookOf(s, 'samurai'); yield; } for (const k of W4) { if (far2[k]) continue; const n = k === 'cord' ? ROOM * 4 : ROOM * 2, m = far2[k] = new THREE.InstancedMesh(k === 'cord' ? new THREE.CylinderGeometry(0.0022, 0.0022, 1, 4) : arms(k), k === 'cord' ? new THREE.MeshStandardMaterial({ color: 0xe9e0cc, roughness: 0.9 }) : shiny, n); m.frustumCulled = false; m.castShadow = k !== 'cord'; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.visible = false; scene.add(m); yield m; }
    }
    const between = (m, a, b) => { const v = b.clone().sub(a), l = v.length(); return m.compose(a.clone().addScaledVector(v, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, v.normalize()), V(1, l, 1)); };
    function wield(u, world) {      // 弓か銃を、手の位置に描く
      const k = u.f?.weapon === 'bow' || u.held === 'bow' ? 'bow' : 'gun'; if (u.f && !u.bones && !u.down) u.held = u.f.weapon; const m = far2[u.held] || far2[k]; m.setMatrixAt(m.count++, world); if (u.held !== 'bow') return;
      const nock = u.bones || u.down || !u.pose.nock ? REST : u.pose.nock.clone().sub(u.pose.hand).applyQuaternion(u.pose.q.clone().invert()); for (const e of ENDS) far2.cord.setMatrixAt(far2.cord.count++, between(cordAt, nock, e).premultiply(world));
      if (u.bones || u.down || !u.pose.nocked) return; const v = SLOT.clone().sub(nock).normalize(); cordAt.compose(nock.clone().addScaledVector(v, 0.15), new THREE.Quaternion().setFromUnitVectors(UP, v), one); far2.arrow.setMatrixAt(far2.arrow.count++, cordAt.premultiply(world));
    }

    // 1人分の骨組み。全員で使い回し、計算した位置だけを写し取る
    const rig = {}, rootO = new THREE.Object3D(), tilt = new THREE.Object3D(); rootO.add(tilt); rootO.rotation.order = 'YXZ';
    for (const k of PARTS) { rig[k] = new THREE.Object3D(); if (k !== 'spear') tilt.add(rig[k]); } rig.head.add(rig.hat); tilt.add(rig.spear); rig.head.rotation.order = 'YXZ';

    const units = [];
    const body0 = (side, s) => ({ side, s, tone: new THREE.Color(1, 1, 1), ph: rnd(0, 6.28), w: {}, hl: V(-0.26, 0.8, -0.06), hr: V(0.31, 1.13, -0.3), p: V(0, 0, 0), q: new THREE.Quaternion(), v: V(0, 0, 0), spin: V(0, 0, 0), mood: 'idle', moodT: 0, wait: 0, next: null, lean: 0, hop: 0, walk: rnd(0, 6), run: 0, fall: 0, trip: 0, spear: true, gone: false, blink: rnd(1, 4) });
    let far = 62, lane = 0;      // far: 逃げた者が消える遠さ  lane: 逃げ道の幅の半分（城の門へ抜けるとき。0 なら自由）
    // fight の足軽たちを並べる。渡さなければ（タイトルやステージの絵）、誰もいない
    let siege = false;
    function reset(fight, place) {
      siege = !!fight?.war; dress(siege ? fight.a.kind : 'ashigaru'); if (siege) for (const _ of supply()); for (const k in far2) { far2[k].count = 0; far2[k].visible = siege; }
      far = place?.limit || 62; lane = place?.lane || 0; units.length = 0; for (const s of sides) for (const p of PARTS) s.mesh[p].visible = !used;
      if (fight) for (const f of fight.all) if (f !== fight.a && f !== fight.b) {
        const s = f.team ? 0 : 1; units.push(Object.assign(body0(sides[s], s), { id: f.id, f, x: f.x, z: f.z, yaw: f.yaw, bones: null, pins: [], act: null, actT: 0, tip: V(0, 0, 0), tipV: V(0, 0, 0), nod: V(0, 0, 0), nodV: V(0, 0, 0), hipY: -0.25, step: 0.12, pose: new Pose(), sp: V(0, 0, 0), sq: new THREE.Quaternion() })); }
    }
    const unit = id => units.find(u => u.id === id), standing = s => units.filter(u => u.s === s && !u.bones && !u.down && !u.gone).length;
    // 戦っている者への合図。kick はのけぞり、face は一瞬の表情
    const kick = (u, x, z, k = 1) => { u.tipV.x += z * 9 * k; u.tipV.z -= x * 9 * k; u.nodV.set(rnd(-1, 3.5) * k, rnd(-9, 9) * k, rnd(-8, 8) * k); };
    const face = (u, name, time) => { u.act = name; u.actT = time; };
    // 勝負がついたあと、生き残った者は戦いをやめて、喜んだり逃げたりする
    function release() { for (const u of units) if (u.f && !u.bones && !u.down) u.f = null; }
    function fell(u, push) { if (!u.f || u.bones || u.down) return; stance(u, 0, u.last || 0); rootO.updateMatrixWorld(true); const f = u.f; face(u, 'dead', 9); u.dead = 0;
      const parts = {}; for (const k of PARTS) if (!FEET[k]) { const o = parts[k] = { p: V(0, 0, 0), q: new THREE.Quaternion() }; rig[k].matrixWorld.decompose(o.p, o.q, one); } u.feet = {}; for (const k in FEET) u.feet[k] = rig[FEET[k]].matrixWorld.clone().invert().multiply(rig[k].matrixWorld);      // 足は、すねに付いて動く
      u.bones = drop(parts, f, push) ? parts : null; u.down = !u.bones; }
    const one = V(1, 1, 1);
    // 倒れた自分に代わって、味方 id の体に乗り移った。その味方の体は、自分が倒れた所 (x, z) に横たわる
    function swapBody(id, x, z) { const u = unit(id); if (!u) return; Object.assign(u, { x, z, down: true, fall: 0.99, dead: 9, pins: [] }); u.f = { ...u.f, x, z, vx: 0, vz: 0, state: 'dead', hp: 0, low: 0 }; }

    // 勝負がついたあとの反応を頼む（gasp・victory・flee）。人によって少しずつ遅れて伝わる
    function mood(side, name, time, chance = 1, spread = 0.25) { for (const u of units) if (u.s === side && !u.f && u.mood !== 'flee' && u.next?.name !== 'flee' && Math.random() < chance) { u.next = { name, time }; u.wait = rnd(0, spread); } }
    function begin(u, m) {
      u.mood = m.name; u.moodT = m.time; u.t = 0;
      if (m.name === 'flee') { u.fleeA = Math.atan2(u.x * 0.4, u.side.sign * 9) + rnd(-0.7, 0.7); u.pace = rnd(4.6, 6.6); u.trip = Math.random() < 0.25 ? rnd(0.5, 1.6) : 0; u.lost = Math.random() < 0.15 ? 0.9 : 0;
        if (u.spear) { u.spear = false; u.p.set(u.x, groundY(u.x, u.z) + 1.4, u.z); u.q.setFromAxisAngle(UP, u.yaw); u.v.set(rnd(-1.5, 1.5), rnd(2, 4), rnd(-1.5, 1.5)); u.spin.set(rnd(-5, 5), rnd(-2, 2), rnd(-5, 5)); } }
    }

    // 手がこぶしごと前腕に付いているので、ひじから握りまでを1本の骨として曲げる
    const UA = 0.28, FA = 0.25, FIST = 0.078, leg3 = [[-1, 'tL', 'sL', 'fL'], [1, 'tR', 'sR', 'fR']];
    function reach(U, L, A, at, g, z) { const sh = shoulder(A, at, UA + FA + FIST), { E, H } = limb(U, L, sh, at, UA, FA + FIST, elbow(sh, at, g), V(g, 0.15, 0.1), z); L.position.copy(H).sub(E).normalize().multiplyScalar(FA / 2).add(E); }
    function stand(o) { for (const [g, T, C, F] of leg3) { const e = gait(g, o); if (o.air) e.B.y += o.air; const { H } = limb(rig[T], rig[C], e.A, e.B, 0.41, 0.39, e.pole, e.thigh, e.shin); rig[F].position.copy(H); rig[F].quaternion.copy(e.q); } }
    /* 戦っている足軽の姿勢。槍の動きは大将と同じ計算を使う */
    function stance(u, dt, t) {
      const f = u.f, T = t + u.ph, s = Math.sin(f.yaw), c = Math.cos(f.yaw), side = f.vx * c - f.vz * s, fwd = -f.vx * s - f.vz * c, sp = Math.hypot(side, fwd), cl = S.clamp; u.last = t; u.x = f.x; u.z = f.z; u.yaw = f.yaw;
      const reel = f.state === 'stagger' && f.stun > 0.5 ? Math.sin(Math.PI * Math.min(1, f.t / f.stun * 0.9 + 0.12)) : 0, scared = f.hp / f.stats.hp < 0.35 ? 1 : 0; u.reel = reel; u.scared = scared;
      u.walk += dt * (2.2 + sp * 2.1) * (sp > 0.15 ? 1 : 0) + (reel ? dt * 15 : 0);
      u.tipV.addScaledVector(u.tip, -140 * dt).multiplyScalar(Math.exp(-9 * dt)); u.tip.addScaledVector(u.tipV, dt); u.nodV.addScaledVector(u.nod, -170 * dt).multiplyScalar(Math.exp(-7 * dt)); u.nod.addScaledVector(u.nodV, dt);
      const lx = u.tip.x * c - u.tip.z * s, lz = u.tip.x * s + u.tip.z * c; u.pose.update(f, dt, T); const pose = u.pose, on = f.state === 'strike' || f.state === 'ready' || f.fx.brace > 0;      // on: 腰を落とす
      const hop = f.y - f.g, slope = hop ? null : slopeAt(f.x, f.z, f.yaw); rootO.position.set(f.x, groundY(f.x, f.z) + hop, f.z); rootO.rotation.y = f.yaw; tilt.position.y = u.down ? 0.12 * u.fall : 0;
      tilt.rotation.set(cl(lx, -0.7, 0.7) - fwd * 0.03 + reel * 0.34 - (u.down ? u.fall * 1.45 : 0) - (on ? 0.1 : 0), 0, cl(lz, -0.7, 0.7) - side * 0.025 + reel * 0.2 * Math.sin(t * 15));
      const run = Math.min(1, sp / 2.5), drop = (Math.abs(Math.cos(u.walk)) * 0.035 - 0.03) * run + Math.sin(T * 2.1) * 0.006 + scared * 0.004 * Math.sin(t * 47) - scared * 0.03 - (on ? 0.06 : 0) * (1 - run) - 0.015 - LOW * (u.down ? 0 : f.low) - (slope ? sinkOn(slope, strideOf(sp)) : 0), twist = twistOf(pose) + 0.09 * run * Math.sin(u.walk) * (fwd < 0 ? -1 : 1), chest = V(0, 1.32 + drop, 0), h = pose.hand.clone().add(chest), d = pose.d;
      rig.torso.position.set(0, 1.12 + drop, 0); rig.torso.rotation.set(-0.06, twist, 0); rig.head.position.set(0, 1.585 + drop, -0.03); rig.head.rotation.set(cl(u.nod.x, -0.5, 0.6) - reel * 0.3, twist * 0.1 + cl(u.nod.y, -0.6, 0.6), cl(u.nod.z, -0.5, 0.5)); rig.hat.position.y = 0.1 + Math.min(0.05, Math.abs(u.nod.x) * 0.1);

      if (pose.raw) {      // 弓と銃。銃は右手が握り、弓は左手が握って右手で引く
        rig.spear.position.copy(h); rig.spear.quaternion.copy(pose.q); const food = f.state === 'use' ? 1 : 0; u.eat = (u.eat || 0) + (food - (u.eat || 0)) * (1 - Math.exp(-14 * dt));
        for (const [g, U, L, k] of [[-1, rig.uL, rig.lL, 0], [1, rig.uR, rig.lR, 1]]) { let [p, gd] = pose.grip(k, h); if (p !== h && k === (pose.weapon === 'bow' ? 1 : 0)) p = p.add(chest); if (!k && u.eat > 0.02) p = p.clone().lerp(S.ITEMS[f.using]?.throws ? V(-0.34, 1.8 + drop, 0.05) : V(-0.07, 1.47 + drop, -0.24), u.eat); reach(U, L, V(g * 0.166, 0.015, 0).applyAxisAngle(UP, twist).add(chest), p, g, gd); (k ? u.hr : u.hl).copy(p); }
      } else {
      rig.spear.position.copy(h).addScaledVector(d, 0.5); rig.spear.quaternion.copy(pose.q);
      for (const [g, U, L, k] of [[-1, rig.uL, rig.lL, 0], [1, rig.uR, rig.lR, 1]]) { const at = h.clone().addScaledVector(d, gripAt(pose, k)); reach(U, L, V(g * 0.166, 0.015, 0).applyAxisAngle(UP, twist).add(chest), at, g, d); (k ? u.hr : u.hl).copy(at); }
      }
      const ease = 1 - Math.exp(-10 * dt); u.hipY += (twist * 0.6 * (1 - run) + hipAim(side, fwd, sp) - u.hipY) * ease; u.step += ((on ? 0.17 : 0.12) - u.step) * ease;
      stand({ walk: u.walk, side, fwd, k: Math.max(run, reel * 0.8), amp: Math.max(strideOf(sp), reel * 0.24), lift: 0.05 + 0.13 * run, lead: -1, gap: u.step, wide: 0.14, y: 0.86 + drop, hipY: u.hipY, heel: 0.22, air: hop > 0 ? 0.12 : 0, slope });
      u.sp.copy(rig.spear.position); u.sq.copy(rig.spear.quaternion);
    }
    const LOW = 0.6;      // 塀の陰で、体がこれだけ下がる（m）
    const mood2 = u => { const f = u.f; return u.actT > 0 ? u.act : f.state === 'strike' ? 'yell' : f.state === 'ready' ? 'aim' : u.reel ? 'shock' : f.guard ? 'guard' : f.burnT > 0 ? 'hurt' : f.fx.zeal > 0 ? 'yell' : f.fx.brace > 0 ? 'aim' : u.scared ? 'weak' : 'calm'; };

    const FACE = { idle: 'calm', gasp: 'shock', flee: 'shock', victory: 'laugh' };
    const dummy = { morphTargetInfluences: M.MORPHS.map(() => 0) }, HL = V(0, 0, 0), HR = V(0, 0, 0), dq = new THREE.Quaternion(), eul = new THREE.Euler();
    const eyeP = V(0, 0, 0), eyeD = V(0, 0, 0), mat4 = new THREE.Matrix4(); let cosV = 0;
    const inView = (x, z) => { const vx = x - eyeP.x, vz = z - eyeP.z, d = Math.hypot(vx, vz); return d < 3.5 || vx * eyeD.x + vz * eyeD.z > d * cosV - 1.2; };
    const morph = (u, e, dt) => M.MORPHS.forEach((n, q) => { u.w[n] = (u.w[n] || 0) + ((e[n] || 0) - (u.w[n] || 0)) * (1 - Math.exp(-(u.f ? 24 : 16) * dt)); dummy.morphTargetInfluences[q] = u.w[n]; });
    function war(u, M_, dt, t) {      // 戦っている者と、倒れた者を描く
      u.actT -= dt; if (u.down) u.fall = Math.min(1, u.fall + dt * 2.4); const dead = u.bones || u.down; if (dead) u.dead += dt; if (!u.bones) stance(u, dt, t);
      const at = u.bones ? u.bones.torso.p : u, seen = u.seen = inView(at.x, at.z); if (u.bones) { u.x = at.x; u.z = at.z; } if (!seen) return;
      morph(u, EX[dead ? (u.dead < 1.1 ? 'dead' : 'gone') : mood2(u)], dt); if (!dead && t > u.blink) { if (t > u.blink + 0.14) u.blink = t + rnd(1.5, 5); else dummy.morphTargetInfluences[1] = 1; }
      const j = u.side.n++; M_.head.setMorphAt(j, dummy); M_.head.setColorAt(j, u.tone); if (!u.bones) rootO.updateMatrixWorld(true);
      if (siege) wield(u, u.bones ? mat4.compose(u.bones.spear.p, u.bones.spear.q, one).clone() : rig.spear.matrixWorld.clone());
      for (const p of PARTS) if (!siege || p !== 'spear') M_[p].setMatrixAt(p === 'spear' ? u.side.ns++ : j, u.bones ? FEET[p] ? mat4.compose(u.bones[FEET[p]].p, u.bones[FEET[p]].q, one).multiply(u.feet[p]) : mat4.compose(u.bones[p].p, u.bones[p].q, one) : rig[p].matrixWorld);
      for (const o of u.pins) { mat4.copy(u.bones ? mat4.compose(u.bones.torso.p, u.bones.torso.q, one) : rig.torso.matrixWorld).multiply(o.userData.pin); mat4.decompose(o.position, o.quaternion, o.scale); }
    }
    // 矢を体に刺しておく。o は場面に置いてある矢
    function pin(u, o) { if (!u.f) return; if (!u.bones) { stance(u, 0, u.last || 0); rootO.updateMatrixWorld(true); } o.updateMatrixWorld(true); o.userData.pin = (u.bones ? mat4.compose(u.bones.torso.p, u.bones.torso.q, one) : rig.torso.matrixWorld).clone().invert().multiply(o.matrixWorld); u.pins.push(o); }
    function update(dt, t, a, b) {
      // 描くのは、いまの視界に入りそうな者だけ。前から詰めて番号を振り直す
      camera.getWorldPosition(eyeP); camera.getWorldDirection(eyeD); eyeD.y = 0; eyeD.normalize(); used = true; cosV = Math.cos(Math.min(1.45, Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + 0.12));
      for (const s of sides) s.n = s.ns = 0; if (siege) for (const k of W4) far2[k].count = 0;
      for (const u of units) {
        const M_ = u.side.mesh; if (u.f || siege) { if (u.f) war(u, M_, dt, t); continue; }
        if (u.next && (u.wait -= dt) <= 0) { const n = u.next; u.next = null; begin(u, n); }
        u.t = (u.t || 0) + dt; if (u.mood !== 'idle' && u.mood !== 'flee' && u.t > u.moodT) u.mood = 'idle';
        const m = u.mood; let speed = 0, dir = u.yaw, lean = 0, hop = 0; const T = t * 1 + u.ph, k = 1 - Math.exp(-9 * dt), wave = Math.abs(Math.sin(T * 4.6));

        if (m === 'flee') {
          let A = u.fleeA + 0.35 * Math.sin(T * 2.2); if (u.t < u.lost) A += Math.PI * 0.8;      // あわてて逆へ走り出す者もいる
          dir = Math.atan2(-Math.sin(A), -Math.cos(A)); speed = u.t < 0.12 ? 0 : u.pace;
          const down = u.trip && u.t > u.trip && u.t < u.trip + 1.1; u.fall += ((down ? 1 : 0) - u.fall) * (1 - Math.exp(-(down ? 13 : 7) * dt)); if (u.fall > 0.25) speed *= 0.12;
          lean = 0.22; HL.set(-0.3 + 0.12 * Math.sin(T * 17), 1.78, -0.12 + 0.14 * Math.cos(T * 15)); HR.set(0.3 + 0.12 * Math.sin(T * 16 + 2), 1.78, -0.12 + 0.14 * Math.cos(T * 18));
        } else {
          dir = Math.atan2(u.x - (a.x + b.x) / 2, u.z - (a.z + b.z) / 2);      // 大将どうしの方を向く
          HL.set(-0.26, 0.8 + 0.006 * Math.sin(T * 2), -0.06); HR.set(0.31, 1.13, -0.3);
          if (m === 'gasp') { lean = -0.27; hop = u.t < 0.3 ? 0.26 * Math.sin(u.t / 0.3 * Math.PI) : 0; HL.set(-0.12, 1.5, -0.3); }
          else if (m === 'victory') { const beat = Math.pow(Math.abs(Math.sin(t * 3.1)), 0.6); hop = 0.2 * beat; HR.set(0.27, 1.32 + 0.42 * beat, -0.2); HL.set(-0.27, 1.3 + 0.48 * beat, -0.16); lean = -0.06; }
        }
        // 走る、向きを変える
        if (m === 'flee') { u.x += -Math.sin(dir) * speed * dt; u.z += -Math.cos(dir) * speed * dt; if (lane && Math.abs(u.z) > 21) u.x = S.clamp(u.x, -lane, lane); if (Math.hypot(u.x, u.z) > far) u.gone = true; }
        u.yaw = S.wrap(u.yaw + S.clamp(S.wrap(dir - u.yaw), -9 * dt, 9 * dt)); u.run += (Math.abs(speed) - u.run) * k; u.walk += dt * (u.run > 0.2 ? 3 + u.run * 2.1 : 0);
        u.lean += (lean - u.lean) * k; u.hop += (hop - u.hop) * (1 - Math.exp(-25 * dt)); u.hl.lerp(HL, k); u.hr.lerp(HR, k);

        const e = EX[FACE[m]]; morph(u, e, dt);
        const seen = u.seen = !u.gone && inView(u.x, u.z);
        if (e === EX.laugh) dummy.morphTargetInfluences[0] *= 0.45 + 0.55 * wave; if (t > u.blink) { if (t > u.blink + 0.14) u.blink = t + rnd(1.5, 5); else dummy.morphTargetInfluences[1] = 1; }

        if (seen) {
          const j = u.side.n++; let slope; M_.head.setMorphAt(j, dummy); M_.head.setColorAt(j, u.tone);
          const run = Math.min(1, u.run / 2.4), drop = Math.abs(Math.cos(u.walk)) * 0.045 * run - 0.05 * run + 0.006 * Math.sin(T * 1.9) - sinkOn(slope = slopeAt(u.x, u.z, u.yaw), 0.36 * run);
          rootO.position.set(u.x, groundY(u.x, u.z) + u.hop, u.z); rootO.rotation.y = u.yaw;
          tilt.position.y = -0.0 + u.fall * 0.12; tilt.rotation.x = -u.lean - u.fall * 1.32; tilt.rotation.z = 0.02 * Math.sin(T * 0.9);
          rig.torso.position.set(0, 1.12 + drop, 0); rig.head.position.set(0, 1.585 + drop, -0.02 - 0.03 * run); rig.head.rotation.set(m === 'flee' ? 0.25 : 0.03 * Math.sin(T), m === 'idle' ? 0.12 * Math.sin(T * 0.6) : 0, m === 'flee' ? 0.14 * Math.sin(T * 13) : 0); rig.hat.position.y = 0.1 + (m === 'gasp' ? 0.05 * Math.max(0, 1 - u.t * 3) : 0) + 0.02 * run * Math.abs(Math.sin(u.walk));
          for (const [g, U, L, h] of [[-1, rig.uL, rig.lL, u.hl], [1, rig.uR, rig.lR, u.hr]]) { const at = h.clone(); at.y += drop; reach(U, L, V(g * 0.166, 1.335 + drop, 0), at, g, g > 0 && u.spear ? UP : V(0, 0.5, -1).lerp(UP, S.clamp((h.y - 1) * 3, 0, 1))); }
          stand({ walk: u.walk, side: 0, fwd: speed || 1, k: run, amp: 0.36 * run, lift: 0.06 + 0.16 * run, lead: -1, gap: 0.045, wide: 0.115, y: 0.86 + drop, hipY: 0, heel: 0, slope });
          rig.torso.rotation.set(0, 0, 0); rig.hat.rotation.set(0, 0, 0);
          if (u.spear) { rig.spear.position.copy(u.hr); rig.spear.position.y += drop; rig.spear.rotation.set(m === 'victory' ? -0.12 : 0.02, 0, 0.03); rig.spear.position.copy(u.sp.lerp(rig.spear.position, k)); rig.spear.quaternion.copy(u.sq.slerp(rig.spear.quaternion, k)); }
          rootO.updateMatrixWorld(true); for (const p of PARTS) if (p !== 'spear') M_[p].setMatrixAt(j, rig[p].matrixWorld); if (u.spear) M_.spear.setMatrixAt(u.side.ns++, rig.spear.matrixWorld);
        }
        if (!u.spear) {      // 放り出した槍
          const gy = groundY(u.p.x, u.p.z) + 0.03; u.v.y -= 9.8 * dt; u.p.addScaledVector(u.v, dt);
          if (u.p.y < gy + 0.02) { u.p.y = gy; u.v.multiplyScalar(0.2); u.v.y = Math.abs(u.v.y) > 0.4 ? Math.abs(u.v.y) : 0; u.spin.multiplyScalar(0.5); const up = UP.clone().applyQuaternion(u.q), flat = V(up.x, 0, up.z); if (flat.lengthSq() < 0.01) flat.set(1, 0, 0); u.q.premultiply(dq.setFromUnitVectors(up, flat.normalize())); u.spin.set(0, u.spin.y * 0.5, 0); }
          else { dq.setFromEuler(eul.set(u.spin.x * dt, u.spin.y * dt, u.spin.z * dt)); u.q.premultiply(dq); }
          M_.spear.setMatrixAt(u.side.ns++, rootO.matrix.compose(u.p, u.q, V(1, 1, 1)));
        }
      }
      for (const s of sides) { for (const p of PARTS) { const m = s.mesh[p]; m.count = p === 'spear' ? s.ns : s.n; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; } s.mesh.head.instanceColor.needsUpdate = true; if (s.mesh.head.morphTexture) s.mesh.head.morphTexture.needsUpdate = true; }
      if (siege) for (const k of W4) { far2[k].visible = far2[k].count > 0; far2[k].instanceMatrix.needsUpdate = true; }
    }
    reset();
    return { shiny, supply, units, reset, mood, update, sides, unit, standing, kick, face, release, fell, pin, swapBody };
  };
})(window);
