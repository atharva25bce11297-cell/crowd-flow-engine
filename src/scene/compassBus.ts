type CompassListener = (azimuthRad: number) => void;

const listeners = new Set<CompassListener>();
let latestAzimuthRad = 0;

export function publishCompassAzimuth(azimuthRad: number): void {
  if (Math.abs(azimuthRad - latestAzimuthRad) < 0.006) return;
  latestAzimuthRad = azimuthRad;
  listeners.forEach((cb) => cb(azimuthRad));
}

export function subscribeCompassAzimuth(cb: CompassListener): () => void {
  listeners.add(cb);
  cb(latestAzimuthRad);
  return () => {
    listeners.delete(cb);
  };
}
