import * as THREE from 'three';

export interface RealisticPlcRefs {
  group: THREE.Group;
  runLedMat: THREE.MeshStandardMaterial;
  errLedMat: THREE.MeshStandardMaterial;
  profinetLedMat: THREE.MeshStandardMaterial;
  inputLedMats: THREE.MeshStandardMaterial[];
  outputLedMats: THREE.MeshStandardMaterial[];
}

export interface ProcessTankRefs {
  group: THREE.Group;
  liquidMesh: THREE.Mesh;
  liquidSurfaceMesh: THREE.Mesh;
  valveIndicatorMat: THREE.MeshStandardMaterial;
  pumpLedMat: THREE.MeshStandardMaterial;
  levelGaugeCanvas: HTMLCanvasElement;
  levelGaugeTex: THREE.CanvasTexture;
}

/**
 * Builds a high-realism Siemens SIMATIC S7-1200 CPU 1214C DC/DC/DC
 * + SM 1234 Analog I/O Expansion Module + Green PROFINET Cable + Terminal Blocks.
 */
export function buildRealisticS71200(): RealisticPlcRefs {
  const group = new THREE.Group();
  group.userData = { inspectId: 'plc' };

  const lightGrey = new THREE.MeshStandardMaterial({
    color: '#9ca3af',
    metalness: 0.18,
    roughness: 0.45
  });
  const charcoal = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.25,
    roughness: 0.42
  });
  const greenTerminal = new THREE.MeshStandardMaterial({
    color: '#15803d',
    metalness: 0.15,
    roughness: 0.55
  });
  const brassScrew = new THREE.MeshStandardMaterial({
    color: '#eab308',
    metalness: 0.85,
    roughness: 0.25
  });

  // Main stepped S7-1200 housing (authentic Siemens 110mm x 100mm x 75mm proportions)
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.18), lightGrey);
  mainBody.castShadow = true;
  mainBody.userData = { inspectId: 'plc' };
  group.add(mainBody);

  // Top & bottom terminal bay recesses with visible green screw terminal strips
  const topBay = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.065, 0.05), charcoal);
  topBay.position.set(0, 0.18, 0.075);
  group.add(topBay);

  const botBay = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.065, 0.05), charcoal);
  botBay.position.set(0, -0.18, 0.075);
  group.add(botBay);

  const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.042, 0.04), greenTerminal);
  topStrip.position.set(0, 0.18, 0.088);
  group.add(topStrip);

  const botStrip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.042, 0.04), greenTerminal);
  botStrip.position.set(0, -0.18, 0.088);
  group.add(botStrip);

  // Individual brass screw heads on terminal strips
  const screwGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.015, 8).rotateX(Math.PI / 2);
  for (let i = 0; i < 10; i++) {
    const sx = -0.19 + i * 0.042;
    const sTop = new THREE.Mesh(screwGeo, brassScrew);
    sTop.position.set(sx, 0.18, 0.11);
    group.add(sTop);
    const sBot = new THREE.Mesh(screwGeo, brassScrew);
    sBot.position.set(sx, -0.18, 0.11);
    group.add(sBot);
  }

  // High-res printed Siemens S7-1200 faceplate CanvasTexture
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512;
  faceCanvas.height = 320;
  const ctx = faceCanvas.getContext('2d')!;
  ctx.fillStyle = '#1b2432';
  ctx.fillRect(0, 0, 512, 320);

  // Iconic Siemens turquoise header bar
  ctx.fillStyle = '#009999';
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('SIEMENS', 18, 38);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('SIMATIC S7-1200', 310, 36);

  // Model & Part Number
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('CPU 1214C DC/DC/DC', 18, 86);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '14px monospace';
  ctx.fillText('6ES7 214-1AG40-0XB0', 18, 108);

  // Status LED labels
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('RUN/STOP   ERROR   MAINT', 18, 146);

  // DI / DQ LED legends
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('DI a:  .0  .1  .2  .3  .4  .5  .6  .7', 18, 198);
  ctx.fillStyle = '#5eead4';
  ctx.fillText('DQ a:  .0  .1  .2  .3  .4  .5  .6  .7', 18, 256);

  // SIMATIC Memory Card slot graphic
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(365, 68, 125, 34);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.strokeRect(365, 68, 125, 34);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px monospace';
  ctx.fillText('SIMATIC MC', 385, 90);

  // PROFINET port label
  ctx.fillStyle = '#22c55e';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('PROFINET X1 P1', 18, 304);

  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  faceTex.anisotropy = 8;

  const facePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.29),
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.35, metalness: 0.15 })
  );
  facePlane.position.set(0, 0, 0.092);
  facePlane.userData = { inspectId: 'plc' };
  group.add(facePlane);

  // Real 3D Glowing Status LEDs
  const runLedMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 2.2
  });
  const runLed = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.016, 0.014), runLedMat);
  runLed.position.set(-0.2, 0.028, 0.096);
  group.add(runLed);

  const errLedMat = new THREE.MeshStandardMaterial({
    color: '#450a0a',
    emissive: '#ef4444',
    emissiveIntensity: 0
  });
  const errLed = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.016, 0.014), errLedMat);
  errLed.position.set(-0.115, 0.028, 0.096);
  group.add(errLed);

  // 8 DI LEDs (.0 .. .7)
  const inputLedMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: '#064e3b',
      emissive: '#22c55e',
      emissiveIntensity: 0
    });
    inputLedMats.push(mat);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 0.012), mat);
    led.position.set(-0.165 + i * 0.044, -0.022, 0.096);
    group.add(led);
  }

  // 8 DQ LEDs (.0 .. .7)
  const outputLedMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 8; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: '#064e3b',
      emissive: '#22c55e',
      emissiveIntensity: 0
    });
    outputLedMats.push(mat);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 0.012), mat);
    led.position.set(-0.165 + i * 0.044, -0.075, 0.096);
    group.add(led);
  }

  // Bottom RJ45 PROFINET Port + Blinking Link LED + Iconic Green PROFINET Cable
  const rj45 = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.045, 0.04),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 })
  );
  rj45.position.set(-0.12, -0.22, 0.04);
  group.add(rj45);

  const profinetLedMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#22c55e',
    emissiveIntensity: 2.0
  });
  const pnLed = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.012), profinetLedMat);
  pnLed.position.set(-0.075, -0.22, 0.062);
  group.add(pnLed);

  const pnCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.12, -0.23, 0.04),
    new THREE.Vector3(-0.12, -0.32, 0.06),
    new THREE.Vector3(0.08, -0.34, 0.02),
    new THREE.Vector3(0.28, -0.32, 0.05)
  ]);
  const pnCable = new THREE.Mesh(
    new THREE.TubeGeometry(pnCurve, 20, 0.013, 8, false),
    new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.45 })
  );
  group.add(pnCable);

  // Adjacent SM 1234 Analog Signal Module (AI4/AQ2) clipped to the right side
  const sm1234 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.17), lightGrey);
  sm1234.position.set(0.37, 0, -0.005);
  sm1234.castShadow = true;
  group.add(sm1234);

  const smFace = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.28, 0.015), charcoal);
  smFace.position.set(0.37, 0, 0.085);
  group.add(smFace);

  const smStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.15, 0.036, 0.018),
    new THREE.MeshStandardMaterial({ color: '#009999', roughness: 0.35 })
  );
  smStripe.position.set(0.37, 0.12, 0.086);
  group.add(smStripe);

  return {
    group,
    runLedMat,
    errLedMat,
    profinetLedMat,
    inputLedMats,
    outputLedMats
  };
}

