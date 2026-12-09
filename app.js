/* ═══════════════════════════════════════════════════════════════
   一水千田｜功能卡 AR v3
   功能卡（6 種、20 張）的卡面印有 QR Code：
   掃 QR 開這個網頁 → 鏡頭對準功能卡 → 歷史人物站上卡牌 → 說出這張卡的效果＋一個示範動作
   實體卡面已經印了效果，AR 是額外的提示，不掃也能完整遊玩。

   v3 調整（依 12/9 簡報）
   - 只掃功能卡（不掃板塊）；6 種功能卡各一張辨識圖
   - 人物改用簡報的四位角色：張令紀、磯田謙雄、溫細妹、范姜羅
   - 四種示範動作：少付材料、抽卡、保護設施、多蓋一項
   - 掃不到也沒關係：「不開相機，直接看提示」列出 6 種功能卡
   - 卡面 QR Code 可以帶 ?card=代號，開網頁時就知道是哪一張
   - 拿掉語音、拿掉板塊

   檔案分區
   1. 設定（網站網址、AR 參數、6 種功能卡的內容）   ← 平常只改這裡
   2. 小工具
   3. 人物（四位角色的佔位外觀）＋示範動作＋外部 .glb
   4. ARCardManager：追蹤、緩衝、平滑跟隨、淡入淡出
   5. 收藏
   6. ARUI：畫面上的 2D 介面
   7. 桌機試看模式（?demo）
   8. 啟動
   ═══════════════════════════════════════════════════════════════ */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* ═══════════════════════════════════════════════════════════════
   1. 設定
   ═══════════════════════════════════════════════════════════════ */

/** 主題網站的網址（收藏清單會連過去）。留空＝收藏清單不顯示「到網站看」 */
const SITE_BASE = '';   // 例如 'https://你的帳號.github.io/yishui-site/'

const AR_SETTINGS = {
  // 6 張功能卡的圖，依順序用 MindAR 編譯器編成同一個檔案（順序＝targetIndex）
  targetSrc: './assets/targets.mind',
  lostGraceMs: 500,        // 失去追蹤後的緩衝：這段時間內找回就不中斷
  fadeMs: 250,             // 人物出現／消失的縮放時間
  followSharpness: 14,     // 人物跟隨速度：越大越跟手，越小越平滑
  faceCamera: true,        // 人物轉身面向鏡頭
  resetCooldownMs: 500,    // 按「重新掃描」後暫停偵測的時間
  scanTipsAfterMs: 8000,   // 掃描多久沒找到，就顯示排除提示
  mindar: { filterMinCF: 0.001, filterBeta: 1000, warmupTolerance: 5, missTolerance: 5 },
};

/**
 * 四位人物（依簡報「人物角色卡」）。look 是佔位外觀，正式版換 model（.glb）。
 */
const PEOPLE = {
  zhang: { name: '張令紀', role: '工程師', look: 'zhang', model: null },
  isoda: { name: '磯田謙雄', role: '工程師', look: 'isoda', model: null },
  wen: { name: '溫細妹', role: '在地工人', look: 'wen', model: null },
  fanjiang: { name: '范姜羅', role: '地方水利推動者', look: 'fanjiang', model: null },
};

/**
 * 6 種功能卡（依簡報「功能卡介紹」）。同一種的每張卡印同一張圖，所以只要 6 張辨識圖。
 *
 * id          卡面 QR Code 的代號：網址寫 index.html?card=gongfa，打開就知道是哪一張
 * person      PEOPLE 裡的哪一位
 * lines       第 1 句：這張卡的效果；第 2 句：容易搞錯的地方。規則定案前為示意
 * demo        kind：'discount' 少付材料｜'draw' 抽卡｜'shield' 保護設施｜'build' 多蓋一項
 * more        收藏後，玩完要去網站的哪一頁（相對於 SITE_BASE）
 */
const TARGETS = [
  {
    targetIndex: 0, id: 'gongfa', name: '工法改良', count: 4,
    image: './assets/cards/0_gongfa.png', person: 'zhang',
    lines: ['這次建設，可以少付 1 個材料！', '只能用在「建設」；修繕要少付材料，請用「技術指導」。'],
    demo: { kind: 'discount', label: '−1' },
    more: { title: '張令紀與桃園大圳的建設', path: 'story.html' },
  },
  {
    targetIndex: 1, id: 'buji', name: '材料補給', count: 4,
    image: './assets/cards/1_buji.png', person: 'wen',
    lines: ['到行動牌堆，找 1 張你需要的材料卡吧！', '先想好缺哪一種材料，再去拿。'],
    demo: { kind: 'draw', cards: 1, color: '#c8873f' },
    more: { title: '客家女性與大圳工程', path: 'story.html' },
  },
  {
    targetIndex: 2, id: 'diaodu', name: '工程調度', count: 3,
    image: './assets/cards/2_diaodu.png', person: 'zhang',
    lines: ['再抽 2 張行動卡，多一點選擇！', '抽的是行動卡，不是事件卡喔。'],
    demo: { kind: 'draw', cards: 2, color: '#3a68a0' },
    more: { title: '大圳工程怎麼規劃', path: 'story.html' },
  },
  {
    targetIndex: 3, id: 'bujiang', name: '結構補強', count: 3,
    image: './assets/cards/3_bujiang.png', person: 'isoda',
    lines: ['先替一處設施補強，損壞事件來了也不怕！', '只能擋下一次損壞事件。'],
    demo: { kind: 'shield' },
    more: { title: '磯田謙雄與水利修復', path: 'story.html' },
  },
  {
    targetIndex: 4, id: 'zhidao', name: '技術指導', count: 3,
    image: './assets/cards/4_zhidao.png', person: 'fanjiang',
    lines: ['這次修繕，可以少付 1 個材料。', '只能用在「修繕」；建設要少付材料，請用「工法改良」。'],
    demo: { kind: 'discount', label: '−1' },
    more: { title: '范姜羅與地方水利', path: 'story.html' },
  },
  {
    targetIndex: 5, id: 'gangong', name: '工程趕工', count: 3,
    image: './assets/cards/5_gangong.png', person: 'wen',
    lines: ['這回合可以多蓋一項設施！', '多蓋的那一項，材料還是要照付喔。'],
    demo: { kind: 'build', label: '+1' },
    more: { title: '一起趕工的在地工人', path: 'story.html' },
  },
];

