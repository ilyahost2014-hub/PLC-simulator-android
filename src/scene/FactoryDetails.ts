import * as THREE from 'three';

/**
 * High-detail v4.0 Industrial 3D Props & Architectural Details:
 * - Armored power cable from S7-1200 cabinet to conveyor motor (TubeGeometry)
 * - Cooling fins on 3-phase drive motor
 * - SITOP 24V PSU + 3 circuit breakers + blue slotted cable ducts on cabinet
 * - Industrial factory back wall with Sector A-12 signage & daylight clerestory windows
 * - Safety corner bollards around the robot & conveyor cell
 */
export function attachV4IndustrialDetails(
  scene: THREE.Scene,
  cabinetGroup: THREE.Group,
  motorGroup: THREE.Group,
  robotElbow: THREE.Group,
  robotShoulder: THREE.Group
): void {
  const darkMetal = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.72,
    roughness: 0.34
  });
  const rubberBlack = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.12,
    roughness: 0.82
  });
  const siemensTeal = new THREE.MeshStandardMaterial({
    color: '#009999',
    metalness: 0.45,
    roughness: 0.32
  });
  const yellowSafety = new THREE.MeshStandardMaterial({
    color: '#eab308',
    metalness: 0.25,
    roughness: 0.4
  });

  // 1. Motor radial cooling fins & fan shroud
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.36, 0.36), siemensTeal);
    fin.position.set(0, 0, -0.34);
    fin.rotation.z = angle;
    motorGroup.add(fin);
  }
  const fanCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.155, 0.14, 0.1, 20).rotateX(Math.PI / 2),
    darkMetal
  );
  fanCap.position.set(0, 0, -0.58);
  motorGroup.add(fanCap);

  // 2. Flexible armored power cable (TubeGeometry) from Cabinet to Conveyor Motor
  const cableCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.4, 0.95, 1.65),
    new THREE.Vector3(-2.6, 0.08, 1.35),
    new THREE.Vector3(-3.3, 0.05, 0.2),
    new THREE.Vector3(-3.95, 0.06, -0.85),
    new THREE.Vector3(-3.95, 0.82, -0.95)
  ]);
  const cableGeo = new THREE.TubeGeometry(cableCurve, 36, 0.032, 10, false);
  const cableMesh = new THREE.Mesh(cableGeo, rubberBlack);
  cableMesh.castShadow = true;
  scene.add(cableMesh);

  // 3. Control Cabinet DIN-Rail Extras: SITOP 24V PSU, 3 Circuit Breakers, Blue Slotted Cable Ducts
  const ductMat = new THREE.MeshStandardMaterial({
    color: '#1d4ed8',
    metalness: 0.15,
    roughness: 0.55
  });
  const topDuct = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.065, 0.065), ductMat);
  topDuct.position.set(0, 1.8, 0.02);
  cabinetGroup.add(topDuct);

  const botDuct = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.065, 0.065), ductMat);
  botDuct.position.set(0, 1.2, 0.02);
  cabinetGroup.add(botDuct);

  // SITOP PSU100S 24V DC (far right of DIN rail)
  const psu = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.36, 0.16),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.78, roughness: 0.28 })
  );
  psu.position.set(0.56, 1.5, 0.07);
  cabinetGroup.add(psu);

  const psuLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 0.025, 0.02),
    new THREE.MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 2.6 })
  );
  psuLed.position.set(0.56, 1.62, 0.155);
  cabinetGroup.add(psuLed);

  // 3 Miniature Circuit Breakers (MCBs) on far left of DIN rail
  for (let i = 0; i < 3; i++) {
    const bx = -0.68 + i * 0.042;
    const mcb = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.22, 0.14),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 })
    );
    mcb.position.set(bx, 1.5, 0.06);
    cabinetGroup.add(mcb);

    const toggle = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.035, 0.04),
      new THREE.MeshStandardMaterial({ color: i === 0 ? '#ef4444' : '#2563eb', roughness: 0.35 })
    );
    toggle.position.set(bx, 1.52, 0.14);
    cabinetGroup.add(toggle);
  }

  // 4. Upgraded Robot Details: Shoulder Hydraulic Balancer + 4-Cup Vacuum Crossbar
  const balancer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.72, 16),
    darkMetal
  );
  balancer.position.set(0.16, 0.42, 0);
  balancer.rotation.z = 0.22;
  robotShoulder.add(balancer);

  const cross1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.06), darkMetal);
  cross1.position.set(-1.32, -0.36, 0);
  robotElbow.add(cross1);

  const cross2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.42), darkMetal);
  cross2.position.set(-1.32, -0.36, 0);
  robotElbow.add(cross2);

  for (const [cx, cz] of [
    [-0.17, 0],
    [0.17, 0],
    [0, -0.17],
    [0, 0.17]
  ]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 0.06, 14), rubberBlack);
    cup.position.set(-1.32 + cx, -0.41, cz);
    robotElbow.add(cup);
  }

  // 5. Industrial Factory Back Wall + Sector Signage + Daylight Windows
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 1024;
  wallCanvas.height = 256;
  const wCtx = wallCanvas.getContext('2d')!;
  wCtx.fillStyle = '#111827';
  wCtx.fillRect(0, 0, 1024, 256);
  wCtx.fillStyle = '#00a19c';
  wCtx.fillRect(0, 210, 1024, 18);
  wCtx.fillStyle = '#cbd5e1';
  wCtx.font = 'bold 52px monospace';
  wCtx.fillText('SECTOR A-12 // SIMATIC S7-1200 LINE', 48, 128);
  wCtx.fillStyle = '#64748b';
  wCtx.font = 'bold 26px monospace';
  wCtx.fillText('AUTOMATED CONVEYOR & ROBOT PALLETIZING CELL', 48, 178);

  const wallTex = new THREE.CanvasTexture(wallCanvas);
  wallTex.colorSpace = THREE.SRGBColorSpace;

  const backWall = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 6.2),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.85, metalness: 0.15 })
  );
  backWall.position.set(1.0, 3.1, -4.6);
  scene.add(backWall);

  const signBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.8),
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.5, metalness: 0.2 })
  );
  signBoard.position.set(0.8, 3.3, -4.55);
  scene.add(signBoard);

  // Safety corner bollards around the automation cell
  for (const [bx, bz] of [
    [-4.8, 2.6],
    [4.4, 2.8],
    [-4.8, -2.2],
    [7.8, -2.2]
  ]) {
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.82, 16), yellowSafety);
    bollard.position.set(bx, 0.41, bz);
    bollard.castShadow = true;
    scene.add(bollard);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.12, 16), rubberBlack);
    cap.position.set(bx, 0.78, bz);
    scene.add(cap);
  }
}
