import * as Phaser from "phaser";
import { MAP_WIDTH, MAP_HEIGHT } from "../constants";
import {
  ENV_ART_PX,
  ENV_SCALE,
  ENV_TEX_PX,
  OBSTACLE_BODY_SIZE,
  OBSTACLE_COUNT,
  OBSTACLE_RADIUS,
  ROCK_DEFS,
  SHADOW_ALPHA,
  SHADOW_ASPECT,
  SHADOW_COLOR,
  TREE_DEFS,
  pickWeighted,
  type ObstacleDef,
  type ObstacleKind,
} from "../data/environmentAssets";
import { TallGrass, type GrassCircle } from "../systems/TallGrass";

export interface MapElements {
  obstacles: Phaser.Physics.Arcade.StaticGroup;
  // 풀숲 영역(원)마다 하나씩 있는 보이지 않는 스프라이트. NPC 추격 감속 판정에 쓴다
  bushes: Phaser.Physics.Arcade.StaticGroup;
  tallGrass: TallGrass;
}

// 나무는 기둥(캐릭터 아래)과 수관(캐릭터 위)을 나눠 그린다
const SHADOW_DEPTH = 0.7; // 땅 장식(0.5) 위, 풀숲(1) 아래
const OBSTACLE_BASE_DEPTH = 4; // 그림자(5)·캐릭터(10~12)보다 아래
const CANOPY_DEPTH = 20; // 캐릭터·이름표보다 위
const CANOPY_FADE_ALPHA = 0.55; // 플레이어가 수관 뒤에 있을 때

export function generateMap(scene: Phaser.Scene): MapElements {
  const obstacles = scene.physics.add.staticGroup();
  const bushes = scene.physics.add.staticGroup();
  const tallGrass = new TallGrass(scene);

  const centerX = MAP_WIDTH / 2;
  const centerY = MAP_HEIGHT / 2;
  const safeRadius = 200;

  // 모든 장애물의 위치를 추적 (타입 간 겹침 방지)
  const allPlacedObjects: { x: number; y: number; radius: number }[] = [];

  // 풀숲 먼저 배치 (넓은 면적, 최대 4개, 둥근 비정형 덩어리)
  const clusterCenters = pickClusterCenters(4, centerX, centerY, safeRadius);
  for (const { x, y } of clusterCenters) {
    addGrassPatch(tallGrass, bushes, x, y);
  }

  // Trees (더 큰 간격)
  placeObjects(scene, obstacles, TREE_DEFS, OBSTACLE_COUNT.tree, centerX, centerY, safeRadius, allPlacedObjects, OBSTACLE_RADIUS.tree);

  // Rocks
  placeObjects(scene, obstacles, ROCK_DEFS, OBSTACLE_COUNT.rock, centerX, centerY, safeRadius, allPlacedObjects, OBSTACLE_RADIUS.rock);

  return { obstacles, bushes, tallGrass };
}

// 맵 확장 시 새 경계 영역에 풀숲 자연스럽게 추가
// oldWidth/oldHeight: 확장 전 맵 크기, newWidth/newHeight: 확장 후 맵 크기
export function expandMapElements(
  scene: Phaser.Scene,
  mapElements: MapElements,
  oldWidth: number,
  oldHeight: number,
  newWidth: number,
  newHeight: number,
): void {
  // 나무/바위는 맵 확장 시 시각적 이미지와 물리 바디 위치 불일치 문제로 생성하지 않음
  const margin = 200;
  const borderBuffer = 100;

  for (let attempt = 0; attempt < 80; attempt++) {
    const x = margin + Math.random() * (newWidth - margin * 2);
    const y = margin + Math.random() * (newHeight - margin * 2);

    // 구 맵 내부는 제외
    if (x < oldWidth - borderBuffer && y < oldHeight - borderBuffer) continue;

    addGrassPatch(mapElements.tallGrass, mapElements.bushes, x, y);
    return;
  }
}

// 장애물의 화면 요소(기둥 + 수관). 제거 애니메이션에 쓴다
export function getObstacleVisuals(obstacle: Phaser.GameObjects.GameObject): Phaser.GameObjects.Image[] {
  const visuals = [obstacle as Phaser.GameObjects.Image];
  for (const key of ["canopy", "shadow"]) {
    const linked = obstacle.getData(key) as Phaser.GameObjects.Image | undefined;
    if (linked && linked.active) visuals.push(linked);
  }
  return visuals;
}

export function getObstacleKind(obstacle: Phaser.GameObjects.GameObject): ObstacleKind | undefined {
  return obstacle.getData("kind") as ObstacleKind | undefined;
}

// 장애물을 줄어들며 사라지게 한 뒤 제거
export function fadeOutObstacle(
  scene: Phaser.Scene,
  obstacle: Phaser.Physics.Arcade.Sprite,
  onComplete: () => void,
): void {
  const visuals = getObstacleVisuals(obstacle);
  obstacle.setData("removing", true);
  scene.tweens.add({
    targets: visuals,
    alpha: 0,
    scale: ENV_SCALE * 0.5,
    duration: 500,
    ease: "Power2",
    onComplete,
  });
}