/* ═══════════════════════════════════════════════════════════════
   2. 小工具
   ═══════════════════════════════════════════════════════════════ */

const $ = (id) => document.getElementById(id);
const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const IS_DEMO = params.has('demo');
const personOf = (t) => PEOPLE[t.person] || { name: '', role: '', look: 'zhang' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const store = {
  get(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 隱私模式時不記住也沒關係 */ } },
};

function disposeObject(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((m) => { m.map?.dispose(); m.dispose(); });
  });
}

function makeShadow(radius = 0.22) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 32),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.002;
  return m;
}

/** 立在空中的文字（例如「−1」），永遠面向鏡頭 */
function makeLabel(text, color = '#e8b84a') {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const g = cv.getContext('2d');
  g.font = '900 96px "Noto Sans TC", "PingFang TC", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 14; g.strokeStyle = '#14202c'; g.strokeText(text, 128, 68);
  g.fillStyle = color; g.fillText(text, 128, 68);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(0.24, 0.12, 1);
  return sprite;
}

/* ═══════════════════════════════════════════════════════════════
   3. 人物
   對外介面：{ root, isPlaying, playDemo(), stopDemo(), pause(), resume(), update(dt), dispose() }
   本地座標：+Y 朝上、+Z 面向鏡頭、腳底在原點
   ═══════════════════════════════════════════════════════════════ */

/** 四位人物的佔位外觀（依簡報的視覺設計方向） */
const LOOKS = {
  zhang: { body: 0x2c4f9e, skin: 0xf1c9a0, hair: 0x9a4a24, hat: 'cap', hatColor: 0x2c4f9e, band: 0xe8b84a, glasses: true, mustache: true, epaulettes: true },
  isoda: { body: 0x23395b, skin: 0xf3cfa8, hair: 0xc9ad6a, hat: null, glasses: true, tie: true },
  wen: { body: 0x8db7e3, skin: 0xf3cfa8, hair: 0x5a3420, hat: 'cone', hatColor: 0xd9b25c },
  fanjiang: { body: 0xd8cdb4, skin: 0xf1c9a0, hair: 0x9a9a9a, hat: null, glasses: true, mustache: true, vest: 0x6d6f72 },
};

function buildFigure(lookName) {
  const L = LOOKS[lookName] || LOOKS.zhang;
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const body = new THREE.Group();

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.4, 4, 16), mat(L.body));
  torso.position.y = 0.35;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), mat(L.skin));
  head.position.y = 0.82;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(L.hair));
  hair.position.y = 0.83;
  hair.rotation.x = -0.35;   // 往後梳，露出臉
  body.add(torso, head, hair);

  if (L.vest) {          // 背心（范姜羅）
    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.02), mat(L.vest));
    vest.position.set(0, 0.5, 0.15);
    body.add(vest);
  }
  if (L.tie) {           // 白襯衫＋領帶（磯田謙雄）
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.02), mat(0xf2f2f2));
    shirt.position.set(0, 0.57, 0.15);
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.022), mat(0x8a8f99));
    tie.position.set(0, 0.56, 0.155);
    body.add(shirt, tie);
  }
  if (L.epaulettes) {    // 金色肩章與鈕扣（張令紀）
    for (const x of [-0.15, 0.15]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.09), mat(0xe8b84a));
      ep.position.set(x, 0.64, 0);
      body.add(ep);
    }
    for (const y of [0.32, 0.42, 0.52]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), mat(0xe8b84a));
      b.position.set(0, y, 0.152);
      body.add(b);
    }
  }

  if (L.hat === 'cone') {           // 斗笠（溫細妹）
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.13, 32), mat(L.hatColor));
    hat.position.y = 0.96;
    body.add(hat);
  } else if (L.hat === 'cap') {     // 制服帽、金色帽帶、帽徽（張令紀）
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.08, 24), mat(L.hatColor));
    top.position.y = 0.96;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.132, 0.02, 24), mat(L.band));
    band.position.y = 0.935;
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.015, 24, 1, false, -Math.PI / 2, Math.PI), mat(0x111111));
    visor.position.set(0, 0.915, 0.09);
    const badge = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mat(L.band));
    badge.position.set(0, 0.97, 0.15);
    body.add(top, band, visor, badge);
  }

  const dark = mat(0x1a1a1a);
  for (const x of [-0.045, 0.045]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), dark);
    eye.position.set(x, 0.84, 0.12);
    body.add(eye);
    if (L.glasses) {
      const lens = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 20), dark);
      lens.position.set(x, 0.84, 0.125);
      body.add(lens);
    }
  }
  if (L.mustache) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, 0.01), dark);
    m.position.set(0, 0.79, 0.125);
    body.add(m);
  }

  // 手臂：轉軸在肩膀，示範時抬起指向畫面右側
  const shoulder = new THREE.Group();
  shoulder.position.set(0.17, 0.58, 0);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 12), mat(L.body));
  arm.position.y = -0.15;
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 8), mat(L.skin));
  hand.position.y = -0.31;
  shoulder.add(arm, hand);
  body.add(shoulder);

  return { body, shoulder };
}

/**
 * 示範動作。介面：{ group, duration, start(), step(t) }；step 回傳 true 代表結束。
 * 都放在人物右前方（畫面右側），座標以卡牌寬度＝1 計。
 */
const MATERIAL_COLORS = [0x7a4a26, 0x3a68a0, 0xb24030, 0xd6aa3c];   // 咖啡、藍、紅、黃（木製方塊）
const facilityMesh = () => {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.12), new THREE.MeshStandardMaterial({ color: 0x9c8a70 }));
  base.position.y = 0.035;
  const water = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.04), new THREE.MeshBasicMaterial({ color: 0x5ab4ff }));
  water.position.y = 0.075;
  g.add(base, water);
  return g;
};