/**
 * Builds the 2nd 3D Industrial Station (Levels 7-8):
 * Transparent Glass Process Tank + Live Liquid + Proportional Valve (QW66) + Drain Pump (Q0.7) + Level Transmitter (IW66).
 */
export function buildProcessTankStation(): ProcessTankRefs {
  const group = new THREE.Group();
  group.position.set(0.4, 0, 0);
  group.userData = { inspectId: 'tank' };

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.86,
    roughness: 0.22
  });
  const darkSteel = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.7,
    roughness: 0.35
  });
  const pipeMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.88,
    roughness: 0.18
  });

  // Heavy structural tripod support legs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.82, 14), darkSteel);
    leg.position.set(Math.cos(a) * 0.92, 0.41, Math.sin(a) * 0.92);
    leg.castShadow = true;
    group.add(leg);
  }

  // Bottom & Top Stainless Flanges + 12 Bolts each
  const flangeGeo = new THREE.CylinderGeometry(1.08, 1.08, 0.1, 32);
  const botFlange = new THREE.Mesh(flangeGeo, steelMat);
  botFlange.position.y = 0.82;
  botFlange.castShadow = true;
  group.add(botFlange);

  const topFlange = new THREE.Mesh(flangeGeo, steelMat);
  topFlange.position.y = 3.12;
  topFlange.castShadow = true;
  group.add(topFlange);

  const boltGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.14, 6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b1 = new THREE.Mesh(boltGeo, darkSteel);
    b1.position.set(Math.cos(a) * 1.0, 0.82, Math.sin(a) * 1.0);
    group.add(b1);
    const b2 = new THREE.Mesh(boltGeo, darkSteel);
    b2.position.set(Math.cos(a) * 1.0, 3.12, Math.sin(a) * 1.0);
    group.add(b2);
  }

  // Transparent Borosilicate Glass Tank Shell
  const glassTank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 0.96, 2.22, 36, 1, true),
    new THREE.MeshPhysicalMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.26,
      roughness: 0.06,
      metalness: 0.08,
      side: THREE.DoubleSide
    })
  );
  glassTank.position.y = 1.97;
  glassTank.userData = { inspectId: 'tank' };
  group.add(glassTank);

  // Live Animated Liquid Column (height scaled 0.02 .. 1.0 dynamically)
  const liquidMat = new THREE.MeshStandardMaterial({
    color: '#06b6d4',
    emissive: '#0891b2',
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.78,
    roughness: 0.15,
    metalness: 0.1
  });
  const liquidGeo = new THREE.CylinderGeometry(0.91, 0.91, 2.1, 32);
  liquidGeo.translate(0, 1.05, 0); // pivot at bottom!
  const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
  liquidMesh.position.y = 0.88;
  liquidMesh.scale.y = 0.35;
  group.add(liquidMesh);

  const liquidSurfaceMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.91, 32).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: '#67e8f9',
      emissive: '#22d3ee',
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.85
    })
  );
  liquidSurfaceMesh.position.y = 0.88 + 2.1 * 0.35;
  group.add(liquidSurfaceMesh);

  // Ultrasonic Level Transmitter (IW66) on top center + Digital Readout
  const sensorHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.14, 0.32, 18),
    new THREE.MeshStandardMaterial({ color: '#009999', metalness: 0.4, roughness: 0.35 })
  );
  sensorHousing.position.set(0, 3.32, 0);
  group.add(sensorHousing);

  const levelGaugeCanvas = document.createElement('canvas');
  levelGaugeCanvas.width = 256;
  levelGaugeCanvas.height = 128;
  const levelGaugeTex = new THREE.CanvasTexture(levelGaugeCanvas);
  levelGaugeTex.colorSpace = THREE.SRGBColorSpace;

  const gaugeScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.23),
    new THREE.MeshStandardMaterial({
      map: levelGaugeTex,
      emissiveMap: levelGaugeTex,
      emissive: '#ffffff',
      emissiveIntensity: 1.2
    })
  );
  gaugeScreen.position.set(0, 3.35, 0.22);
  group.add(gaugeScreen);

  // Inlet Supply Pipe + Proportional Control Valve (QW66) on left
  const inletCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.6, 2.6, 0),
    new THREE.Vector3(-1.6, 2.6, 0),
    new THREE.Vector3(-0.65, 2.6, 0),
    new THREE.Vector3(-0.55, 3.16, 0)
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(inletCurve, 24, 0.08, 12, false), pipeMat));

  const valveBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.42, 0.28),
    new THREE.MeshStandardMaterial({ color: '#2563eb', metalness: 0.4, roughness: 0.35 })
  );
  valveBody.position.set(-1.6, 2.86, 0);
  valveBody.castShadow = true;
  group.add(valveBody);

  const valveIndicatorMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#22c55e',
    emissiveIntensity: 0.2
  });
  const valveLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), valveIndicatorMat);
  valveLed.position.set(-1.6, 3.12, 0);
  group.add(valveLed);

  // Outlet Drain Pipe + Centrifugal Pump (Q0.7) on right
  const drainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.95, 1.02, 0),
    new THREE.Vector3(1.65, 1.02, 0),
    new THREE.Vector3(1.85, 0.42, 0),
    new THREE.Vector3(2.9, 0.42, 0)
  ]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(drainCurve, 24, 0.08, 12, false), pipeMat));

  const pumpBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.36, 20).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#009999', metalness: 0.45, roughness: 0.35 })
  );
  pumpBody.position.set(2.25, 0.42, 0);
  pumpBody.castShadow = true;
  group.add(pumpBody);

  const pumpLedMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#22c55e',
    emissiveIntensity: 0.1
  });
  const pumpLed = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 12), pumpLedMat);
  pumpLed.position.set(2.25, 0.72, 0);
  group.add(pumpLed);

  return {
    group,
    liquidMesh,
    liquidSurfaceMesh,
    valveIndicatorMat,
    pumpLedMat,
    levelGaugeCanvas,
    levelGaugeTex
  };
}

/**
 * Compressed air puff particle system for Pneumatic Pusher (Q0.2).
 */
export class AirBurstSystem {
  private particles: { mesh: THREE.Mesh; vx: number; vy: number; vz: number; life: number }[] = [];
  private geo = new THREE.SphereGeometry(0.045, 8, 8);
  private mat = new THREE.MeshBasicMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.65
  });

  constructor(private readonly scene: THREE.Scene) {}

  public emit(origin: THREE.Vector3): void {
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(this.geo, this.mat.clone());
      m.position.copy(origin);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 0.4 + Math.random() * 1.1,
        vz: (Math.random() - 0.5) * 1.4,
        life: 0.45 + Math.random() * 0.25
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.addScalar(dt * 3.2);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life * 1.1);
    }
  }
}
