// 배경 환경 에셋(땅·나무·바위·풀숲) 정의.
//
// 모든 환경 이미지는 "아트 픽셀 1칸 = 텍스처 4px"로 저장되어 있고(원본 픽셀아트를 nearest 4배 확대),
// 게임에서는 똑같이 ENV_SCALE로 그린다. 그래서 어떤 오브젝트든 화면에서 아트 픽셀 한 칸의 크기가
// 같다(월드 기준 ENV_ART_PX). 크기를 바꾸고 싶으면 개별 스케일을 건드리지 말고 원본 픽셀 수를 바꿀 것.
// 에셋 제작 과정: docs/environment/README.md

export const ENV_TEX_PX = 4; // 텍스처에서 아트 픽셀 한 칸의 크기
export const ENV_ART_PX = 2; // 월드에서 아트 픽셀 한 칸의 크기 (초중반 캐릭터의 픽셀 크기에 맞춤)
export const ENV_SCALE = ENV_ART_PX / ENV_TEX_PX;

export const GROUND_TEXTURE = "env_ground";

// 나무·바위 바닥 그림자: 청록빛 반투명 타원 (아트 픽셀 단위로 계단진 픽셀 타원)
export const SHADOW_COLOR = 0x1c5040;
export const SHADOW_ALPHA = 0.26;
export const SHADOW_ASPECT = 0.32;

export type ObstacleKind = "tree" | "rock";

// 장애물 크기·충돌·개수는 작업 전 원본과 같게 유지한다 (게임 밸런스).
// 원본: 표시 크기 = 배치 반경 × 2 / 3 (나무 106px, 바위 80px), 충돌 = 표시 크기의 60% 정사각형을 아래쪽에 붙임
export const OBSTACLE_COUNT: Record<ObstacleKind, number> = { tree: 30, rock: 15 };
export const OBSTACLE_RADIUS: Record<ObstacleKind, number> = { tree: 160, rock: 120 };
export const OBSTACLE_BODY_SIZE: Record<ObstacleKind, number> = {
  tree: ((OBSTACLE_RADIUS.tree * 2) / 3) * 0.6, // 64
  rock: ((OBSTACLE_RADIUS.rock * 2) / 3) * 0.6, // 48
};

export interface ObstacleDef {
  key: string;
  path: string;
  kind: ObstacleKind;
  /** 원본 크기 (아트 픽셀) */
  w: number;
  h: number;
  /** 땅에 닿는 행 (아트 픽셀). 오브젝트의 기준점(origin)이 된다. */
  groundRow: number;
  /** 나무만: 이 행 위쪽(수관)은 캐릭터보다 위에, 아래쪽(기둥)은 캐릭터보다 아래에 그린다 */
  canopyBottom?: number;
  /** 바닥 그림자 타원의 폭 (아트 픽셀). 높이는 폭의 SHADOW_ASPECT */
  shadowW: number;
  /** 배치 가중치 */
  weight: number;
}

// 나무·바위 그림체: GBA 시대 RPG 필드 같은 밝은 픽셀아트 (클로버 모양 잎 뭉치로 채운 수관, 4~5톤 녹색,
// 퍼진 뿌리, 짙은 1칸 외곽선 / 각진 회색 바위). 크기는 원본에 맞춰 나무 높이 53칸(106px), 바위 긴 변 38칸(76px).
// 나무는 배치할 때 무작위로 좌우 반전해 종류 수보다 다양하게 보이게 한다 (docs/environment/README.md)
export const TREE_DEFS: ObstacleDef[] = [
  {
    key: "env_tree_big",
    path: "assets/environment/tree_big.png",
    kind: "tree",
    w: 50,
    h: 53,
    groundRow: 52,
    canopyBottom: 33,
    shadowW: 44,
    weight: 7,
  },
  {
    key: "env_tree_fruit",
    path: "assets/environment/tree_fruit.png",
    kind: "tree",
    w: 47,
    h: 53,
    groundRow: 52,
    canopyBottom: 36,
    shadowW: 42,
    weight: 3,
  },
];

export const ROCK_DEFS: ObstacleDef[] = [
  {
    key: "env_rock_pile",
    path: "assets/environment/rock_pile.png",
    kind: "rock",
    w: 38,
    h: 33,
    groundRow: 32,
    shadowW: 36,
    weight: 3,
  },
  {
    key: "env_rock_wide",
    path: "assets/environment/rock_wide.png",
    kind: "rock",
    w: 38,
    h: 25,
    groundRow: 24,
    shadowW: 36,
    weight: 3,
  },
  {
    key: "env_rock_tall",
    path: "assets/environment/rock_tall.png",
    kind: "rock",
    w: 32,
    h: 38,
    groundRow: 37,
    shadowW: 30,
    weight: 2,
  },
  {
    key: "env_rock_pair",
    path: "assets/environment/rock_pair.png",
    kind: "rock",
    w: 38,
    h: 22,
    groundRow: 21,
    shadowW: 36,
    weight: 2,
  },
];

// 풀숲: 영역은 게임에서 칠하고(TallGrass.ts), 캐릭터 발치를 덮는 앞쪽 풀잎 띠만 이미지로 쓴다
export const TALL_GRASS_FRONT_TEXTURE = "env_tallgrass_front";
/** 앞쪽 풀잎 띠 시트: 프레임 k = 보이는 높이 (k + 5) 아트 픽셀(뾰족한 잎 끝 + 아래 잎몸), 프레임 높이는 18줄 고정 */
export const TALL_GRASS_FRONT_FRAME_W = 148 * ENV_TEX_PX;
export const TALL_GRASS_FRONT_FRAME_H = 18 * ENV_TEX_PX;
export const TALL_GRASS_FRONT_MIN_ROWS = 5;
export const TALL_GRASS_FRONT_MAX_ROWS = 18;

export const ENVIRONMENT_IMAGES: { key: string; path: string }[] = [
  { key: GROUND_TEXTURE, path: "assets/environment/ground.png" },
  ...TREE_DEFS.map(({ key, path }) => ({ key, path })),
  ...ROCK_DEFS.map(({ key, path }) => ({ key, path })),
];

export function pickWeighted(defs: ObstacleDef[]): ObstacleDef {
  const total = defs.reduce((sum, d) => sum + d.weight, 0);
  let roll = Math.random() * total;
  for (const def of defs) {
    roll -= def.weight;
    if (roll < 0) return def;
  }
  return defs[defs.length - 1];
}