const PROPS = {
  /** 少付材料：三顆方塊排好，其中一顆升起消失，出現「−1」 */
  discount(cfg) {
    const group = new THREE.Group();
    group.position.set(0.28, 0, 0.2);
    const cubes = [0, 1, 2].map((i) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS[i] }));
      c.position.set((i - 1) * 0.095, 0.035, 0);
      group.add(c);
      return c;
    });
    const label = makeLabel(cfg.label || '−1');
    group.add(label);
    const D = 2.2;
    return {
      group, duration: D + 0.8,
      start() {
        cubes.forEach((c, i) => { c.visible = true; c.scale.setScalar(1); c.position.y = 0.035; c.position.x = (i - 1) * 0.095; });
        label.visible = false;
      },
      step(t) {
        const pop = cubes[2];
        if (t < 0.6) { cubes.forEach((c, i) => c.scale.setScalar(smooth(t / 0.4 - i * 0.2) || 0.0001)); return false; }
        const u = (t - 0.6) / (D - 0.6);
        pop.position.y = 0.035 + smooth(u) * 0.22;
        pop.scale.setScalar(Math.max(1 - smooth((u - 0.5) * 2), 0.0001));
        label.visible = u > 0.45;
        label.position.set(pop.position.x, 0.2 + smooth(u) * 0.08, 0);
        return t >= D + 0.8;
      },
    };
  },

  /** 抽卡：卡從牌堆飛起來排成扇形（1 張或 2 張） */
  draw(cfg) {
    const group = new THREE.Group();
    group.position.set(0.3, 0, 0.18);
    const n = cfg.cards || 1;
    const color = new THREE.Color(cfg.color || '#c8873f');
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.16), new THREE.MeshStandardMaterial({ color: 0x5c3a1e }));
    deck.position.y = 0.025;
    group.add(deck);
    const cards = Array.from({ length: n }, () => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.006, 0.15), new THREE.MeshStandardMaterial({ color }));
      group.add(c);
      return c;
    });
    const label = makeLabel(`+${n}`);
    group.add(label);
    const D = 2.2;
    return {
      group, duration: D + 0.6,
      start() { cards.forEach((c) => { c.position.set(0, 0.055, 0); c.rotation.set(0, 0, 0); }); label.visible = false; },
      step(t) {
        cards.forEach((c, i) => {
          const u = smooth((t - 0.3 - i * 0.45) / 0.9);
          const side = n === 1 ? 0 : (i - (n - 1) / 2) * 0.13;
          c.position.set(side * u, 0.055 + Math.sin(u * Math.PI) * 0.18 + u * 0.12, 0.06 * u);
          c.rotation.set(-1.15 * u, 0, -side * 2.5 * u);   // 翻起來面向鏡頭
        });
        label.visible = t > 0.3 + n * 0.45 + 0.5;
        label.position.set(0, 0.36, 0.05);
        return t >= D + 0.6;
      },
    };
  },

  /** 保護設施：設施上長出透明護罩，事件的紅色閃光被擋下來 */
  shield() {
    const group = new THREE.Group();
    group.position.set(0.28, 0, 0.18);
    const fac = facilityMesh();
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false }),
    );
    const bolt = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 10), new THREE.MeshBasicMaterial({ color: 0xff5a3c }));
    group.add(fac, dome, bolt);
    const D = 2.4;
    return {
      group, duration: D + 0.6,
      start() { dome.scale.setScalar(0.0001); bolt.visible = false; },
      step(t) {
        dome.scale.setScalar(Math.max(smooth((t - 0.2) / 0.8), 0.0001));
        if (t > 1.1 && t < 2.0) {                     // 損壞事件撞上護罩、被彈開
          const u = (t - 1.1) / 0.9;
          bolt.visible = true;
          const hit = Math.min(u * 2, 1), back = Math.max(u * 2 - 1, 0);
          bolt.position.set(0.12 * back, 0.42 - 0.26 * hit + 0.2 * back, 0);
          bolt.rotation.z = Math.PI + back * 1.2;
          dome.material.opacity = 0.35 + (u < 0.55 && u > 0.45 ? 0.35 : 0);
        } else {
          bolt.visible = false;
          dome.material.opacity = 0.35;
        }
        return t >= D + 0.6;
      },
    };
  },

  /** 多蓋一項：已經有一項設施，旁邊再長出一項，出現「+1」 */
  build(cfg) {
    const group = new THREE.Group();
    group.position.set(0.26, 0, 0.18);
    const a = facilityMesh();
    a.position.x = -0.1;
    const b = facilityMesh();
    b.position.x = 0.1;
    const label = makeLabel(cfg.label || '+1');
    group.add(a, b, label);
    const D = 2.0;
    return {
      group, duration: D + 0.8,
      start() { b.scale.set(1, 0.0001, 1); label.visible = false; },
      step(t) {
        const u = smooth((t - 0.5) / 1.2);
        b.scale.set(1, Math.max(u, 0.0001), 1);
        label.visible = u > 0.6;
        label.position.set(0.1, 0.22, 0);
        return t >= D + 0.8;
      },
    };
  },
};

function createPlaceholderCharacter(target) {
  const person = personOf(target);
  const root = new THREE.Group();
  root.add(makeShadow());
  const figure = new THREE.Group();
  figure.scale.setScalar(0.8 / 1.01);   // 卡寬＝1，人物高約 0.8
  root.add(figure);
  const { body, shoulder } = buildFigure(person.look);
  figure.add(body);

  const prop = (PROPS[target.demo?.kind] || PROPS.discount)(target.demo ?? {});
  prop.group.visible = false;
  root.add(prop.group);

  const LEAD = 0.3;
  let demoT = -1, idleT = 0, paused = false;
  const resetPose = () => { body.position.y = 0; shoulder.rotation.set(0, 0, 0); };

  return {
    root,
    get isPlaying() { return demoT >= 0; },
    playDemo() {
      paused = false; demoT = 0; resetPose();
      prop.group.visible = true; prop.start();
      if (reducedMotion()) { prop.step(prop.duration + 1); demoT = -1; }   // 減少動態效果：直接顯示結果
    },
    stopDemo() { demoT = -1; resetPose(); prop.group.visible = false; },
    pause() { paused = true; },
    resume() { paused = false; },
    update(dt) {
      if (paused) return;
      idleT += dt;
      if (demoT < 0) { body.position.y = Math.sin(idleT * 2.2) * 0.004; return; }
      demoT += dt;
      const t = demoT - LEAD;
      if (t < 0) return;
      const raise = smooth(t / 0.4);
      shoulder.rotation.z = 1.25 * raise;
      shoulder.rotation.x = -0.55 * raise;
      body.position.y = t < 1.2 ? Math.abs(Math.sin(t * Math.PI * 1.6)) * 0.04 : 0;
      if (prop.step(t)) { resetPose(); demoT = -1; }
    },
    dispose() { disposeObject(root); },
  };
}