// 플레이어가 나무 뒤로 지나가면 나무 전체(수관 + 기둥)를 반투명하게 한다
export function updateCanopyFade(
  mapElements: MapElements,
  playerX: number,
  playerFeetY: number,
  playerWidth: number,
  playerHeight: number,
): void {
  const pLeft = playerX - playerWidth / 2;
  const pRight = playerX + playerWidth / 2;

  mapElements.obstacles.children.iterate((obj) => {
    const obstacle = obj as Phaser.Physics.Arcade.Sprite;
    if (!obstacle || !obstacle.active) return true;
    const canopy = obstacle.getData("canopy") as Phaser.GameObjects.Image | undefined;
    if (!canopy || !canopy.active) return true;

    const bounds = obstacle.getData("canopyBounds") as Phaser.Geom.Rectangle;
    // 나무 그림(수관 위쪽 ~ 밑동) 안쪽에 플레이어 몸이 충분히 들어가고, 밑동보다 뒤(위)에 있을 때
    const inset = bounds.width * 0.15;
    const behind =
      playerFeetY < obstacle.y &&
      pRight > bounds.left + inset &&
      pLeft < bounds.right - inset &&
      playerFeetY - playerHeight * 0.4 > bounds.top + inset;
    // 제거 트윈 중에는 건드리지 않는다
    if (obstacle.getData("removing")) return true;
    // 수관과 기둥을 같이 반투명하게 해서 나무 전체가 비쳐 보이게 한다
    const target = behind ? CANOPY_FADE_ALPHA : 1;
    const alpha = Phaser.Math.Linear(canopy.alpha, target, 0.2);
    canopy.setAlpha(alpha);
    obstacle.setAlpha(alpha);
    return true;
  });
}

function pickClusterCenters(
  count: number,
  safeCenterX: number,
  safeCenterY: number,
  safeRadius: number,
): { x: number; y: number }[] {
  const margin = 300;
  const minClusterSpacing = 1100; // 클러스터 간 최소 거리
  const placed: { x: number; y: number }[] = [];

  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 50; attempt++) {
      const x = margin + Math.random() * (MAP_WIDTH - margin * 2);
      const y = margin + Math.random() * (MAP_HEIGHT - margin * 2);

      // Safe zone 체크
      if (Phaser.Math.Distance.Between(x, y, safeCenterX, safeCenterY) < safeRadius + 500) continue;
      // 다른 클러스터와의 거리 체크
      if (placed.some((p) => Phaser.Math.Distance.Between(x, y, p.x, p.y) < minClusterSpacing)) continue;

      placed.push({ x, y });
      break;
    }
  }
  return placed;
}

// 원 3~5개를 겹친 둥근 풀숲 하나를 만든다
function addGrassPatch(
  tallGrass: TallGrass,
  bushes: Phaser.Physics.Arcade.StaticGroup,
  centerX: number,
  centerY: number,
) {
  const circles: GrassCircle[] = [
    { x: centerX, y: centerY, r: Phaser.Math.Between(120, 160) },
  ];
  const extra = Phaser.Math.Between(2, 4);
  for (let i = 0; i < extra; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Phaser.Math.Between(90, 170);
    circles.push({
      x: centerX + Math.cos(angle) * dist,
      // 위에서 내려다보는 시점이라 세로로 약간 눌린 배치
      y: centerY + Math.sin(angle) * dist * 0.7,
      r: Phaser.Math.Between(70, 120),
    });
  }

  tallGrass.addPatch(circles);

  // NPC 감속 판정용 원형 영역 (NPCManager가 displayWidth/2 * 0.9를 반경으로 쓴다)
  for (const c of circles) {
    const bush = bushes.create(c.x, c.y, "obstacle_bush") as Phaser.Physics.Arcade.Sprite;
    bush.setDisplaySize((c.r / 0.9) * 2, (c.r / 0.9) * 2);
    bush.setAlpha(0);
    bush.refreshBody();
  }
}

