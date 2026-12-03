import '@minecraft/server';

// State names and value types declared by BP/blocks/camera.json and receiver.json.
type CameraBlockState = 'cctv:articulated' | 'cctv:powered';

declare module '@minecraft/server' {
  interface BlockPermutation {
    getState(state: CameraBlockState): boolean | undefined;
    withState(state: CameraBlockState, value: boolean): BlockPermutation;
  }
}
