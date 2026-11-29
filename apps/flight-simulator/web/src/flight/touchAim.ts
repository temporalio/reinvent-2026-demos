import * as THREE from 'three';

export interface ScreenTarget { position: THREE.Vector3; radius: number }

/** Choose the nearest visible target, with finger-sized padding around its silhouette. */
export function touchTarget<T extends ScreenTarget>(aim: {x:number;y:number}, camera: THREE.PerspectiveCamera, width: number, height: number, targets: T[]): T | undefined {
  const padding = Math.max(72, Math.min(180, Math.min(width, height) * .14));
  let chosen: T | undefined, best = Infinity;
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  for (const target of targets) {
    const center = target.position.clone().project(camera);
    if (center.z < -1 || center.z > 1) continue;
    const edge = target.position.clone().addScaledVector(right, target.radius).project(camera);
    const radius = Math.abs(edge.x - center.x) * width / 2;
    if (Math.abs(center.x) > 1 + 2*radius/width || Math.abs(center.y) > 1 + 2*radius/height) continue;
    const distance = Math.hypot((center.x - aim.x)*width/2, (center.y - aim.y)*height/2);
    const outside = Math.max(0, distance - radius);
    if (outside <= padding && distance < best) { chosen = target; best = distance; }
  }
  return chosen;
}
