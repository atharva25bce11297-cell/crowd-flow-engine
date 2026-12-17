import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { registerTwinSnapshotCapturer } from './snapshotBus';

/**
 * Registers a synchronous on-demand PNG capture callback for the active R3F WebGL canvas.
 * Calls gl.render(scene, camera) immediately before toDataURL so screenshots are never blank
 * even without preserveDrawingBuffer: true overhead.
 */
export function CanvasSnapshotBridge() {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    registerTwinSnapshotCapturer(() => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    });
    return () => registerTwinSnapshotCapturer(null);
  }, [gl, scene, camera]);

  return null;
}
