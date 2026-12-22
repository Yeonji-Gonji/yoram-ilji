/** `next build` 가 페이지를 만드는 중인지. 운영 중 재검증·첫 요청 렌더에서는 false 다. */
export const isBuildPhase = (): boolean =>
  process.env.NEXT_PHASE === 'phase-production-build';
