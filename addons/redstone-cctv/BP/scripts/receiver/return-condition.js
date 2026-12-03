// The numeric mode lives in already-saved receiver settings.
export function receiverReturnsOnPowerOff(settings) {
  return settings?.mode === 1;
}