/** 載入正式 .glb 人物：自動縮放、腳底對齊；有 PlayDemo 動畫就當示範，有 Idle 就待機 */
const gltfLoader = new GLTFLoader();

async function loadGLBCharacter(url, { height = 0.8, demoClip = 'PlayDemo', idleClip = 'Idle', yawOffsetDeg = 0 } = {}) {
  const gltf = await gltfLoader.loadAsync(url);
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  if (size.y > 0) model.scale.multiplyScalar(height / size.y);
  box.setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x; model.position.z -= center.z; model.position.y -= box.min.y;
  const facing = new THREE.Group();
  facing.rotation.y = THREE.MathUtils.degToRad(yawOffsetDeg);
  facing.add(model);
  const root = new THREE.Group();
  root.add(makeShadow(height * 0.25), facing);

  const mixer = new THREE.AnimationMixer(model);
  const clips = gltf.animations ?? [];
  const idle = THREE.AnimationClip.findByName(clips, idleClip);
  const demo = THREE.AnimationClip.findByName(clips, demoClip) ?? clips.find((c) => c !== idle) ?? null;
  const idleAction = idle ? mixer.clipAction(idle) : null;
  const demoAction = demo ? mixer.clipAction(demo) : null;
  if (demoAction) { demoAction.setLoop(THREE.LoopOnce, 1); demoAction.clampWhenFinished = true; }
  idleAction?.play();
  let playing = false;
  mixer.addEventListener('finished', (e) => {
    if (e.action !== demoAction) return;
    playing = false;
    if (idleAction) { demoAction.fadeOut(0.3); idleAction.reset().fadeIn(0.3).play(); }
  });
  return {
    root,
    get isPlaying() { return playing; },
    playDemo() { if (!demoAction) return; mixer.timeScale = 1; playing = true; idleAction?.fadeOut(0.2); demoAction.reset().fadeIn(0.2).play(); },
    stopDemo() { playing = false; demoAction?.stop(); idleAction?.reset().play(); },
    pause() { mixer.timeScale = 0; },
    resume() { mixer.timeScale = 1; },
    update(dt) { mixer.update(dt); },
    dispose() { mixer.stopAllAction(); disposeObject(root); },
  };
}

async function createCharacter(target) {
  const url = personOf(target).model;
  if (url) {
    try { return await loadGLBCharacter(url); }
    catch (err) { console.warn(`[AR] 載入 ${url} 失敗，改用佔位人物。`, err); }
  }
  return createPlaceholderCharacter(target);
}

/* ═══════════════════════════════════════════════════════════════
   4. ARCardManager
   - 人物放在自己的 follower 群組，每幀平滑追上卡牌：吸收手震，遺失時停在原地不閃爍
   - 失去追蹤 → 暫停；緩衝時間內找回 → 繼續；超過，或換成另一張卡 → 退場
   - 只需要 tracker 提供 { scene, camera, addAnchor(index) }：MindAR 和桌機試看模式共用
   事件：'cardshown'、'cardhidden'、'reset'
   ═══════════════════════════════════════════════════════════════ */

const _cam = new THREE.Vector3();

class ARCardManager extends EventTarget {
  constructor({ tracker, targets, settings }) {
    super();
    this.tracker = tracker;
    this.scene = tracker.scene;
    this.camera = tracker.camera;
    this.opt = settings;
    this.active = null;
    this.ignoreUntil = 0;
    this.everFound = false;
    this.states = targets.map((t) => this._setup(t));
  }

  _setup(target) {
    const anchor = this.tracker.addAnchor(target.targetIndex);
    const follower = new THREE.Group();          // 卡面座標：卡寬＝1、卡面在 XY 平面、+Z 朝外
    follower.visible = false;
    this.scene.add(follower);
    const content = new THREE.Group();
    content.position.z = 0.01;
    content.scale.setScalar(0.0001);
    follower.add(content);
    const yawPivot = new THREE.Group();
    content.add(yawPivot);
    const upright = new THREE.Group();           // 人物的 +Y 轉成卡面的 +Z：站在卡上
    upright.rotation.x = Math.PI / 2;
    yawPivot.add(upright);
    const state = {
      target, anchor, follower, content, yawPivot, upright,
      character: null, loading: false, failed: false, tracking: false, lastSeen: -Infinity,
      paused: false, hasPlayedDemo: false, fade: 0, fadeTarget: 0, yaw: 0,
      targetPos: new THREE.Vector3(), targetQuat: new THREE.Quaternion(), targetScale: new THREE.Vector3(1, 1, 1),
    };
    anchor.onTargetFound = () => { state.tracking = true; };
    anchor.onTargetLost = () => { state.tracking = false; };
    return state;
  }

  preloadAll() { this.states.forEach((s) => this._ensureCharacter(s)); }

  _ensureCharacter(s) {
    if (s.character || s.loading || s.failed) return;
    s.loading = true;
    createCharacter(s.target)
      .then((c) => { s.character = c; s.upright.add(c.root); })
      .catch((err) => { s.failed = true; console.error('[AR] 人物建立失敗', s.target.id, err); })
      .finally(() => { s.loading = false; });
  }

