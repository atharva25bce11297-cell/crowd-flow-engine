type SnapshotCapturer = () => string | null;

let activeCapturer: SnapshotCapturer | null = null;

export function registerTwinSnapshotCapturer(fn: SnapshotCapturer | null): void {
  activeCapturer = fn;
}

export function captureTwinCanvasSnapshot(): string | null {
  if (!activeCapturer) return null;
  try {
    return activeCapturer();
  } catch {
    return null;
  }
}
