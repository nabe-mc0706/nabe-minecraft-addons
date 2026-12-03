import { system, world } from '@minecraft/server';
import { repairCameraHeads } from './camera/heads.js';
import {
  handleBlockBreak, handleBlockPlacement, pruneRemovedBlocks, registerComponents,
} from './runtime/blocks.js';
import {
  handleButtonInput, handlePlayerLeave, handlePlayerSpawn, tickSessions, useRemoteOnTarget,
} from './runtime/player.js';
import { migrateWorldRecords } from './storage/migration.js';
import { invalidateRecord } from './storage/records.js';

function startCctv() {
  world.afterEvents.worldLoad.subscribe(() => {
    system.runJob(migrateWorldRecords(world, (key, error) => console.warn('[CCTV] ' + key + ': ' + error), invalidateRecord));
  });
  system.beforeEvents.startup.subscribe(registerComponents);
  world.beforeEvents.playerInteractWithBlock.subscribe(useRemoteOnTarget);
  world.beforeEvents.playerInteractWithEntity.subscribe(useRemoteOnTarget);
  world.afterEvents.playerPlaceBlock.subscribe(handleBlockPlacement);
  world.afterEvents.playerBreakBlock.subscribe(handleBlockBreak);
  world.afterEvents.playerButtonInput.subscribe(handleButtonInput);
  world.afterEvents.playerSpawn.subscribe(handlePlayerSpawn);
  world.afterEvents.playerLeave.subscribe(handlePlayerLeave);
  system.runInterval(tickSessions, 1);
  system.runInterval(pruneRemovedBlocks, 200);
  system.runInterval(repairCameraHeads, 40);
}

startCctv();