  update(dt) {
    const now = performance.now();
    const canDetect = now >= this.ignoreUntil;
    const seen = [];
    for (const s of this.states) {
      if (!s.tracking || !canDetect) continue;
      s.anchor.group.matrix.decompose(s.targetPos, s.targetQuat, s.targetScale);
      s.lastSeen = now;
      this._ensureCharacter(s);
      seen.push(s);
    }

    const a = this.active;
    if (a) {
      if (a.lastSeen === now) {
        if (a.paused) { a.paused = false; a.character?.resume(); }
      } else {
        if (!a.paused) { a.paused = true; a.character?.pause(); }
        const switched = seen.some((s) => s !== a && s.character);
        if (switched || now - a.lastSeen > this.opt.lostGraceMs) { this._hide(a); this.active = null; }
      }
    }

    if (!this.active) {
      const next = seen.find((s) => s.character);
      if (next) { this.active = next; this._show(next); }
    }

    const k = 1 - Math.exp(-this.opt.followSharpness * dt);
    for (const s of this.states) {
      if (s === this.active) this._follow(s, k);
      this._stepFade(s, dt);
      if (s.character && s.follower.visible) s.character.update(dt);
    }
  }

  playDemo() {
    const s = this.active;
    if (!s?.character) return false;
    s.paused = false;
    s.character.resume();
    s.character.playDemo();
    s.hasPlayedDemo = true;
    return true;
  }

  reset() {
    for (const s of this.states) {
      s.fade = 0; s.fadeTarget = 0;
      s.content.scale.setScalar(0.0001);
      s.follower.visible = false;
      s.paused = false; s.hasPlayedDemo = false; s.lastSeen = -Infinity;
      s.character?.stopDemo(); s.character?.resume();
    }
    this.active = null;
    this.ignoreUntil = performance.now() + this.opt.resetCooldownMs;
    this.dispatchEvent(new CustomEvent('reset'));
  }

  _show(s) {
    s.follower.position.copy(s.targetPos);
    s.follower.quaternion.copy(s.targetQuat);
    s.follower.scale.copy(s.targetScale);
    const yaw = this._desiredYaw(s);
    if (yaw !== null) s.yaw = yaw;
    s.yawPivot.rotation.z = s.yaw;
    s.fadeTarget = 1;
    s.follower.visible = true;
    this.everFound = true;
    if (s.paused) { s.paused = false; s.character.resume(); }
    this.dispatchEvent(new CustomEvent('cardshown', { detail: { target: s.target, state: s } }));
  }

  _hide(s) {
    s.fadeTarget = 0;
    this.dispatchEvent(new CustomEvent('cardhidden', { detail: { target: s.target } }));
  }

  _follow(s, k) {
    s.follower.position.lerp(s.targetPos, k);
    s.follower.quaternion.slerp(s.targetQuat, k);
    s.follower.scale.lerp(s.targetScale, k);
    const yaw = this._desiredYaw(s);
    if (yaw !== null) { s.yaw = wrapAngle(s.yaw + wrapAngle(yaw - s.yaw) * k); s.yawPivot.rotation.z = s.yaw; }
  }

  _desiredYaw(s) {
    if (!this.opt.faceCamera) return null;
    s.follower.updateMatrixWorld(true);
    this.camera.getWorldPosition(_cam);
    s.follower.worldToLocal(_cam);
    if (Math.hypot(_cam.x, _cam.y) < Math.abs(_cam.z) * 0.15) return null;
    return Math.atan2(_cam.x, -_cam.y);
  }

  _stepFade(s, dt) {
    if (s.fade === s.fadeTarget) return;
    const step = (dt * 1000) / this.opt.fadeMs;
    s.fade = s.fadeTarget > s.fade ? Math.min(s.fadeTarget, s.fade + step) : Math.max(s.fadeTarget, s.fade - step);
    s.content.scale.setScalar(Math.max(smooth(s.fade), 0.0001));
    if (s.fade === 0) s.follower.visible = false;
  }
}

/* ═══════════════════════════════════════════════════════════════
   5. 收藏：存在這支手機的瀏覽器，不用登入
   ═══════════════════════════════════════════════════════════════ */

const Saved = {
  KEY: 'yq-ar-saved-v1',
  list() { return store.get(this.KEY, []).filter((id) => TARGETS.some((t) => t.id === id)); },
  has(id) { return this.list().includes(id); },
  toggle(id) {
    const l = this.list();
    const next = l.includes(id) ? l.filter((x) => x !== id) : [...l, id];
    store.set(this.KEY, next);
    return next.includes(id);
  },
  remove(id) { store.set(this.KEY, this.list().filter((x) => x !== id)); },
  url(t) {
    if (!SITE_BASE || !t.more?.path) return '';
    try { return new URL(t.more.path, SITE_BASE).href; } catch { return ''; }
  },
};

/* ═══════════════════════════════════════════════════════════════
   6. ARUI
   ═══════════════════════════════════════════════════════════════ */

