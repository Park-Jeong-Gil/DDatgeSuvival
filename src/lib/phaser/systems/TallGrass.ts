import * as Phaser from "phaser";
import {
  ENV_ART_PX,
  ENV_SCALE,
  ENV_TEX_PX,
  TALL_GRASS_FRONT_FRAME_H,
  TALL_GRASS_FRONT_FRAME_W,
  TALL_GRASS_FRONT_MAX_ROWS,
  TALL_GRASS_FRONT_MIN_ROWS,
  TALL_GRASS_FRONT_TEXTURE,
} from "../data/environmentAssets";

export interface GrassCircle {
  x: number;
  y: number;
  r: number;
}

// 원 둘레를 사인파로 일렁이게 해 외곽을 자연스러운 곡선으로 만든다
interface WobblyCircle extends GrassCircle {
  phase1: number;
  phase2: number;
}

interface Patch {
  circles: WobblyCircle[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

// 캐릭터 발치를 덮는 풀잎 띠를 붙일 수 있는 대상
export interface GrassWalker {
  x: number;
  depth: number;
  alpha: number;
  visible: boolean;
  active: boolean;
}

// 원 둘레를 일렁이게 하는 사인파 세기 (반지름 대비)
const WOBBLE_1 = 0.07;
const WOBBLE_2 = 0.04;

// 풀숲 = 땅보다 살짝 솟은 풀 덩어리: 밝은 윗면 + 아래로 보이는 옆면 + 2톤 외곽선 + 가장자리 풀잎 + 바닥 그림자
type RGB = [number, number, number];
// 윗면 = 엇갈린 둥근 풀 덤불 줄. 줄마다 잎 끝(밝음) → 잎몸 → 밑동(어두움)
const BLADE_TONES: RGB[] = [
  [180, 212, 114], // 잎 끝 (나무 잎 밝은 톤과 같은 색)
  [160, 196, 101], // 잎몸
  [160, 196, 101],
  [134, 174, 92], // 밑동 (다음 줄 잎 끝에 덮임)
];
// 풀숲 칸 크기 (월드 px). 다른 환경 에셋(2px)보다 두 배 굵게 그려 캐릭터·나무와 덩어리감을 맞춘다.
// 아래 "칸" 단위 값은 모두 이 크기 기준이다
const GRASS_PX = ENV_ART_PX * 2;
const GRASS_TEX_PX = ENV_TEX_PX * 2;
const GRASS_CLUMP_MIN = 5; // 덤불 폭 (칸)
const GRASS_CLUMP_RANGE = 3;
const GRASS_WAVE = 3; // 줄 전체의 완만한 일렁임 (칸)
// 풀 길이는 경계에서 안쪽으로 갈수록 매끄럽게 늘어난다 (단 없이 완만하게).
// 가장자리(EDGE)의 값에서 GRASS_GROW_DEPTH(월드 px)만큼 들어가면 안쪽(INNER) 값이 된다
const GRASS_GROW_DEPTH = 110;
const BLADE_LEN_EDGE = 1.5; // 줄 간격 = 잎 길이 (칸). 가장자리는 땅에 붙은 잔디 수준
const BLADE_LEN_INNER = 5.5;
const GRASS_ARC_EDGE = 0.1; // 덤불 가운데가 볼록한 높이
const GRASS_ARC_INNER = 2.2;
const SPIKE_SCALE_EDGE = 0; // 잎 끝 삐죽함 배율
const SPIKE_SCALE_INNER = 0.7;
const SHADE_EDGE = 6; // 밝기 보정 (안쪽일수록 짙게)
// 풀잎 명암 대비: 짧은 풀은 거의 평평한 잔디, 안쪽으로 갈수록 결이 또렷하게
const CONTRAST_EDGE = 0.2;
const CONTRAST_INNER = 1;
const SHADE_INNER = -6;
const BLADE_SPIKES = [0, 2, 1, 2, 0, 1]; // 열마다 잎 끝 높이
const RIM_IN_RGB: RGB = [163, 198, 102]; // 외곽선 안쪽: 윗면보다 한 톤 어둡게
const RIM_OUT_RGB: RGB = [132, 172, 103]; // 외곽선 바깥: 땅 어두운 얼룩 정도로 옅게 (튀지 않게)
const SIDE_RGB: RGB[] = [
  [144, 184, 95],
  [132, 174, 90],
  [124, 166, 88],
];
const SHADOW_RGB: RGB = [28, 80, 64];
const SHADOW_ALPHA = 0.12;
const SHADOW_ROWS = 2;
// 옆면 높이 (칸) = 풀이 솟은 높이
const SIDE_ROWS = 1;
// 윗면 외곽 일렁임 (월드 px)
const EDGE_NOISE = 8;
// 가장자리 풀잎 묶음: o = 바깥 외곽선 색, i = 안쪽 색. 위쪽 가장자리에 세우고, 아래쪽엔 뒤집어 짧게 단다
const EDGE_TUFTS = [["o.o"], ["o"], [".o", "oi"], ["o.", "io"]];
const EDGE_TUFT_GAP_MIN = 2;
const EDGE_TUFT_GAP_MAX = 5;
const BOTTOM_TUFT_ROWS = 1;
// 텍스처 여백 (칸): 위로 솟는 풀잎, 아래로 옆면·그림자·풀잎
const PAD_TOP = 4;
const PAD_BOTTOM = SIDE_ROWS + SHADOW_ROWS + BOTTOM_TUFT_ROWS + 2;
const PAD_SIDE = 3;
// 발이 풀숲 위쪽 경계 근처일 때도 풀 사이에 선 것으로 판정하기 위한 여유
const FEET_LOOKAHEAD = 8;
// 발치 풀잎 띠: 캐릭터 키의 이 비율만큼 덮는다 (프레임 단위)
const FRONT_COVER_RATIO = 0.5;
// 시트의 가장 짧은 프레임(5줄)도 뾰족한 잎 끝과 밑동을 함께 가진다
const FRONT_MIN_VISIBLE_ROWS = TALL_GRASS_FRONT_MIN_ROWS;
const FRONT_HEIGHT = (TALL_GRASS_FRONT_FRAME_H / ENV_TEX_PX) * ENV_ART_PX;

// 젤다·포켓몬식 풀숲: 안쪽으로 갈수록 짙어지는 부드러운 풀 영역 + 그 안에 들어간 캐릭터의 하반신을 덮는 풀잎 띠
export class TallGrass {
  private scene: Phaser.Scene;
  private patches: Patch[] = [];
  private overlays = new Map<GrassWalker, Phaser.GameObjects.TileSprite>();
  private pool: Phaser.GameObjects.TileSprite[] = [];
  private touched = new Set<GrassWalker>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  // 원 여러 개를 합친 모양의 풀숲을 아트 픽셀 단위로 칠해 텍스처 하나로 굽는다
  addPatch(circles: GrassCircle[]): void {
    if (circles.length === 0) return;

    const wobbly: WobblyCircle[] = circles.map((c) => ({
      ...c,
      phase1: Math.random() * Math.PI * 2,
      phase2: Math.random() * Math.PI * 2,
    }));
    const reach = 1 + WOBBLE_1 + WOBBLE_2;
    const patch: Patch = {
      circles: wobbly,
      minX: Math.min(...circles.map((c) => c.x - c.r * reach)),
      maxX: Math.max(...circles.map((c) => c.x + c.r * reach)),
      minY: Math.min(...circles.map((c) => c.y - c.r * reach)),
      maxY: Math.max(...circles.map((c) => c.y + c.r * reach)),
    };
    this.patches.push(patch);

    // 텍스처 영역 (월드, 아트 픽셀 격자)
    const left = snapGrass(patch.minX - EDGE_NOISE) - PAD_SIDE * GRASS_PX;
    const top = snapGrass(patch.minY - EDGE_NOISE) - PAD_TOP * GRASS_PX;
    const cols = Math.ceil((patch.maxX + EDGE_NOISE - left) / GRASS_PX) + PAD_SIDE;
    const rows = Math.ceil((patch.maxY + EDGE_NOISE - top) / GRASS_PX) + PAD_BOTTOM;
    const seed = Math.floor(Math.random() * 100000);
    const idx = (ax: number, ay: number) => ay * cols + ax;
    const valid = (ax: number, ay: number) => ax >= 0 && ay >= 0 && ax < cols && ay < rows;

    // 1) 윗면(T)과 깊이
    const topMask = new Uint8Array(cols * rows);
    const depth = new Float32Array(cols * rows);
    for (let ay = 0; ay < rows; ay++) {
      const wy = top + ay * GRASS_PX + GRASS_PX / 2;
      for (let ax = 0; ax < cols; ax++) {
        const wx = left + ax * GRASS_PX + GRASS_PX / 2;
        const d = this.depthAt(patch, wx, wy) + EDGE_NOISE * (valueNoise(ax / 2.5, ay / 2.5, seed) - 0.5);
        depth[idx(ax, ay)] = d;
        if (d > 0) topMask[idx(ax, ay)] = 1;
      }
    }
    const isTop = (ax: number, ay: number) => valid(ax, ay) && topMask[idx(ax, ay)] === 1;
    // 2) 옆면(S): 윗면 아래로 SIDE_ROWS 줄. sideRow = 윗면에서 몇 줄 내려왔는지
    const sideRow = new Uint8Array(cols * rows);
    for (let ax = 0; ax < cols; ax++) {
      for (let ay = 0; ay < rows; ay++) {
        if (isTop(ax, ay)) continue;
        for (let t = 1; t <= SIDE_ROWS; t++) {
          if (isTop(ax, ay - t)) {
            sideRow[idx(ax, ay)] = t;
            break;
          }
        }
      }
    }
    const isBody = (ax: number, ay: number) =>
      valid(ax, ay) && (topMask[idx(ax, ay)] === 1 || sideRow[idx(ax, ay)] > 0);

    // 풀 줄 위상: 열마다 위에서부터 1/잎길이를 누적한다. 잎 길이가 깊이에 따라 매끄럽게 변하므로
    // 줄 간격도 안쪽으로 갈수록 자연스럽게 넓어지고, 줄은 덩어리 모양을 따라 완만하게 휜다
    const grow = new Float32Array(cols * rows);
    const phase = new Float32Array(cols * rows);
    for (let ax = 0; ax < cols; ax++) {
      let acc = 0;
      for (let ay = 0; ay < rows; ay++) {
        const g = smoothstep(depth[idx(ax, ay)] / GRASS_GROW_DEPTH);
        grow[idx(ax, ay)] = g;
        acc += 1 / lerp(BLADE_LEN_EDGE, BLADE_LEN_INNER, g);
        phase[idx(ax, ay)] = acc;
      }
    }

    const px = new Uint8ClampedArray(cols * rows * 4);
    const put = (ax: number, ay: number, rgb: RGB, alpha = 255) => {
      const i = idx(ax, ay) * 4;
      px[i] = rgb[0];
      px[i + 1] = rgb[1];
      px[i + 2] = rgb[2];
      px[i + 3] = alpha;
    };

    for (let ay = 0; ay < rows; ay++) {
      for (let ax = 0; ax < cols; ax++) {
        if (isTop(ax, ay)) {
          // 3) 윗면: 엇갈린 풀 덤불 줄 (안쪽일수록 잎이 길다)
          put(ax, ay, this.bladeColor(ax, phase[idx(ax, ay)], grow[idx(ax, ay)], seed));
        } else if (sideRow[idx(ax, ay)] > 0) {
          // 4) 옆면: 아래로 갈수록 어둡게
          const t = sideRow[idx(ax, ay)];
          put(ax, ay, SIDE_RGB[t <= 2 ? 0 : t <= SIDE_ROWS - 2 ? 1 : 2]);
        } else {
          // 5) 바닥 그림자: 덩어리 바로 아래 땅
          for (let k = 1; k <= SHADOW_ROWS; k++) {
            if (isBody(ax, ay - k)) {
              put(ax, ay, SHADOW_RGB, Math.round(255 * SHADOW_ALPHA * (1 - (k - 1) / SHADOW_ROWS)));
              break;
            }
          }
        }
      }
    }

    // 7) 2톤 외곽선: 덩어리 가장자리 안쪽은 밝은 테두리, 바로 바깥은 어두운 테두리
    const neighbors = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const outline: [number, number][] = [];
    for (let ay = 0; ay < rows; ay++) {
      for (let ax = 0; ax < cols; ax++) {
        const body = isBody(ax, ay);
        const touches = neighbors.some(([dx, dy]) => isBody(ax + dx, ay + dy) !== body);
        if (!touches) continue;
        if (body && isTop(ax, ay)) put(ax, ay, RIM_IN_RGB);
        else if (!body && neighbors.some(([dx, dy]) => isBody(ax + dx, ay + dy))) outline.push([ax, ay]);
      }
    }
    for (const [ax, ay] of outline) put(ax, ay, RIM_OUT_RGB);

    // 8) 가장자리 풀잎 묶음: 위쪽은 위로 세우고, 아래쪽은 뒤집어 짧게 늘어뜨린다 (간격은 불규칙하게)
    const topEdge = new Map<number, number>();
    const bottomEdge = new Map<number, number>();
    for (const [ax, ay] of outline) {
      if (isBody(ax, ay + 1) && !isBody(ax, ay - 1)) {
        topEdge.set(ax, Math.min(topEdge.get(ax) ?? ay, ay));
      } else if (isBody(ax, ay - 1) && !isBody(ax, ay + 1)) {
        bottomEdge.set(ax, Math.max(bottomEdge.get(ax) ?? ay, ay));
      }
    }
    const stampTuft = (ax: number, ay: number, pattern: string[], up: boolean) => {
      const h = pattern.length;
      const w = pattern[0].length;
      const flipX = Math.random() < 0.5;
      pattern.forEach((line, j) => {
        for (let i = 0; i < w; i++) {
          const c = line[flipX ? w - 1 - i : i];
          if (c === ".") continue;
          const x = ax - Math.floor(w / 2) + i;
          const y = up ? ay - (h - 1) + j : ay + (h - 1 - j);
          if (!valid(x, y)) continue;
          // 위로 솟는 잎의 외곽선은 윗면을 덮지 않는다
          if (up && c === "o" && isBody(x, y)) continue;
          put(x, y, c === "o" ? RIM_OUT_RGB : RIM_IN_RGB);
        }
      });
    };
    for (const [edge, up] of [
      [topEdge, true],
      [bottomEdge, false],
    ] as const) {
      let next = -Infinity;
      for (const ax of [...edge.keys()].sort((a, b) => a - b)) {
        if (ax < next) continue;
        const pattern = EDGE_TUFTS[Math.floor(Math.random() * EDGE_TUFTS.length)];
        stampTuft(ax, edge.get(ax) as number, up ? pattern : pattern.slice(0, BOTTOM_TUFT_ROWS), up);
        next = ax + Phaser.Math.Between(EDGE_TUFT_GAP_MIN, EDGE_TUFT_GAP_MAX);
      }
    }

    // 칸 1개 = 텍스처 GRASS_TEX_PX로 키워 굽고 ENV_SCALE로 표시한다 (월드 GRASS_PX)
    const small = document.createElement("canvas");
    small.width = cols;
    small.height = rows;
    small.getContext("2d")?.putImageData(new ImageData(px, cols, rows), 0, 0);
    const key = `env_tallgrass_patch_${this.patches.length}_${seed}`;
    const tex = this.scene.textures.createCanvas(key, cols * GRASS_TEX_PX, rows * GRASS_TEX_PX);
    if (!tex) return;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, cols * GRASS_TEX_PX, rows * GRASS_TEX_PX);
    tex.refresh();

    this.scene.add.image(left, top, key).setOrigin(0, 0).setScale(ENV_SCALE).setDepth(1);
  }

  // 윗면 한 칸의 풀잎 색. phase = 열 위에서부터 누적한 줄 위상(1 = 한 줄), g = 안쪽 정도(0~1).
  // 줄 r의 윗선 = r - (덤불 호 + 잎 끝 높이)/잎길이 이고, 아래 줄의 잎 끝이 위 줄의 밑동을 덮어
  // 둥근 덤불이 겹겹이 선 모양이 된다
  private bladeColor(ax: number, phase: number, g: number, seed: number): RGB {
    const len = lerp(BLADE_LEN_EDGE, BLADE_LEN_INNER, g);
    const arcH = lerp(GRASS_ARC_EDGE, GRASS_ARC_INNER, g);
    const spikeScale = lerp(SPIKE_SCALE_EDGE, SPIKE_SCALE_INNER, g);
    const p = phase + (GRASS_WAVE * valueNoise(ax / 9, 0.5, seed + 3)) / len;
    const rowTop = (r: number) => {
      const width = GRASS_CLUMP_MIN + Math.floor(hash2(r, 7, seed) * GRASS_CLUMP_RANGE);
      const offset = Math.floor(hash2(r, 8, seed) * width);
      const u = ((ax + offset) % width) / width;
      const arc = arcH * Math.sin(Math.PI * u);
      const spike =
        BLADE_SPIKES[(((ax + r * 3) % BLADE_SPIKES.length) + BLADE_SPIKES.length) % BLADE_SPIKES.length] *
        spikeScale;
      return r - Math.round(arc + spike) / len;
    };
    let r = Math.floor(p) + 1;
    while (rowTop(r) > p) r--;
    const t = (p - rowTop(r)) * len; // 잎 끝에서 내려온 아트 픽셀 수
    const q = t / len;
    const tipRows = 1;
    const base = BLADE_TONES[t < tipRows ? 0 : q < 0.55 ? 1 : q < 0.78 ? 2 : 3];
    const flat = BLADE_TONES[1];
    const contrast = lerp(CONTRAST_EDGE, CONTRAST_INNER, g);
    const shade = lerp(SHADE_EDGE, SHADE_INNER, g);
    return [0, 1, 2].map((i) => Math.round(flat[i] + (base[i] - flat[i]) * contrast + shade)) as RGB;
  }

  // 풀숲 경계까지의 거리(안쪽 양수). 그려진 바닥 모양과 같은 일렁이는 원을 쓴다
  private depthAt(patch: Patch, x: number, y: number): number {
    let best = -Infinity;
    for (const c of patch.circles) {
      const dx = x - c.x;
      const dy = y - c.y;
      const t = Math.atan2(dy, dx);
      const r =
        c.r * (1 + WOBBLE_1 * Math.sin(5 * t + c.phase1) + WOBBLE_2 * Math.sin(9 * t + c.phase2));
      best = Math.max(best, r - Math.hypot(dx, dy));
    }
    return best;
  }

  // (x, y)가 풀숲 안인지. pad > 0이면 그만큼 넓게 본다
  contains(x: number, y: number, pad: number = 0): boolean {
    for (const patch of this.patches) {
      if (
        x < patch.minX - pad ||
        x > patch.maxX + pad ||
        y < patch.minY - pad ||
        y > patch.maxY + pad
      ) {
        continue;
      }
      if (this.depthAt(patch, x, y) + pad > 0) return true;
    }
    return false;
  }

  // 매 프레임: 풀숲에 발이 들어간 캐릭터마다 하반신을 덮는 풀잎 띠를 붙인다.
  // feetY: 발(그림자) 위치, width/height: 캐릭터 몸통 크기
  trackWalker(
    walker: GrassWalker,
    feetY: number,
    width: number,
    height: number,
    moving: boolean,
    time: number,
  ): void {
    if (!walker.active || !walker.visible || walker.alpha <= 0.01) return;
    if (!this.contains(walker.x, feetY + FEET_LOOKAHEAD)) return;

    this.touched.add(walker);
    let front = this.overlays.get(walker);
    if (!front) {
      front =
        this.pool.pop() ??
        this.scene.add
          .tileSprite(0, 0, 1, FRONT_HEIGHT, TALL_GRASS_FRONT_TEXTURE, 0)
          .setData("frontFrame", 0)
          .setOrigin(0, 1)
          .setTileScale(ENV_SCALE, ENV_SCALE);
      front.setVisible(true);
      this.overlays.set(walker, front);
    }

    // 풀 높이 프레임: 키가 작을수록 많이 잠기지만, 잎 끝 윤곽(4줄)은 항상 보인다
    const rows = Phaser.Math.Clamp(
      Math.round((height * FRONT_COVER_RATIO) / ENV_ART_PX),
      FRONT_MIN_VISIBLE_ROWS,
      TALL_GRASS_FRONT_MAX_ROWS,
    );
    // TileSprite는 내부 텍스처를 다시 그리므로 프레임이 바뀔 때만 setFrame
    const frame = rows - TALL_GRASS_FRONT_MIN_ROWS;
    if (front.getData("frontFrame") !== frame) {
      front.setFrame(frame);
      front.setData("frontFrame", frame);
    }

    // 폭·위치를 아트 픽셀 격자에 맞춘다
    const w = Math.max(ENV_ART_PX * 4, snap(width * 0.95));
    const left = snap(walker.x - w / 2);
    if (front.width !== w) front.setSize(w, FRONT_HEIGHT);
    front.setPosition(left, snap(feetY) + ENV_ART_PX);
    front.setDepth(walker.depth + 0.5);
    front.setAlpha(walker.alpha);

    // 풀잎 무늬는 월드에 고정(캐릭터와 같이 미끄러지지 않음). 움직이는 동안 1 아트 픽셀씩 흔들린다
    const sway = moving && Math.floor(time / 140) % 2 === 1 ? ENV_TEX_PX : 0;
    front.tilePositionX = ((left / ENV_SCALE) % TALL_GRASS_FRONT_FRAME_W) + sway;
  }

  // trackWalker 이후 호출: 이번 프레임에 풀숲 밖이었던 캐릭터의 풀잎 띠를 회수한다
  endFrame(): void {
    for (const [walker, front] of this.overlays) {
      if (this.touched.has(walker)) continue;
      front.setVisible(false);
      this.pool.push(front);
      this.overlays.delete(walker);
    }
    this.touched.clear();
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

// 정수 격자 해시 기반 2D 값 노이즈 (0~1, 부드러운 보간)
function hash2(ix: number, iy: number, seed: number): number {
  let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) & 0xffff) / 0xffff;
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let fx = x - x0;
  let fy = y - y0;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function snapGrass(v: number): number {
  return Math.round(v / GRASS_PX) * GRASS_PX;
}

function snap(v: number): number {
  return Math.round(v / ENV_ART_PX) * ENV_ART_PX;
}
