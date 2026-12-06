import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MissionSceneConfig, SimulationMetrics } from '../levels/missions';
import { PhysicalInputs, PhysicalOutputs, PlcMode } from '../plc/types';
import {
  createCardboardTexture,
  createConveyorBeltTextures,
  createFactoryFloorTexture,
  createHazardStripeTexture
} from './textures';

export type CameraPreset = 'overview' | 'conveyor' | 'plc' | 'sorting';

interface SimBox {
  id: number;
  mesh: THREE.Mesh;
  isReject: boolean;
  width: number;
  height: number;
  depth: number;
  vx: number;
  vy: number;
  vz: number;
  rotVx: number;
  rotVz: number;
  state: 'on_belt' | 'pushed' | 'falling_exit' | 'settled';
  counted: boolean;
  ageAfterSettled: number;
}

export class FactoryScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  // Dynamic visual references
  private beltMap!: THREE.CanvasTexture;
  private beltBump!: THREE.CanvasTexture;
  private rollers: THREE.Mesh[] = [];
  private pusherRodGroup!: THREE.Group;
  private pusherExtension = 0; // 0..1

  private exitLaserMesh!: THREE.Mesh;
  private exitLedMat!: THREE.MeshStandardMaterial;
  private heightLaserMesh!: THREE.Mesh;
  private heightLedMat!: THREE.MeshStandardMaterial;

  // Stack light materials + dynamic point light
  private stackRedMat!: THREE.MeshStandardMaterial;
  private stackAmberMat!: THREE.MeshStandardMaterial;
  private stackGreenMat!: THREE.MeshStandardMaterial;
  private stackLight!: THREE.PointLight;

  // S7-1200 PLC LEDs
  private plcRunLedMat!: THREE.MeshStandardMaterial;
  private plcErrLedMat!: THREE.MeshStandardMaterial;
  private plcInputLedMats: THREE.MeshStandardMaterial[] = [];
  private plcOutputLedMats: THREE.MeshStandardMaterial[] = [];

  // Shared box assets
  private goodBoxMat!: THREE.MeshStandardMaterial;
  private rejectBoxMat!: THREE.MeshStandardMaterial;

  // Physics & simulation state
  private boxes: SimBox[] = [];
  private nextBoxId = 1;
  private spawnTimer = 0;
  private currentBeltSpeed = 0; // m/s
  private jamSimulated = false;

  // Smooth camera transition
  private camTargetPos: THREE.Vector3 | null = null;
  private camTargetLook: THREE.Vector3 | null = null;

  private sceneConfig: MissionSceneConfig = {
    spawnRejects: false,
    rejectRatio: 0,
    useAnalogSpeed: false,
    spawnIntervalSec: 2.8,
    enableJamButton: false
  };

  public metrics: SimulationMetrics = this.createEmptyMetrics();
  private prevStartBtn = false;
  private hadConveyorRunning = false;
  private prevFaultLamp = false;
  private prevAnalogPct = -1;

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement) {
    this.container = container;

    // 1. High-DPI WebGL Renderer tuned for flagship mobile GPUs (iQOO 15 / Snapdragon)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.setSize(container.clientWidth || 360, container.clientHeight || 300);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // 2. Scene + Procedural Studio/Factory IBL Reflections
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c111b');
    this.scene.fog = new THREE.FogExp2('#0c111b', 0.032);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3. Camera + Mobile Touch OrbitControls
    this.camera = new THREE.PerspectiveCamera(
      44,
      (container.clientWidth || 360) / (container.clientHeight || 300),
      0.1,
      60
    );
    this.camera.position.set(4.8, 4.3, 6.4);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 15.0;
    this.controls.target.set(0.2, 1.1, 0);
    this.controls.update();

    // Cancel camera tween if user touches the screen
    this.controls.addEventListener('start', () => {
      this.camTargetPos = null;
      this.camTargetLook = null;
    });

    // 4. Build Lights, Floor, Conveyor, S7-1200, Sensors, Pusher, Bins
    this.setupLighting();
    this.buildEnvironment();
    this.buildConveyor();
    this.buildSensorsAndPusher();
    this.buildStackLight();
    this.buildSiemensS71200();
    this.buildBins();

    // Shared box PBR materials
    this.goodBoxMat = new THREE.MeshStandardMaterial({
      map: createCardboardTexture(false),
      roughness: 0.78,
      metalness: 0.04
    });
    this.rejectBoxMat = new THREE.MeshStandardMaterial({
      map: createCardboardTexture(true),
      roughness: 0.42,
      metalness: 0.28
    });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private createEmptyMetrics(): SimulationMetrics {
    return {
      goodBoxesDelivered: 0,
      rejectBoxesSorted: 0,
      rejectBoxesMissed: 0,
      goodBoxesWronglyPushed: 0,
      conveyorRanAfterStartRelease: false,
      stopOrEstopVerified: false,
      analogSpeedAdjusted: false,
      jamFaultTriggeredAndReset: false,
      currentBeltSpeedPct: 0
    };
  }

  public setMissionConfig(cfg: MissionSceneConfig): void {
    this.sceneConfig = cfg;
    this.resetSimulation();
  }

  public setJamSimulated(active: boolean): void {
    this.jamSimulated = active;
  }

  public resetSimulation(): void {
    for (const b of this.boxes) {
      this.scene.remove(b.mesh);
      b.mesh.geometry.dispose();
    }
    this.boxes = [];
    this.spawnTimer = 0.6;
    this.currentBeltSpeed = 0;
    this.pusherExtension = 0;
    this.jamSimulated = false;
    this.hadConveyorRunning = false;
    this.prevFaultLamp = false;
    this.prevAnalogPct = -1;
    this.metrics = this.createEmptyMetrics();
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (preset === 'overview') {
      this.camTargetPos = new THREE.Vector3(4.8, 4.3, 6.4);
      this.camTargetLook = new THREE.Vector3(0.2, 1.1, 0);
    } else if (preset === 'conveyor') {
      this.camTargetPos = new THREE.Vector3(0.5, 3.1, 5.2);
      this.camTargetLook = new THREE.Vector3(0.2, 1.0, 0);
    } else if (preset === 'plc') {
      this.camTargetPos = new THREE.Vector3(-2.6, 2.2, 3.8);
      this.camTargetLook = new THREE.Vector3(-2.5, 1.35, 1.85);
    } else if (preset === 'sorting') {
      this.camTargetPos = new THREE.Vector3(2.4, 2.7, 3.6);
      this.camTargetLook = new THREE.Vector3(0.3, 1.2, 0.2);
    }
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#b8d4ff', '#1e293b', 0.65);
    this.scene.add(hemi);

    // Main factory overhead key light with crisp 2048x2048 shadows
    const dir = new THREE.DirectionalLight('#fff8ed', 2.2);
    dir.position.set(5.5, 9.5, 6.0);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 2048;
    dir.shadow.mapSize.height = 2048;
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 25;
    dir.shadow.camera.left = -7.5;
    dir.shadow.camera.right = 7.5;
    dir.shadow.camera.top = 7.5;
    dir.shadow.camera.bottom = -7.5;
    dir.shadow.bias = -0.0004;
    this.scene.add(dir);

    // Cool industrial rim light
    const rim = new THREE.DirectionalLight('#38bdf8', 0.9);
    rim.position.set(-6, 5, -5);
    this.scene.add(rim);
  }

  private buildEnvironment(): void {
    const floorTex = createFactoryFloorTexture();
    const floorGeo = new THREE.PlaneGeometry(34, 34);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.42,
      metalness: 0.18
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Safety perimeter painted line around the conveyor cell
    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(11.4, 0.01, 5.2));
    const borderMat = new THREE.LineBasicMaterial({ color: '#f59e0b' });
    const border = new THREE.LineSegments(borderGeo, borderMat);
    border.position.set(0.3, 0.012, 0.5);
    this.scene.add(border);
  }

  private buildConveyor(): void {
    const group = new THREE.Group();
    const length = 8.4;
    const width = 1.24;
    const beltY = 1.0;

    const aluMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      metalness: 0.82,
      roughness: 0.28
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.65,
      roughness: 0.38
    });
    const siemensBlueMat = new THREE.MeshStandardMaterial({
      color: '#009999',
      metalness: 0.45,
      roughness: 0.35
    });

    // Belt surface with scrolling PBR chevron texture
    const { map, bumpMap } = createConveyorBeltTextures();
    this.beltMap = map;
    this.beltBump = bumpMap;
    // Rotate belt texture so chevrons move along +X
    this.beltMap.center.set(0.5, 0.5);
    this.beltMap.rotation = -Math.PI / 2;
    this.beltBump.center.set(0.5, 0.5);
    this.beltBump.rotation = -Math.PI / 2;

    const beltGeo = new THREE.BoxGeometry(length, 0.08, width - 0.12);
    const beltMat = new THREE.MeshStandardMaterial({
      map: this.beltMap,
      bumpMap: this.beltBump,
      bumpScale: 0.025,
      roughness: 0.72,
      metalness: 0.12
    });
    const belt = new THREE.Mesh(beltGeo, beltMat);
    belt.position.set(0, beltY - 0.04, 0);
    belt.receiveShadow = true;
    belt.castShadow = true;
    group.add(belt);

    // Side extruded aluminum rails
    const railGeo = new THREE.BoxGeometry(length + 0.25, 0.18, 0.08);
    const frontRail = new THREE.Mesh(railGeo, aluMat);
    frontRail.position.set(0, beltY - 0.02, width / 2);
    frontRail.castShadow = true;
    frontRail.receiveShadow = true;
    group.add(frontRail);

    const backRail = new THREE.Mesh(railGeo, aluMat);
    backRail.position.set(0, beltY - 0.02, -width / 2);
    backRail.castShadow = true;
    backRail.receiveShadow = true;
    group.add(backRail);

    // Guide rails above belt (with gap at x = 0 on front side for reject chute!)
    const guideMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      metalness: 0.5,
      roughness: 0.3
    });
    const backGuide = new THREE.Mesh(new THREE.BoxGeometry(length, 0.05, 0.03), guideMat);
    backGuide.position.set(0, beltY + 0.12, -width / 2 + 0.04);
    group.add(backGuide);

    const frontGuideLeft = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.05, 0.03), guideMat);
    frontGuideLeft.position.set(-2.5, beltY + 0.12, width / 2 - 0.04);
    group.add(frontGuideLeft);

    const frontGuideRight = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.05, 0.03), guideMat);
    frontGuideRight.position.set(2.5, beltY + 0.12, width / 2 - 0.04);
    group.add(frontGuideRight);

    // End stainless steel rollers
    const rollerGeo = new THREE.CylinderGeometry(0.11, 0.11, width - 0.06, 24);
    rollerGeo.rotateX(Math.PI / 2);
    const rollerMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      metalness: 0.9,
      roughness: 0.2
    });
    for (const rx of [-length / 2, length / 2]) {
      const roller = new THREE.Mesh(rollerGeo, rollerMat);
      roller.position.set(rx, beltY - 0.06, 0);
      roller.castShadow = true;
      group.add(roller);
      this.rollers.push(roller);
    }

    // 4 pairs of heavy steel legs + crossbars
    const legPositions = [-3.6, -1.2, 1.2, 3.6];
    const legGeo = new THREE.BoxGeometry(0.09, beltY - 0.08, 0.09);
    const footGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.04, 16);
    for (const lx of legPositions) {
      for (const lz of [-width / 2 + 0.04, width / 2 - 0.04]) {
        const leg = new THREE.Mesh(legGeo, darkSteelMat);
        leg.position.set(lx, (beltY - 0.08) / 2, lz);
        leg.castShadow = true;
        leg.receiveShadow = true;
        group.add(leg);

        const foot = new THREE.Mesh(footGeo, aluMat);
        foot.position.set(lx, 0.02, lz);
        group.add(foot);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, width - 0.12), darkSteelMat);
      cross.position.set(lx, 0.35, 0);
      group.add(cross);
    }

    // Siemens-style 3-phase drive motor & gearbox at drive end
    const motorGroup = new THREE.Group();
    motorGroup.position.set(-length / 2 + 0.25, beltY - 0.12, -width / 2 - 0.35);
    const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.26), darkSteelMat);
    gearbox.castShadow = true;
    motorGroup.add(gearbox);

    const motorBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.44, 24).rotateX(Math.PI / 2),
      siemensBlueMat
    );
    motorBody.position.set(0, 0, -0.34);
    motorBody.castShadow = true;
    motorGroup.add(motorBody);

    const terminalBox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), siemensBlueMat);
    terminalBox.position.set(0, 0.18, -0.3);
    motorGroup.add(terminalBox);

    group.add(motorGroup);
    this.scene.add(group);
  }

  private buildSensorsAndPusher(): void {
    const aluMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      metalness: 0.85,
      roughness: 0.25
    });
    const sensorBodyMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.35,
      roughness: 0.4
    });

    // 1. Exit Photoelectric Sensor (I0.3) at x = 2.6
    const exitX = 2.6;
    const postGeo = new THREE.BoxGeometry(0.06, 1.35, 0.06);
    const backPost = new THREE.Mesh(postGeo, aluMat);
    backPost.position.set(exitX, 0.675, -0.74);
    backPost.castShadow = true;
    this.scene.add(backPost);

    const frontPost = new THREE.Mesh(postGeo, aluMat);
    frontPost.position.set(exitX, 0.675, 0.74);
    frontPost.castShadow = true;
    this.scene.add(frontPost);

    const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), sensorBodyMat);
    emitter.position.set(exitX, 1.24, -0.68);
    this.scene.add(emitter);

    const reflector = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.14, 0.04),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.1 })
    );
    reflector.position.set(exitX, 1.24, 0.68);
    this.scene.add(reflector);

    this.exitLedMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 0.2
    });
    const exitLed = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), this.exitLedMat);
    exitLed.position.set(exitX, 1.34, -0.68);
    this.scene.add(exitLed);

    const laserGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.32, 8);
    laserGeo.rotateX(Math.PI / 2);
    const laserMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.85
    });
    this.exitLaserMesh = new THREE.Mesh(laserGeo, laserMat);
    this.exitLaserMesh.position.set(exitX, 1.24, 0);
    this.scene.add(this.exitLaserMesh);

    // 2. Height Inspection Gantry (I0.4) at x = 0.0
    const archGroup = new THREE.Group();
    const tallPostGeo = new THREE.BoxGeometry(0.08, 1.95, 0.08);
    const p1 = new THREE.Mesh(tallPostGeo, aluMat);
    p1.position.set(-0.35, 0.975, -0.78);
    p1.castShadow = true;
    archGroup.add(p1);

    const p2 = new THREE.Mesh(tallPostGeo, aluMat);
    p2.position.set(-0.35, 0.975, 0.78);
    p2.castShadow = true;
    archGroup.add(p2);

    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.64), aluMat);
    topBar.position.set(-0.35, 1.92, 0);
    topBar.castShadow = true;
    archGroup.add(topBar);

    this.heightLedMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.2
    });
    const hLed = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), this.heightLedMat);
    hLed.position.set(-0.35, 1.98, 0);
    archGroup.add(hLed);

    const hLaserGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.48, 8);
    hLaserGeo.rotateX(Math.PI / 2);
    this.heightLaserMesh = new THREE.Mesh(
      hLaserGeo,
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85 })
    );
    this.heightLaserMesh.position.set(-0.35, 1.64, 0);
    archGroup.add(this.heightLaserMesh);
    this.scene.add(archGroup);

    // 3. Pneumatic Reject Pusher Cylinder (Q0.2) at x = 0.0, back side
    const cylBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.95),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.75, roughness: 0.3 })
    );
    cylBase.position.set(0.05, 1.24, -1.22);
    cylBase.castShadow = true;
    this.scene.add(cylBase);

    const cylStand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), aluMat);
    cylStand.position.set(0.05, 0.575, -1.22);
    cylStand.castShadow = true;
    this.scene.add(cylStand);

    this.pusherRodGroup = new THREE.Group();
    this.pusherRodGroup.position.set(0.05, 1.24, -0.72);

    const chromeMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      metalness: 0.96,
      roughness: 0.12
    });
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, 1.15, 16).rotateX(Math.PI / 2),
      chromeMat
    );
    rod.position.set(0, 0, -0.52);
    rod.castShadow = true;
    this.pusherRodGroup.add(rod);

    const hazardTex = createHazardStripeTexture();
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.32, 0.06),
      new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.45, metalness: 0.2 })
    );
    plate.position.set(0, 0, 0.06);
    plate.castShadow = true;
    this.pusherRodGroup.add(plate);

    this.scene.add(this.pusherRodGroup);
  }

  private buildStackLight(): void {
    const mastX = 3.55;
    const mastZ = -0.82;
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.035, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 })
    );
    mast.position.set(mastX, 1.1, mastZ);
    mast.castShadow = true;
    this.scene.add(mast);

    this.stackGreenMat = new THREE.MeshStandardMaterial({
      color: '#16a34a',
      emissive: '#22c55e',
      emissiveIntensity: 0.08,
      roughness: 0.25,
      metalness: 0.1
    });
    this.stackAmberMat = new THREE.MeshStandardMaterial({
      color: '#d97706',
      emissive: '#f59e0b',
      emissiveIntensity: 0.08,
      roughness: 0.25,
      metalness: 0.1
    });
    this.stackRedMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#ef4444',
      emissiveIntensity: 0.08,
      roughness: 0.25,
      metalness: 0.1
    });

    const domeGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.18, 20);
    const gDome = new THREE.Mesh(domeGeo, this.stackGreenMat);
    gDome.position.set(mastX, 2.24, mastZ);
    this.scene.add(gDome);

    const aDome = new THREE.Mesh(domeGeo, this.stackAmberMat);
    aDome.position.set(mastX, 2.44, mastZ);
    this.scene.add(aDome);

    const rDome = new THREE.Mesh(domeGeo, this.stackRedMat);
    rDome.position.set(mastX, 2.64, mastZ);
    this.scene.add(rDome);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.098, 0.098, 0.05, 20),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.4 })
    );
    cap.position.set(mastX, 2.76, mastZ);
    this.scene.add(cap);

    this.stackLight = new THREE.PointLight('#22c55e', 0, 5);
    this.stackLight.position.set(mastX, 2.45, mastZ);
    this.scene.add(this.stackLight);
  }

  private buildSiemensS71200(): void {
    // Control cabinet pedestal in front-left showing live S7-1200 CPU 1214C on DIN rail
    const cabinet = new THREE.Group();
    cabinet.position.set(-2.5, 0, 1.85);
    cabinet.rotation.y = 0.22;

    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.15, 0.42),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.4, roughness: 0.5 })
    );
    stand.position.set(0, 0.575, 0);
    stand.castShadow = true;
    stand.receiveShadow = true;
    cabinet.add(stand);

    // Backplate & DIN rail
    const backplate = new THREE.Mesh(
      new THREE.BoxGeometry(1.05, 0.72, 0.05),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6, roughness: 0.4 })
    );
    backplate.position.set(0, 1.48, -0.06);
    backplate.castShadow = true;
    cabinet.add(backplate);

    const dinRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.07, 0.03),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.2 })
    );
    dinRail.position.set(0, 1.48, -0.02);
    cabinet.add(dinRail);

    // Siemens S7-1200 CPU 1214C body
    const plcBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.42, 0.16),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.25, roughness: 0.45 })
    );
    plcBody.position.set(0, 1.48, 0.07);
    plcBody.castShadow = true;
    cabinet.add(plcBody);

    // Iconic Siemens dark charcoal face + turquoise SIMATIC stripe
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.36, 0.02),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
    );
    face.position.set(0, 1.48, 0.155);
    cabinet.add(face);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.045, 0.024),
      new THREE.MeshStandardMaterial({ color: '#00a19c', roughness: 0.35, metalness: 0.2 })
    );
    stripe.position.set(0, 1.62, 0.158);
    cabinet.add(stripe);

    // CPU Status LEDs: RUN/STOP + ERROR
    this.plcRunLedMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 1.4
    });
    const runLed = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.02), this.plcRunLedMat);
    runLed.position.set(-0.2, 1.56, 0.165);
    cabinet.add(runLed);

    this.plcErrLedMat = new THREE.MeshStandardMaterial({
      color: '#450a0a',
      emissive: '#ef4444',
      emissiveIntensity: 0
    });
    const errLed = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.02), this.plcErrLedMat);
    errLed.position.set(-0.15, 1.56, 0.165);
    cabinet.add(errLed);

    // 6 Input LEDs (I0.0..I0.5) top row
    this.plcInputLedMats = [];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#064e3b',
        emissive: '#22c55e',
        emissiveIntensity: 0
      });
      this.plcInputLedMats.push(mat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 0.018), mat);
      led.position.set(-0.12 + i * 0.052, 1.51, 0.165);
      cabinet.add(led);
    }

    // 5 Output LEDs (Q0.0..Q0.4) bottom row
    this.plcOutputLedMats = [];
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#064e3b',
        emissive: '#22c55e',
        emissiveIntensity: 0
      });
      this.plcOutputLedMats.push(mat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 0.018), mat);
      led.position.set(-0.12 + i * 0.052, 1.38, 0.165);
      cabinet.add(led);
    }

    this.scene.add(cabinet);
  }

  private buildBins(): void {
    const binMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.45,
      roughness: 0.5
    });
    const rejectBinMat = new THREE.MeshStandardMaterial({
      color: '#451a1f',
      metalness: 0.4,
      roughness: 0.5
    });

    // Exit delivery bin (good boxes) at x = 5.05
    const exitBin = new THREE.Group();
    exitBin.position.set(5.05, 0, 0);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.5), binMat);
    floor.position.y = 0.04;
    floor.receiveShadow = true;
    exitBin.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({
      color: '#0f766e',
      metalness: 0.4,
      roughness: 0.45
    });
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.06), wallMat);
    w1.position.set(0, 0.34, 0.72);
    exitBin.add(w1);
    const w2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.06), wallMat);
    w2.position.set(0, 0.34, -0.72);
    exitBin.add(w2);
    const w3 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 1.5), wallMat);
    w3.position.set(0.72, 0.34, 0);
    exitBin.add(w3);
    this.scene.add(exitBin);

    // Side reject chute & bin at x = 0.05, z = 1.65
    const chute = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.06, 1.15),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.75, roughness: 0.25 })
    );
    chute.position.set(0.05, 0.78, 1.15);
    chute.rotation.x = 0.32;
    chute.receiveShadow = true;
    this.scene.add(chute);

    const rBin = new THREE.Group();
    rBin.position.set(0.05, 0, 2.05);
    const rFloor = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 1.15), rejectBinMat);
    rFloor.position.y = 0.04;
    rFloor.receiveShadow = true;
    rBin.add(rFloor);

    const rw1 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.06), rejectBinMat);
    rw1.position.set(0, 0.28, 0.55);
    rBin.add(rw1);
    const rw2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 1.15), rejectBinMat);
    rw2.position.set(-0.62, 0.28, 0);
    rBin.add(rw2);
    const rw3 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 1.15), rejectBinMat);
    rw3.position.set(0.62, 0.28, 0);
    rBin.add(rw3);
    this.scene.add(rBin);
  }

  private spawnBox(): void {
    // Don't spawn if entrance zone is occupied
    const blocked = this.boxes.some(
      (b) => b.state === 'on_belt' && b.mesh.position.x < -2.6
    );
    if (blocked) return;

    const isReject = this.sceneConfig.spawnRejects && Math.random() < this.sceneConfig.rejectRatio;
    const width = isReject ? 0.56 : 0.52;
    const height = isReject ? 0.78 : 0.44;
    const depth = isReject ? 0.56 : 0.52;

    const geo = new THREE.BoxGeometry(width, height, depth);
    const mesh = new THREE.Mesh(geo, isReject ? this.rejectBoxMat : this.goodBoxMat);
    mesh.position.set(-3.85, 1.0 + height / 2, (Math.random() - 0.5) * 0.14);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    this.boxes.push({
      id: this.nextBoxId++,
      mesh,
      isReject,
      width,
      height,
      depth,
      vx: 0,
      vy: 0,
      vz: 0,
      rotVx: 0,
      rotVz: 0,
      state: 'on_belt',
      counted: false,
      ageAfterSettled: 0
    });
  }

  /**
   * Advances 3D physics, updates sensor detections, updates LEDs/stack lights, and renders a frame.
   */
  public update(
    dtSec: number,
    plcMode: PlcMode,
    outputs: PhysicalOutputs,
    panelInputs: {
      startBtn: boolean;
      stopBtn: boolean;
      eStopNc: boolean;
      resetBtn: boolean;
      speedPotAnalog: number;
    }
  ): PhysicalInputs {
    const dt = Math.min(dtSec, 0.05);

    // 1. Target conveyor belt speed
    let targetSpeed = 0;
    if (outputs.conveyorMotor) {
      if (this.sceneConfig.useAnalogSpeed) {
        const ratio = Math.max(0, Math.min(1, outputs.vfdSpeedAnalog / 27648));
        targetSpeed = ratio * 2.1;
      } else {
        targetSpeed = 1.45;
      }
    }
    // Smooth motor acceleration/deceleration inertia
    this.currentBeltSpeed += (targetSpeed - this.currentBeltSpeed) * Math.min(1, dt * 6.5);
    const speedPct = Math.round((this.currentBeltSpeed / 2.1) * 100);
    this.metrics.currentBeltSpeedPct = speedPct;

    // Scroll belt texture & spin rollers
    if (this.currentBeltSpeed > 0.005) {
      this.beltMap.offset.y -= this.currentBeltSpeed * dt * 0.58;
      this.beltBump.offset.y = this.beltMap.offset.y;
      for (const r of this.rollers) {
        r.rotation.z -= this.currentBeltSpeed * dt * 8.5;
      }
    }

    // Track Mission 1 / 4 / 5 behavioral metrics
    if (outputs.conveyorMotor) {
      this.hadConveyorRunning = true;
      if (!panelInputs.startBtn && this.prevStartBtn) {
        this.metrics.conveyorRanAfterStartRelease = true;
      }
      if (!panelInputs.startBtn && this.hadConveyorRunning) {
        this.metrics.conveyorRanAfterStartRelease = true;
      }
    } else if (this.hadConveyorRunning && (panelInputs.stopBtn || !panelInputs.eStopNc)) {
      this.metrics.stopOrEstopVerified = true;
    }
    this.prevStartBtn = panelInputs.startBtn;

    if (this.sceneConfig.useAnalogSpeed && outputs.conveyorMotor && outputs.vfdSpeedAnalog > 1000) {
      const potPct = Math.round((panelInputs.speedPotAnalog / 27648) * 100);
      if (this.prevAnalogPct >= 0 && Math.abs(potPct - this.prevAnalogPct) >= 12) {
        this.metrics.analogSpeedAdjusted = true;
      }
      if (this.prevAnalogPct < 0) this.prevAnalogPct = potPct;
    }

    if (outputs.lampFault) {
      this.prevFaultLamp = true;
    } else if (this.prevFaultLamp && panelInputs.resetBtn) {
      this.metrics.jamFaultTriggeredAndReset = true;
    }

    // 2. Pneumatic pusher rod motion
    const targetPush = outputs.pusherExtend ? 1 : 0;
    this.pusherExtension += (targetPush - this.pusherExtension) * Math.min(1, dt * 16);
    this.pusherRodGroup.position.z = -0.72 + this.pusherExtension * 1.18;

    // 3. Spawn boxes while conveyor is running
    if (this.currentBeltSpeed > 0.15) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnBox();
        this.spawnTimer = this.sceneConfig.spawnIntervalSec;
      }
    }

    // 4. Update boxes physics & sensor checks
    let photoTriggered = this.jamSimulated;
    let heightTriggered = false;

    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      const pos = b.mesh.position;

      if (b.state === 'on_belt') {
        // If jam is simulated and box is at exit sensor, hold it there!
        const heldByJam = this.jamSimulated && Math.abs(pos.x - 2.6) < 0.35;
        if (!heldByJam) {
          pos.x += this.currentBeltSpeed * dt;
        }

        // Check height sensor at x = -0.35 (only tall boxes reach y >= 1.62)
        if (Math.abs(pos.x - -0.35) < b.width * 0.55 && pos.y + b.height / 2 >= 1.62) {
          heightTriggered = true;
        }

        // Check exit photoelectric sensor at x = 2.6
        if (Math.abs(pos.x - 2.6) < b.width * 0.55) {
          photoTriggered = true;
        }

        // Check pneumatic pusher collision at x ≈ 0.05
        const pusherFrontZ = this.pusherRodGroup.position.z + 0.09;
        if (
          this.pusherExtension > 0.28 &&
          Math.abs(pos.x - 0.05) < 0.45 &&
          pusherFrontZ > pos.z - b.depth / 2
        ) {
          b.state = 'pushed';
          b.vz = 3.2;
          b.vx = this.currentBeltSpeed * 0.35;
          b.vy = 0.6;
          b.rotVx = 2.6;
          if (!b.counted) {
            b.counted = true;
            if (b.isReject) {
              this.metrics.rejectBoxesSorted += 1;
            } else {
              this.metrics.goodBoxesWronglyPushed += 1;
            }
          }
        }

        // Reached end of conveyor belt -> drop into exit bin
        if (pos.x > 4.25) {
          b.state = 'falling_exit';
          b.vx = Math.max(0.85, this.currentBeltSpeed);
          b.vy = 0.2;
          b.rotVz = -2.2;
          if (!b.counted) {
            b.counted = true;
            if (b.isReject) {
              this.metrics.rejectBoxesMissed += 1;
            } else {
              this.metrics.goodBoxesDelivered += 1;
            }
          }
        }
      } else if (b.state === 'pushed' || b.state === 'falling_exit') {
        b.vy -= 9.81 * dt;
        pos.x += b.vx * dt;
        pos.y += b.vy * dt;
        pos.z += b.vz * dt;
        b.mesh.rotation.x += b.rotVx * dt;
        b.mesh.rotation.z += b.rotVz * dt;

        const floorY = 0.1 + b.height / 2;
        if (pos.y <= floorY) {
          pos.y = floorY;
          b.state = 'settled';
          b.vx = 0;
          b.vy = 0;
          b.vz = 0;
        }
      } else if (b.state === 'settled') {
        b.ageAfterSettled += dt;
        if (b.ageAfterSettled > 4.0) {
          b.mesh.scale.multiplyScalar(Math.max(0.01, 1 - dt * 2.5));
          if (b.mesh.scale.x < 0.08) {
            this.scene.remove(b.mesh);
            b.mesh.geometry.dispose();
            this.boxes.splice(i, 1);
          }
        }
      }
    }

    // 5. Update sensor visual beams & LEDs
    this.exitLaserMesh.scale.y = photoTriggered ? 0.45 : 1.0;
    this.exitLaserMesh.position.z = photoTriggered ? -0.36 : 0;
    this.exitLedMat.emissiveIntensity = photoTriggered ? 2.6 : 0.2;

    this.heightLaserMesh.scale.y = heightTriggered ? 0.42 : 1.0;
    this.heightLaserMesh.position.z = heightTriggered ? -0.38 : 0;
    this.heightLedMat.emissiveIntensity = heightTriggered ? 2.6 : 0.2;

    // 6. Update Stack Light Tower
    this.stackGreenMat.emissiveIntensity = outputs.lampRun ? 2.4 : 0.06;
    this.stackAmberMat.emissiveIntensity = outputs.lampReady ? 2.4 : 0.06;
    this.stackRedMat.emissiveIntensity = outputs.lampFault ? 2.8 : 0.06;

    if (outputs.lampFault) {
      this.stackLight.color.set('#ef4444');
      this.stackLight.intensity = 2.2;
    } else if (outputs.lampReady) {
      this.stackLight.color.set('#f59e0b');
      this.stackLight.intensity = 1.6;
    } else if (outputs.lampRun) {
      this.stackLight.color.set('#22c55e');
      this.stackLight.intensity = 1.5;
    } else {
      this.stackLight.intensity = 0;
    }

    // 7. Update 3D Siemens S7-1200 CPU LEDs
    if (plcMode === 'RUN') {
      this.plcRunLedMat.color.set('#22c55e');
      this.plcRunLedMat.emissive.set('#22c55e');
      this.plcRunLedMat.emissiveIntensity = 2.2;
    } else {
      this.plcRunLedMat.color.set('#f59e0b');
      this.plcRunLedMat.emissive.set('#f59e0b');
      this.plcRunLedMat.emissiveIntensity = 1.6;
    }
    this.plcErrLedMat.emissiveIntensity = outputs.lampFault ? 2.5 : 0;

    const inBits = [
      panelInputs.startBtn,
      panelInputs.stopBtn,
      panelInputs.eStopNc,
      photoTriggered,
      heightTriggered,
      panelInputs.resetBtn
    ];
    inBits.forEach((v, idx) => {
      if (this.plcInputLedMats[idx]) {
        this.plcInputLedMats[idx].emissiveIntensity = v ? 2.4 : 0;
      }
    });

    const outBits = [
      outputs.conveyorMotor,
      outputs.lampRun,
      outputs.pusherExtend,
      outputs.lampReady,
      outputs.lampFault
    ];
    outBits.forEach((v, idx) => {
      if (this.plcOutputLedMats[idx]) {
        this.plcOutputLedMats[idx].emissiveIntensity = v ? 2.4 : 0;
      }
    });

    // 8. Smooth camera preset interpolation
    if (this.camTargetPos && this.camTargetLook) {
      this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 6));
      this.controls.target.lerp(this.camTargetLook, Math.min(1, dt * 6));
      if (this.camera.position.distanceTo(this.camTargetPos) < 0.04) {
        this.camTargetPos = null;
        this.camTargetLook = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    return {
      startBtn: panelInputs.startBtn,
      stopBtn: panelInputs.stopBtn,
      eStopNc: panelInputs.eStopNc,
      photoSensor: photoTriggered,
      heightSensor: heightTriggered,
      resetBtn: panelInputs.resetBtn,
      speedPotAnalog: panelInputs.speedPotAnalog
    };
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
