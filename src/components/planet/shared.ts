/**
 * 장면의 여러 부분이 함께 읽는 값. 매 프레임 바뀌므로 React 상태가 아니라 객체 하나로 주고받습니다.
 */
export interface SceneShared {
  /** 카메라가 건물에 다가가 있는 정도. 0 이면 행성 전체를 멀리서, 1 이면 가까이에서 봅니다. */
  zoom: number;
  /** 별 조각을 다 모은 순간의 시각(초). 축하 장면이 없으면 -1 */
  celebrateAt: number;
  /** 별 조각을 모두 모았으면 참 */
  complete: boolean;
}

export function createShared(): SceneShared {
  return { zoom: 0, celebrateAt: -1, complete: false };
}
