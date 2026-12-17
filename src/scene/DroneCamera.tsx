import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { simEngine, useSimStore } from '../store/useSimStore';
import { publishCompassAzimuth } from './compassBus';
import { gridToWorldX, gridToWorldZ } from './coords';

export function DroneCamera() {
  const cameraPreset = useSimStore((s) => s.cameraPreset);
  const cameraTrigger = useSimStore((s) => s.cameraTrigger);
  const extrudeSeq = useSimStore((s) => s.extrudeSeq);
  const gridVersion = useSimStore((s) => s.gridVersion);
  const setFreeViewSilent = useSimStore((s) => s.setFreeViewSilent);
  const viewportTool = useSimStore((s) => s.viewportTool);
  const hotspot = useSimStore((s) => s.telemetry.hotspot);

  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();

  const desiredPos = useRef(new THREE.Vector3(0, 32, 34));
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));
  const animating = useRef(true);

  const swoopRef = useRef<{
    active: boolean;
    t: number;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    t: 1,
    startPos: new THREE.Vector3(0, 52, 0.1),
    endPos: new THREE.Vector3(0, 32, 34),
    target: new THREE.Vector3(0, 0, 0),
  });
  const lastExtrudeRef = useRef(0);

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    []
  );

  useEffect(() => {
    if (cameraPreset === 'FREE_VIEW') {
      animating.current = false;
      return;
    }

    const { cols, rows, cells } = simEngine.grid;
    let minX = cols, maxX = 0, minZ = rows, maxZ = 0;
    let foundWall = false;
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        if (cells[z * cols + x] === 1) {
          foundWall = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }
    }
    const cx = foundWall ? gridToWorldX((minX + maxX + 1) * 0.5, cols) : 0;
    const cz = foundWall ? gridToWorldZ((minZ + maxZ + 1) * 0.5, rows) : 0;
    const spanW = foundWall ? Math.max(24, maxX - minX + 2) : cols;
    const spanH = foundWall ? Math.max(20, maxZ - minZ + 2) : rows;
    const diagSpan = Math.max(spanW * 0.62, spanH * 0.85);

    if (cameraPreset === 'OVERVIEW') {
      desiredPos.current.set(cx, Math.max(30, diagSpan * 0.78), cz + Math.max(32, diagSpan * 0.72));
      desiredTarget.current.set(cx, 0, cz);
    } else if (cameraPreset === 'TOP_DOWN') {
      desiredPos.current.set(cx, Math.max(50, Math.max(spanW, spanH) * 0.88), cz + 0.05);
      desiredTarget.current.set(cx, 0, cz);
    } else if (cameraPreset === 'FIRST_PERSON' || cameraPreset === 'STREET_LEVEL') {
      const eyeY = cameraPreset === 'FIRST_PERSON' ? 1.75 : 4.6;
      const tgtY = cameraPreset === 'FIRST_PERSON' ? 1.4 : 1.2;
      desiredPos.current.set(cx - spanW * 0.32, eyeY, cz + spanH * 0.08);
      desiredTarget.current.set(cx + spanW * 0.14, tgtY, cz);
    } else if (cameraPreset === 'SIDE_PROFILE') {
      desiredPos.current.set(cx, 13, cz + spanH * 0.92);
      desiredTarget.current.set(cx, 1.0, cz);
    } else if (cameraPreset === 'LOCK_ON') {
      const hx = hotspot ? gridToWorldX(hotspot.x, cols) : cx;
      const hz = hotspot ? gridToWorldZ(hotspot.z, rows) : cz;
      desiredPos.current.set(hx - 4, 15, hz + 14);
      desiredTarget.current.set(hx, 0.5, hz);
    }

    if (extrudeSeq !== lastExtrudeRef.current) {
      lastExtrudeRef.current = extrudeSeq;
      if (!reducedMotion && extrudeSeq > 0) {
        const startPos = new THREE.Vector3(cx, 52, cz + 0.1);
        const endPos = desiredPos.current.clone();
        camera.position.copy(startPos);
        if (controlsRef.current) {
          controlsRef.current.target.set(cx, 0, cz);
          controlsRef.current.update();
        }
        swoopRef.current = {
          active: true,
          t: 0,
          startPos,
          endPos,
          target: new THREE.Vector3(cx, 0, cz),
        };
        animating.current = false;
        return;
      } else if (reducedMotion) {
        camera.position.copy(desiredPos.current);
        if (controlsRef.current) {
          controlsRef.current.target.copy(desiredTarget.current);
          controlsRef.current.update();
        }
        animating.current = false;
        return;
      }
    }

    animating.current = true;
  }, [cameraPreset, cameraTrigger, gridVersion, extrudeSeq, reducedMotion]);

  useFrame((_, delta) => {
    if (controlsRef.current) {
      const az = Math.atan2(
        camera.position.x - controlsRef.current.target.x,
        camera.position.z - controlsRef.current.target.z
      );
      publishCompassAzimuth(az);
    }

    if (swoopRef.current.active && controlsRef.current) {
      swoopRef.current.t = Math.min(1, swoopRef.current.t + delta / 0.75);
      const easeOut = 1 - Math.pow(1 - swoopRef.current.t, 3);
      camera.position.lerpVectors(swoopRef.current.startPos, swoopRef.current.endPos, easeOut);
      camera.position.y += Math.sin(easeOut * Math.PI) * 3.5;
      controlsRef.current.target.copy(swoopRef.current.target);
      controlsRef.current.update();
      if (swoopRef.current.t >= 1) {
        swoopRef.current.active = false;
      }
      return;
    }

    if (!animating.current || !controlsRef.current) return;
    const t = Math.min(1, delta * 4.5);
    camera.position.lerp(desiredPos.current, t);
    controlsRef.current.target.lerp(desiredTarget.current, t);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.12 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.12
    ) {
      animating.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      enableRotate={viewportTool === 'ORBIT'}
      enablePan={viewportTool === 'ORBIT'}
      minDistance={5}
      maxDistance={125}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        swoopRef.current.active = false;
        animating.current = false;
        if (cameraPreset !== 'FREE_VIEW') {
          setFreeViewSilent();
        }
      }}
    />
  );
}