class ARUI {
  constructor() {
    this.el = {
      start: $('start-screen'), startTitle: $('start-title'), startText: $('start-text'), startBtn: $('btn-start'),
      startNote: $('start-note'), textBtn: $('btn-text-only'), inApp: $('inapp-hint'),
      loading: $('loading'), error: $('error-screen'), errorMsg: $('error-msg'), retry: $('btn-retry'), errorText: $('btn-error-text'),
      plain: $('plain-bg'), plainCard: $('plain-card'),
      scanGuide: $('scan-guide'), scanText: $('scan-text'), scanTips: $('scan-tips'), tipsPick: $('btn-tips-pick'),
      topbar: $('topbar'), reset: $('btn-reset'), savedBtn: $('btn-saved'), savedCount: $('saved-count'),
      replay: $('btn-replay'),
      dialogue: $('dialogue'), name: $('dlg-name'), role: $('dlg-role'), card: $('dlg-card'),
      line: $('dlg-line'), next: $('dlg-next'), close: $('dlg-close'), collect: $('dlg-collect'),
      panel: $('saved-panel'), savedList: $('saved-list'), savedClose: $('saved-close'),
      picker: $('picker-panel'), pickerList: $('picker-list'), pickerClose: $('picker-close'), pickerCamera: $('picker-camera'),
    };
    this.manager = null;
    this.arRunning = false;
    this.textOnly = false;     // 不開相機，只看文字提示
    this.current = null;
    this.lastShown = null;
    this.lineIndex = 0;
    this.closedByUser = false;
    this.scanTimer = null;
    this.fromQR = TARGETS.find((t) => t.id === params.get('card')) || null;

    const on = (el, fn) => el.addEventListener('click', fn);
    on(this.el.next, () => this._next());
    on(this.el.close, () => this._collapse());
    on(this.el.retry, () => location.reload());
    on(this.el.collect, () => this._toggleCollect());
    on(this.el.savedBtn, () => this._openSaved());
    on(this.el.savedClose, () => this._closeSaved());
    on(this.el.textBtn, () => (this.fromQR ? this.showTextOnly(this.fromQR) : this._openPicker()));
    on(this.el.errorText, () => { this.el.error.hidden = true; this._openPicker(); });
    on(this.el.tipsPick, () => this._openPicker());
    on(this.el.pickerClose, () => this._closePicker());
    on(this.el.pickerCamera, () => { this._closePicker(); if (!this.arRunning) this.el.startBtn.click(); });
    this.el.panel.addEventListener('click', (e) => {
      if (e.target === this.el.panel) this._closeSaved();
      const rm = e.target.closest('[data-remove]');
      if (rm) { Saved.remove(rm.dataset.remove); this._renderSaved(); this._refreshCollect(); }
    });
    this.el.picker.addEventListener('click', (e) => {
      if (e.target === this.el.picker) this._closePicker();
      const b = e.target.closest('[data-pick]');
      if (b) { this._closePicker(); this.showTextOnly(TARGETS.find((t) => t.id === b.dataset.pick)); }
    });
    this._refreshSavedCount();

    if (this.fromQR) {   // 從卡面 QR Code 進來：開場就說是哪一張
      this.el.startTitle.textContent = `「${this.fromQR.name}」`;
      this.el.startText.innerHTML = '把鏡頭對準這張功能卡，<br>歷史人物會站上卡牌，告訴你怎麼用。';
      this.el.textBtn.textContent = '不開相機，直接看提示';
    }
    if (IS_DEMO) {
      this.el.startBtn.textContent = '開始桌機試看';
      this.el.startNote.textContent = '不用相機：畫面上會放一張虛擬的功能卡，用上方按鈕切換卡牌、模擬手震與移開。';
    }
  }

  onStart(handler) {
    this.el.startBtn.addEventListener('click', async () => {
      this.el.startBtn.disabled = true;
      this.el.start.hidden = true;
      this.el.loading.hidden = false;
      this._leaveTextOnly();
      try {
        await handler();
        this.arRunning = true;
        this.el.loading.hidden = true;
        this.el.topbar.hidden = false;
        this.el.reset.hidden = false;
        this._showScanning();
      } catch (err) {
        console.error(err);
        this.el.loading.hidden = true;
        this.showError(err?.message || '發生未知錯誤，請重新整理再試一次。');
      }
    });
  }

  bind(manager) {
    this.manager = manager;
    manager.addEventListener('cardshown', (e) => this._onShown(e.detail));
    manager.addEventListener('cardhidden', (e) => this._onHidden(e.detail));
    manager.addEventListener('reset', () => this._onReset());
    this.el.replay.addEventListener('click', () => this._replay());
    this.el.reset.addEventListener('click', () => manager.reset());
  }

  showError(message) { this.el.errorMsg.textContent = message; this.el.error.hidden = false; }
  showInAppHint(message) { this.el.inApp.textContent = message; this.el.inApp.hidden = false; }

  /** 不開相機：只顯示人物的文字提示（掃不到、不想開相機時用） */
  showTextOnly(target) {
    if (!target) return;
    this.textOnly = true;
    this.el.start.hidden = true;
    this.el.scanGuide.hidden = true;
    this.el.replay.hidden = true;
    this.el.plain.hidden = this.arRunning;   // 相機開著就疊在相機畫面上
    this.el.topbar.hidden = false;
    this.el.reset.hidden = !this.arRunning;   // 沒開相機時沒有東西可以重新掃描
    if (target.image) { this.el.plainCard.src = target.image; this.el.plainCard.alt = `功能卡：${target.name}`; }
    this.current = target;
    this.lastShown = null;
    this.lineIndex = 0;
    this.closedByUser = false;
    this._openDialogue();
  }
  _leaveTextOnly() { this.textOnly = false; this.el.plain.hidden = true; }

  // ── 追蹤事件 ──
  _onShown({ target, state }) {
    this._leaveTextOnly();
    const isNew = target !== this.lastShown;
    this.current = target;
    this.lastShown = target;
    this._stopScanTimer();
    this.el.scanGuide.hidden = true;
    this.el.replay.hidden = false;
    if (isNew) { this.lineIndex = 0; this.closedByUser = false; }
    if (!this.closedByUser) this._openDialogue();
    if (!state.hasPlayedDemo) this.manager.playDemo();
  }
  _onHidden({ target }) {
    if (target !== this.current || this.textOnly) return;
    this.current = null;
    this._showScanning();
  }
  _onReset() {
    this.current = null;
    this.lastShown = null;
    this._leaveTextOnly();
    this._showScanning();
  }

  // ── 按鈕 ──
  _next() {
    if (!this.current) return;
    const n = this.current.lines?.length ?? 0;
    if (this.lineIndex >= n - 1) { this._collapse(); return; }
    this.lineIndex += 1;
    this._refreshLine();
  }
  _collapse() {
    this.closedByUser = true;
    this.el.dialogue.hidden = true;
    if (this.textOnly) {          // 文字模式看完：回到選卡清單（或掃描畫面）
      this.current = null;
      if (this.arRunning) { this._leaveTextOnly(); this._showScanning(); }
      else this._openPicker();   // 沒開相機：回到選卡清單，可以再看別張
    }
  }
  _replay() {
    if (!this.current || this.textOnly) return;
    this.manager.playDemo();
    this.lineIndex = 0;
    this.closedByUser = false;
    this._openDialogue();
  }
  _toggleCollect() {
    if (!this.current) return;
    const on = Saved.toggle(this.current.id);
    this._refreshCollect();
    this._refreshSavedCount(on);
  }

