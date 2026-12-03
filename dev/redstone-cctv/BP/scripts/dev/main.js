import '../main.js';
import { checkCapture } from '../camera/capture.js';
import { syncHead } from '../camera/heads.js';
import { DEFAULT } from '../receiver/settings.js';
import { saveTargets } from '../receiver/targets.js';
import { read, reserveCameraId, write } from '../storage/records.js';
import { registerPrisonDemo } from './prison-demo.js';

registerPrisonDemo({DEFAULT, checkCapture, syncHead, write, read, reserveCameraId, saveTargets});
