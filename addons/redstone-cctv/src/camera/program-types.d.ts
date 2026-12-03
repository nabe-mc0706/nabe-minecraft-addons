// Steps produced when a receiver with classic settings first opens the program editor.
export type ReturnKeysStep = { type: 'returnKeys'; jump: boolean; sneak: boolean };
export type PlacedCameraStep = {
  type: 'camera'; cameraId: number | 'checked'; preset: 'cctv';
  posMode: 'camera'; lookMode: 'camera'; easeTime: number; easeType: string;
};
export type FadeStep = {
  type: 'fade'; colorId: string; r: number; g: number; b: number;
  fadeIn: number; hold: number; fadeOut: number;
};
export type DefaultProgramStep = ReturnKeysStep | PlacedCameraStep | FadeStep
  | { type: 'wait'; seconds: number }
  | { type: 'reset' }
  | { type: 'patrol'; seconds: number; easeTime: number; easeType: string; loops: number };

export type DesignScope = { mode: 'checked' | 'all' }
  | { mode: 'single'; cameraKey: string; cameraId: number };