  // ── 對話框 ──
  _openDialogue() {
    const t = this.current;
    if (!t) return;
    const p = personOf(t);
    this.el.name.textContent = p.name;
    this.el.role.textContent = p.role;
    this.el.card.textContent = `功能卡・${t.name}`;
    this._refreshCollect();
    this._refreshLine();
    this.el.dialogue.hidden = false;
  }
  _refreshLine() {
    const lines = this.current?.lines ?? [];
    const n = lines.length;
    this.el.line.textContent = n === 0 ? '（這張還沒有設定提示）' : lines[Math.min(this.lineIndex, n - 1)];
    this.el.next.textContent = this.lineIndex >= n - 1 ? '我知道了' : '下一句';
  }
  _refreshCollect() {
    if (!this.current) return;
    const on = Saved.has(this.current.id);
    this.el.collect.textContent = on ? '★ 已收藏' : '☆ 收藏';
    this.el.collect.title = '收藏起來，玩完再到網站認識這位人物';
    this.el.collect.classList.toggle('on', on);
    this.el.collect.setAttribute('aria-pressed', on);
  }
  _refreshSavedCount(bump = false) {
    this.el.savedCount.textContent = Saved.list().length;
    if (bump && !reducedMotion()) {
      this.el.savedBtn.classList.remove('bump');
      void this.el.savedBtn.offsetWidth;
      this.el.savedBtn.classList.add('bump');
    }
  }

  // ── 收藏清單 ──
  _openSaved() { this._renderSaved(); this.el.panel.hidden = false; this.el.savedClose.focus(); }
  _closeSaved() { this.el.panel.hidden = true; this._refreshSavedCount(); }
  _renderSaved() {
    const items = Saved.list().map((id) => TARGETS.find((t) => t.id === id)).filter(Boolean);
    if (!items.length) {
      this.el.savedList.innerHTML = '<p class="empty">還沒有收藏。看完提示後按對話框右上角的「☆ 收藏」，玩完再來這裡看。</p>';
      return;
    }
    this.el.savedList.innerHTML = items.map((t) => {
      const url = Saved.url(t);
      return `
        <div class="saved-item">
          <div class="saved-text"><span class="saved-kind">功能卡・${esc(t.name)}｜${esc(personOf(t).name)}</span><strong>${esc(t.more?.title || t.name)}</strong></div>
          <div class="saved-actions">
            ${url ? `<a class="primary small" href="${esc(url)}" target="_blank" rel="noopener">到網站看</a>` : '<span class="muted">網站連結尚未設定</span>'}
            <button class="ghost small" type="button" data-remove="${esc(t.id)}" aria-label="移除 ${esc(t.name)}">移除</button>
          </div>
        </div>`;
    }).join('');
  }

  // ── 選卡清單（不開相機） ──
  _openPicker() {
    this.el.start.hidden = true;
    this.el.plain.hidden = this.arRunning;
    this.el.pickerCamera.hidden = this.arRunning;
    this.el.pickerList.innerHTML = TARGETS.map((t) => `
      <button type="button" class="pick" data-pick="${esc(t.id)}">
        <strong>${esc(t.name)}</strong><span>${esc(personOf(t).name)}</span>
      </button>`).join('');
    this.el.picker.hidden = false;
  }
  _closePicker() {
    this.el.picker.hidden = true;
    if (!this.arRunning && !this.current) {   // 沒開相機、也沒選卡：回開始畫面
      this._leaveTextOnly();
      this.el.topbar.hidden = true;
      this.el.start.hidden = false;
    }
  }

  // ── 掃描引導 ──
  _showScanning() {
    this.el.dialogue.hidden = true;
    this.el.replay.hidden = true;
    this.el.scanGuide.hidden = false;
    this.el.scanTips.hidden = true;
    this.el.scanText.textContent = this.fromQR && !this.manager?.everFound ? `請將鏡頭對準「${this.fromQR.name}」` : '請將鏡頭對準功能卡';
    this._stopScanTimer();
    this.scanTimer = setTimeout(() => {
      if (this.current) return;
      this.el.scanTips.hidden = false;
      this.el.scanText.textContent = this.manager?.everFound ? '找不到卡牌，再對準一次' : '掃不到嗎？試試看：';
    }, AR_SETTINGS.scanTipsAfterMs);
  }
  _stopScanTimer() { clearTimeout(this.scanTimer); this.scanTimer = null; }
}

/* ═══════════════════════════════════════════════════════════════
   7. 桌機試看模式（網址加 ?demo）：不開相機，畫面上放一張虛擬的功能卡
   ═══════════════════════════════════════════════════════════════ */

class DesktopTracker {
  constructor(container) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6f5a43);   // 木頭桌面色
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 50);
    this.camera.up.set(0, 0, 1);                         // 卡面在 XY 平面、+Z 朝上（和 MindAR 一樣）
    this.table = new THREE.Group();
    this.scene.add(this.table);
    this.anchors = new Map();
    this.cards = new Map();
    this.current = null;
    this.t = 0;
    this.shakeUntil = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.position.set(0, w < h ? -2.8 : -2.0, w < h ? 2.5 : 1.8);
    this.camera.lookAt(0, 0.1, 0.3);
    this.camera.updateProjectionMatrix();
  }
  addAnchor(index) {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const anchor = { group, onTargetFound: null, onTargetLost: null, visible: false };
    this.anchors.set(index, anchor);
    return anchor;
  }
  addCards(targets) {
    const loader = new THREE.TextureLoader();
    for (const t of targets) {
      const holder = new THREE.Group();
      holder.visible = false;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
      mesh.scale.y = 88 / 63;
      holder.add(mesh);
      this.table.add(holder);
      this.cards.set(t.targetIndex, holder);
      if (t.image) loader.load(t.image, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        mesh.material.map = tex;
        mesh.material.needsUpdate = true;
        mesh.scale.y = tex.image.height / tex.image.width;   // MindAR：卡寬＝1，高依圖片比例
      });
    }
  }
  show(index) {
    this._lose();
    this.current = index;
    this.cards.forEach((c, i) => { c.visible = i === index; });
    const a = this.anchors.get(index);
    if (a) { a.visible = true; a.onTargetFound?.(); }
  }
  remove() { this._lose(); this.cards.forEach((c) => { c.visible = false; }); this.current = null; }
  blink(ms = 300) {
    const a = this.anchors.get(this.current);
    if (!a || !a.visible) return;
    a.visible = false; a.onTargetLost?.();
    setTimeout(() => { if (this.anchors.get(this.current) === a) { a.visible = true; a.onTargetFound?.(); } }, ms);
    this.shakeUntil = performance.now() + ms;
  }
  _lose() {
    const a = this.anchors.get(this.current);
    if (a?.visible) { a.visible = false; a.onTargetLost?.(); }
  }
  update(dt) {
    this.t += dt;
    const shake = performance.now() < this.shakeUntil ? 0.05 : 0;
    this.table.position.set(Math.sin(this.t * 0.7) * 0.04 + (Math.random() - 0.5) * shake, Math.cos(this.t * 0.5) * 0.03, 0);
    this.table.rotation.z = Math.sin(this.t * 0.4) * 0.18;
    this.table.updateMatrixWorld(true);
    this.anchors.forEach((a) => { a.group.matrix.copy(this.table.matrixWorld); });
  }
}