function placeObjects(
  scene: Phaser.Scene,
  group: Phaser.Physics.Arcade.StaticGroup,
  defs: ObstacleDef[],
  count: number,
  safeCenterX: number,
  safeCenterY: number,
  safeRadius: number,
  allPlacedObjects: { x: number; y: number; radius: number }[],
  objectRadius: number,
) {
  const margin = 80;

  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    let valid = false;

    // 최대 50번 시도 (더 많은 시도로 배치율 향상)
    for (let attempt = 0; attempt < 50; attempt++) {
      // 아트 픽셀 격자에 맞춰 배치
      x = snap(margin + Math.random() * (MAP_WIDTH - margin * 2));
      y = snap(margin + Math.random() * (MAP_HEIGHT - margin * 2));

      // Check safe zone (플레이어 시작 지점)
      if (Phaser.Math.Distance.Between(x, y, safeCenterX, safeCenterY) < safeRadius) continue;

      // Check overlap with all previously placed objects
      const overlaps = allPlacedObjects.some(
        (obj) => Phaser.Math.Distance.Between(x, y, obj.x, obj.y) < objectRadius + obj.radius,
      );
      if (overlaps) continue;

      valid = true;
      break;
    }

    if (!valid) continue;

    const def = pickWeighted(defs);
    createObstacle(scene, group, def, x, y);
    // 원본과 같이 충돌 크기의 절반을 반경으로 기록한다
    allPlacedObjects.push({ x, y, radius: OBSTACLE_BODY_SIZE[def.kind] / 2 });
  }
}

function createObstacle(
  scene: Phaser.Scene,
  group: Phaser.Physics.Arcade.StaticGroup,
  def: ObstacleDef,
  x: number,
  y: number,
): Phaser.Physics.Arcade.Sprite {
  const texW = def.w * ENV_TEX_PX;
  const texH = def.h * ENV_TEX_PX;

  // 기준점 = 땅에 닿는 지점 (x, y)
  const obj = group.create(x, y, def.key) as Phaser.Physics.Arcade.Sprite;
  obj.setOrigin(0.5, def.groundRow / def.h);
  obj.setScale(ENV_SCALE);
  obj.setDepth(OBSTACLE_BASE_DEPTH);
  obj.setData("kind", def.kind);
  // 나무는 무작위로 좌우 반전 (그림자·충돌은 가운데 기준이라 영향 없음)
  const flip = def.kind === "tree" && Math.random() < 0.5;
  obj.setFlipX(flip);

  // 바닥 그림자 (밑동 기준, 빛이 왼쪽 위에서 오므로 살짝 오른쪽으로)
  const shadow = scene.add
    .image(x + ENV_ART_PX * 2, y - ENV_ART_PX, getShadowTexture(scene, def.shadowW))
    .setScale(ENV_SCALE)
    .setDepth(SHADOW_DEPTH);
  obj.setData("shadow", shadow);
  obj.once(Phaser.GameObjects.Events.DESTROY, () => shadow.destroy());

  if (def.canopyBottom !== undefined) {
    const split = def.canopyBottom * ENV_TEX_PX;
    // 기둥 쪽만 남기고, 수관은 별도 이미지로 캐릭터 위에 그린다
    obj.setCrop(0, split, texW, texH - split);

    const canopy = scene.add
      .image(x, y, def.key)
      .setOrigin(0.5, def.groundRow / def.h)
      .setScale(ENV_SCALE)
      .setCrop(0, 0, texW, split)
      .setFlipX(flip)
      .setDepth(CANOPY_DEPTH);
    obj.setData("canopy", canopy);
    obj.once(Phaser.GameObjects.Events.DESTROY, () => canopy.destroy());

    const worldW = def.w * ENV_ART_PX;
    const top = y - def.groundRow * ENV_ART_PX;
    obj.setData(
      "canopyBounds",
      new Phaser.Geom.Rectangle(x - worldW / 2, top, worldW, def.canopyBottom * ENV_ART_PX),
    );
  }

  // 물리 바디: 원본과 같은 크기의 정사각형을 가운데 아래쪽(그림 밑변)에 붙인다
  obj.refreshBody();
  const size = OBSTACLE_BODY_SIZE[def.kind];
  const body = obj.body as Phaser.Physics.Arcade.StaticBody;
  body.setSize(size, size, false);
  body.setOffset((def.w * ENV_ART_PX - size) / 2, def.h * ENV_ART_PX - size);

  return obj;
}

// 폭 w 아트 픽셀짜리 픽셀 타원 그림자 텍스처 (크기별로 한 번만 만든다)
function getShadowTexture(scene: Phaser.Scene, wArt: number): string {
  const hArt = Math.max(3, Math.round(wArt * SHADOW_ASPECT));
  const key = `env_shadow_${wArt}x${hArt}`;
  if (scene.textures.exists(key)) return key;

  const g = scene.make.graphics({}, false);
  g.fillStyle(SHADOW_COLOR, SHADOW_ALPHA);
  for (let row = 0; row < hArt; row++) {
    const t = (row + 0.5) / hArt * 2 - 1; // -1..1
    const half = Math.round((wArt / 2) * Math.sqrt(Math.max(0, 1 - t * t)));
    if (half <= 0) continue;
    g.fillRect((wArt / 2 - half) * ENV_TEX_PX, row * ENV_TEX_PX, half * 2 * ENV_TEX_PX, ENV_TEX_PX);
  }
  g.generateTexture(key, wArt * ENV_TEX_PX, hArt * ENV_TEX_PX);
  g.destroy();
  return key;
}

function snap(v: number): number {
  return Math.round(v / ENV_ART_PX) * ENV_ART_PX;
}