function buildDemoBar(tracker, targets) {
  const bar = $('demo-bar');
  bar.innerHTML = `
    <span class="demo-label">桌機試看</span>
    ${targets.map((t) => `<button class="chip small" type="button" data-show="${t.targetIndex}">${esc(t.name)}</button>`).join('')}
    <button class="chip small" type="button" data-blink>模擬手震</button>
    <button class="chip small" type="button" data-remove-card>移開卡片</button>`;
  bar.hidden = false;
  bar.addEventListener('click', (e) => {
    const s = e.target.closest('[data-show]');
    if (s) tracker.show(Number(s.dataset.show));
    if (e.target.closest('[data-blink]')) tracker.blink(300);
    if (e.target.closest('[data-remove-card]')) tracker.remove();
  });
}

/* ═══════════════════════════════════════════════════════════════
   8. 啟動
   ═══════════════════════════════════════════════════════════════ */

const ui = new ARUI();
handleInAppBrowser();
ui.onStart(IS_DEMO ? startDemo : startAR);

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.8));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(0.3, -0.6, 1);
  scene.add(sun);
}

function handleInAppBrowser() {
  const ua = navigator.userAgent;
  if (/\bLine\//i.test(ua)) {
    const url = new URL(location.href);
    if (!url.searchParams.has('openExternalBrowser')) {
      url.searchParams.set('openExternalBrowser', '1');
      location.replace(url.toString());
      return;
    }
  }
  if (/Instagram|FBAN|FBAV|Line\//i.test(ua)) {
    ui.showInAppHint('你正在 App 內建的瀏覽器裡，可能無法開啟相機。請點右上角「⋯」→ 用 Safari／Chrome 開啟，或按下方「不開相機，直接看提示」。');
  }
}

async function preflight() {
  if (!window.isSecureContext) throw new Error('相機只能在 https 網址使用。請用 GitHub Pages 的 https 網址開啟；電腦測試請用 http://localhost，或在網址後加 ?demo 用桌機試看。');
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('這個瀏覽器不支援相機。請改用 Safari（iPhone）或 Chrome（Android）開啟。');
  const res = await fetch(AR_SETTINGS.targetSrc, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) throw new Error(`找不到特徵檔 ${AR_SETTINGS.targetSrc}。請用 MindAR 編譯器把 6 張功能卡的圖編成 targets.mind，放進 assets 資料夾。`);
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
  catch (err) { throw new Error(cameraErrorMessage(err)); }
  stream.getTracks().forEach((t) => t.stop());
}

function cameraErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '沒有相機權限。iPhone：設定 › Safari › 相機 → 允許；Android：點網址列左邊的圖示 › 權限 › 相機 → 允許。改完後重新整理。';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '找不到可以使用的相機。';
    case 'NotReadableError':
    case 'AbortError':
      return '相機正被其他 App 使用，請關閉其他使用相機的 App 後再試。';
    default:
      return `相機無法啟動（${err?.name || '未知錯誤'}）。`;
  }
}

function forceInlineVideo(container) {
  container.querySelectorAll('video').forEach((v) => {
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.muted = true;
  });
}

function runLoop(renderer, scene, camera, manager, extra) {
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    extra?.(dt);
    manager.update(dt);
    renderer.render(scene, camera);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') clock.getDelta(); });
}

async function startAR() {
  await preflight();
  const { MindARThree } = await import('mindar-image-three');   // 只有真的開相機才載入
  const container = $('ar-container');
  const mindarThree = new MindARThree({
    container,
    imageTargetSrc: AR_SETTINGS.targetSrc,
    maxTrack: 1,
    uiLoading: 'no', uiScanning: 'no', uiError: 'no',
    ...AR_SETTINGS.mindar,
  });
  const { renderer, scene, camera } = mindarThree;
  addLights(scene);
  const manager = new ARCardManager({ tracker: mindarThree, targets: TARGETS, settings: AR_SETTINGS });
  ui.bind(manager);
  manager.preloadAll();
  try { await mindarThree.start(); }
  catch { throw new Error('AR 啟動失敗。請確認相機權限，或換用 Safari／Chrome 再試一次。'); }
  forceInlineVideo(container);
  runLoop(renderer, scene, camera, manager);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') container.querySelectorAll('video').forEach((v) => v.play?.().catch(() => {}));
  });
}

async function startDemo() {
  const tracker = new DesktopTracker($('ar-container'));
  addLights(tracker.scene);
  tracker.addCards(TARGETS);
  const manager = new ARCardManager({ tracker, targets: TARGETS, settings: AR_SETTINGS });
  ui.bind(manager);
  manager.preloadAll();
  buildDemoBar(tracker, TARGETS);
  runLoop(tracker.renderer, tracker.scene, tracker.camera, manager, (dt) => tracker.update(dt));
}
