import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { MissionSceneConfig, SimulationMetrics } from '../levels/missions';
import { FaultInjectionState, InspectedObjectInfo, PhysicalInputs, PhysicalOutputs, PlcMode } from '../plc/types';
import { attachV4IndustrialDetails } from './FactoryDetails';
import { AirBurstSystem, buildProcessTankStation, buildRealisticS71200, ProcessTankRefs } from './RealisticModels';
import {
  createCardboardTexture,
  createConveyorBeltTextures,
  createFactoryFloorTexture,
  createHazardStripeTexture
} from './textures';

export type CameraPreset = 'overview' | 'conveyor' | 'plc' | 'sorting' | 'robot';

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
  state: 'on_belt' | 'on_belt2' | 'held_by_robot' | 'palletized' | 'pushed' | 'falling_exit' | 'settled';
  counted: boolean;
  ageAfterSettled: number;
}

export class FactoryScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  public ultraGraphics = true;

  // Conveyor #1 visuals
  private beltMap!: THREE.CanvasTexture;
  private beltBump!: THREE.CanvasTexture;
  private rollers: THREE.Mesh[] = [];
  private pusherRodGroup!: THREE.Group;
  private pusherExtension = 0;

  // Conveyor #2 + Robot Palletizer visuals (v3.0)
  private conv2Group!: THREE.Group;
  private conv2BeltMap!: THREE.CanvasTexture;
  private exitBinGroup!: THREE.Group;
  private robotGroup!: THREE.Group;
  private robotYaw!: THREE.Group;
  private robotShoulder!: THREE.Group;
  private robotElbow!: THREE.Group;
  private robotVacuumMat!: THREE.MeshStandardMaterial;
  private robotSensorLedMat!: THREE.MeshStandardMaterial;
  private cabinetGroup!: THREE.Group;
  private motorGroup!: THREE.Group;
  private conveyorGroup!: THREE.Group;
  private sensorsGroup!: THREE.Group;
  private binsGroup!: THREE.Group;
  private tankRefs!: ProcessTankRefs;
  private airBurst!: AirBurstSystem;
  private profinetLedMat!: THREE.MeshStandardMaterial;
  private prevPusherOut = false;
  private tankLevelPct = 28;
  private lastTankGaugeKey = '';
  private pnBlinkAccum = 0;
  private raycaster = new THREE.Raycaster();
  public faults: FaultInjectionState = { photoSensorBroken: false, motorOverheat: false, valveStuckClosed: false };

  // Robot state machine
  private robotState: 'idle' | 'pick_down' | 'lift' | 'swing_to_pallet' | 'place_down' | 'return_home' = 'idle';
  private robotTimer = 0;
  private robotTargetBox: SimBox | null = null;
  private palletSlotIndex = 0;

  // Sensors
  private exitLaserMesh!: THREE.Mesh;
  private exitLedMat!: THREE.MeshStandardMaterial;
  private heightLaserMesh!: THREE.Mesh;
  private heightLedMat!: THREE.MeshStandardMaterial;

  // Stack light
  private stackRedMat!: THREE.MeshStandardMaterial;
  private stackAmberMat!: THREE.MeshStandardMaterial;
  private stackGreenMat!: THREE.MeshStandardMaterial;
  private stackLight!: THREE.PointLight;

  // S7-1200 PLC LEDs
  private plcRunLedMat!: THREE.MeshStandardMaterial;
  private plcErrLedMat!: THREE.MeshStandardMaterial;
  private plcInputLedMats: THREE.MeshStandardMaterial[] = [];
  private plcOutputLedMats: THREE.MeshStandardMaterial[] = [];

  // Live 3D SINAMICS VFD + 3D KTP700
  private vfdCanvas!: HTMLCanvasElement;
  private vfdTex!: THREE.CanvasTexture;
  private lastVfdText = '';
  private hmi3dCanvas!: HTMLCanvasElement;
  private hmi3dTex!: THREE.CanvasTexture;
  private hmi3dRedrawAccum = 0;

  private goodBoxMat!: THREE.MeshStandardMaterial;
  private rejectBoxMat!: THREE.MeshStandardMaterial;
  private goodBoxGeo!: THREE.BoxGeometry;
  private rejectBoxGeo!: THREE.BoxGeometry;
  private lastHmiKey = '';

  private boxes: SimBox[] = [];
  private nextBoxId = 1;
  private spawnTimer = 0;
  private currentBeltSpeed = 0;
  private currentBelt2Speed = 0;
  private jamSimulated = false;

  private camTargetPos: THREE.Vector3 | null = null;
  private camTargetLook: THREE.Vector3 | null = null;

  private sceneConfig: MissionSceneConfig = {
    spawnRejects: false,
    rejectRatio: 0,
    useAnalogSpeed: false,
    spawnIntervalSec: 2.8,
    enableJamButton: false,
    enableRobotLine: false
  };

  public metrics: SimulationMetrics = this.createEmptyMetrics();
  private prevStartBtn = false;
  private hadConveyorRunning = false;
  private prevFaultLamp = false;
  private prevAnalogPct = -1;

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement) {
    this.container = container;
    const initW = container.clientWidth || 360;
    const initH = container.clientHeight || 300;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0a0f1a');
    this.scene.fog = new THREE.FogExp2('#0a0f1a', 0.024);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Fallback safely on restricted Android WebView GPUs
    }

    this.camera = new THREE.PerspectiveCamera(44, initW / initH, 0.1, 75);
    this.camera.position.set(5.2, 4.5, 6.8);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 18.0;
    this.controls.target.set(0.8, 1.1, 0);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camTargetPos = null;
      this.camTargetLook = null;
    });

    try {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.36, 0.48, 0.88);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.ultraGraphics = false;
    }

    this.setupLighting();
    this.buildFactoryHall();
    this.buildConveyor();
    this.buildSensorsAndPusher();
    this.buildStackLight();
    this.buildControlCabinet();
    this.buildBins();
    this.buildRobotCell();
    attachV4IndustrialDetails(this.scene, this.cabinetGroup, this.motorGroup, this.robotElbow, this.robotShoulder);
    this.tankRefs = buildProcessTankStation();
    this.tankRefs.group.visible = false;
    this.scene.add(this.tankRefs.group);
    this.airBurst = new AirBurstSystem(this.scene);

    this.goodBoxMat = new THREE.MeshStandardMaterial({
      map: createCardboardTexture(false),
      roughness: 0.78,
      metalness: 0.04
    });
    this.rejectBoxMat = new THREE.MeshStandardMaterial({
      map: createCardboardTexture(true),
      roughness: 0.38,
      metalness: 0.32
    });
    this.goodBoxGeo = new THREE.BoxGeometry(0.52, 0.44, 0.52);
    this.rejectBoxGeo = new THREE.BoxGeometry(0.56, 0.78, 0.56);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public setUltraGraphics(enabled: boolean): void {
    this.ultraGraphics = enabled;
    this.renderer.setPixelRatio(
      enabled ? Math.min(window.devicePixelRatio || 1, 2.5) : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    this.handleResize();
  }

  private createEmptyMetrics(): SimulationMetrics {
    return {
      goodBoxesDelivered: 0,
      rejectBoxesSorted: 0,
      rejectBoxesMissed: 0,
      goodBoxesWronglyPushed: 0,
      boxesPalletized: 0,
      conveyorRanAfterStartRelease: false,
      stopOrEstopVerified: false,
      analogSpeedAdjusted: false,
      jamFaultTriggeredAndReset: false,
      currentBeltSpeedPct: 0,
      tankLevelPct: 28,
      tankStableSec: 0
    };
  }

  public setMissionConfig(cfg: MissionSceneConfig): void {
    this.sceneConfig = cfg;
    const tankMode = cfg.stationType === 'tank';
    const robotMode = !tankMode && Boolean(cfg.enableRobotLine);
    this.conveyorGroup.visible = !tankMode;
    this.sensorsGroup.visible = !tankMode;
    this.binsGroup.visible = !tankMode;
    this.conv2Group.visible = robotMode;
    this.robotGroup.visible = robotMode;
    this.exitBinGroup.visible = !tankMode && !robotMode;
    this.tankRefs.group.visible = tankMode;
    this.resetSimulation();
  }

  public setJamSimulated(active: boolean): void {
    this.jamSimulated = active;
  }

  public resetSimulation(): void {
    for (const b of this.boxes) {
      this.scene.remove(b.mesh);
    }
    this.boxes = [];
    this.spawnTimer = 0.6;
    this.currentBeltSpeed = 0;
    this.currentBelt2Speed = 0;
    this.pusherExtension = 0;
    this.jamSimulated = false;
    this.hadConveyorRunning = false;
    this.prevFaultLamp = false;
    this.prevAnalogPct = -1;
    this.robotState = 'idle';
    this.robotTimer = 0;
    this.robotTargetBox = null;
    this.palletSlotIndex = 0;
    this.tankLevelPct = 28;
    this.metrics = this.createEmptyMetrics();
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (preset === 'overview') {
      this.camTargetPos = new THREE.Vector3(5.2, 4.5, 6.8);
      this.camTargetLook = new THREE.Vector3(0.8, 1.1, 0);
    } else if (preset === 'conveyor') {
      this.camTargetPos = new THREE.Vector3(0.5, 3.1, 5.2);
      this.camTargetLook = new THREE.Vector3(0.2, 1.0, 0);
    } else if (preset === 'plc') {
      this.camTargetPos = new THREE.Vector3(-2.35, 2.05, 3.65);
      this.camTargetLook = new THREE.Vector3(-2.35, 1.48, 1.85);
    } else if (preset === 'sorting') {
      this.camTargetPos = new THREE.Vector3(2.4, 2.7, 3.6);
      this.camTargetLook = new THREE.Vector3(0.3, 1.2, 0.2);
    } else if (preset === 'robot') {
      this.camTargetPos = new THREE.Vector3(7.6, 3.6, 3.8);
      this.camTargetLook = new THREE.Vector3(5.2, 1.2, 0.8);
    }
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#c8e1ff', '#1e293b', 0.65);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight('#fff7eb', 2.25);
    dir.position.set(6.0, 10.2, 6.5);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 2048;
    dir.shadow.mapSize.height = 2048;
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 28;
    dir.shadow.camera.left = -9;
    dir.shadow.camera.right = 10;
    dir.shadow.camera.top = 9;
    dir.shadow.camera.bottom = -9;
    dir.shadow.bias = -0.0004;
    this.scene.add(dir);

    const rim = new THREE.DirectionalLight('#38bdf8', 1.0);
    rim.position.set(-6.5, 5.2, -5.5);
    this.scene.add(rim);
  }

  private buildFactoryHall(): void {
    const floorTex = createFactoryFloorTexture();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(42, 42),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.36, metalness: 0.22 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const border = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(14.0, 0.01, 6.6)),
      new THREE.LineBasicMaterial({ color: '#f59e0b' })
    );
    border.position.set(1.4, 0.012, 0.6);
    this.scene.add(border);

    const steelMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.72,
      roughness: 0.38
    });
    const ledStripMat = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#bae6fd',
      emissiveIntensity: 2.2
    });

    for (const [cx, cz] of [
      [-6.5, -4.5],
      [8.6, -4.5],
      [-6.5, 5.2],
      [8.6, 5.2]
    ]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.34, 6.2, 0.34), steelMat);
      col.position.set(cx, 3.1, cz);
      col.castShadow = true;
      this.scene.add(col);
    }

    for (const bx of [-3.2, 3.8]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 9.8), steelMat);
      beam.position.set(bx, 5.8, 0.3);
      this.scene.add(beam);
      const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 1.8), steelMat);
      fixture.position.set(bx, 5.62, 0);
      this.scene.add(fixture);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 1.6), ledStripMat);
      led.position.set(bx, 5.56, 0);
      this.scene.add(led);
    }
  }

  private buildConveyor(): void {
    const group = new THREE.Group();
    this.conveyorGroup = group;
    const length = 8.4;
    const width = 1.24;
    const beltY = 1.0;

    const aluMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.24 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.68, roughness: 0.36 });
    const siemensBlueMat = new THREE.MeshStandardMaterial({ color: '#009999', metalness: 0.48, roughness: 0.32 });

    const { map, bumpMap } = createConveyorBeltTextures();
    this.beltMap = map;
    this.beltBump = bumpMap;
    this.beltMap.center.set(0.5, 0.5);
    this.beltMap.rotation = -Math.PI / 2;
    this.beltBump.center.set(0.5, 0.5);
    this.beltBump.rotation = -Math.PI / 2;

    const belt = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.08, width - 0.12),
      new THREE.MeshStandardMaterial({
        map: this.beltMap,
        bumpMap: this.beltBump,
        bumpScale: 0.028,
        roughness: 0.72,
        metalness: 0.12
      })
    );
    belt.position.set(0, beltY - 0.04, 0);
    belt.receiveShadow = true;
    belt.castShadow = true;
    group.add(belt);

    const railGeo = new THREE.BoxGeometry(length + 0.25, 0.18, 0.08);
    for (const rz of [-width / 2, width / 2]) {
      const rail = new THREE.Mesh(railGeo, aluMat);
      rail.position.set(0, beltY - 0.02, rz);
      rail.castShadow = true;
      group.add(rail);
    }

    const guideMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.55, roughness: 0.28 });
    const backGuide = new THREE.Mesh(new THREE.BoxGeometry(length, 0.05, 0.03), guideMat);
    backGuide.position.set(0, beltY + 0.12, -width / 2 + 0.04);
    group.add(backGuide);

    const frontGuideLeft = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.05, 0.03), guideMat);
    frontGuideLeft.position.set(-2.5, beltY + 0.12, width / 2 - 0.04);
    group.add(frontGuideLeft);

    const frontGuideRight = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.05, 0.03), guideMat);
    frontGuideRight.position.set(2.5, beltY + 0.12, width / 2 - 0.04);
    group.add(frontGuideRight);

    const rollerGeo = new THREE.CylinderGeometry(0.11, 0.11, width - 0.06, 24);
    rollerGeo.rotateX(Math.PI / 2);
    const rollerMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.92, roughness: 0.16 });
    for (const rx of [-length / 2, length / 2]) {
      const roller = new THREE.Mesh(rollerGeo, rollerMat);
      roller.position.set(rx, beltY - 0.06, 0);
      roller.castShadow = true;
      group.add(roller);
      this.rollers.push(roller);
    }

    const legGeo = new THREE.BoxGeometry(0.09, beltY - 0.08, 0.09);
    for (const lx of [-3.6, -1.2, 1.2, 3.6]) {
      for (const lz of [-width / 2 + 0.04, width / 2 - 0.04]) {
        const leg = new THREE.Mesh(legGeo, darkSteelMat);
        leg.position.set(lx, (beltY - 0.08) / 2, lz);
        leg.castShadow = true;
        group.add(leg);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, width - 0.12), darkSteelMat);
      cross.position.set(lx, 0.35, 0);
      group.add(cross);
    }

    const motorGroup = new THREE.Group();
    motorGroup.userData = { inspectId: 'motor' };
    this.motorGroup = motorGroup;
    motorGroup.position.set(-length / 2 + 0.25, beltY - 0.12, -width / 2 - 0.35);
    motorGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.26), darkSteelMat));
    const motorBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.44, 24).rotateX(Math.PI / 2),
      siemensBlueMat
    );
    motorBody.position.set(0, 0, -0.34);
    motorGroup.add(motorBody);
    group.add(motorGroup);

    this.scene.add(group);
  }

  private buildRobotCell(): void {
    // 1. Outfeed Conveyor #2 (Q0.5) at x = 4.9, running along +Z from z = -0.5 to z = +2.4
    this.conv2Group = new THREE.Group();
    const aluMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.24 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.68, roughness: 0.36 });

    const { map } = createConveyorBeltTextures();
    this.conv2BeltMap = map;
    this.conv2BeltMap.repeat.set(1, 2.5);

    const belt2 = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.08, 3.0),
      new THREE.MeshStandardMaterial({ map: this.conv2BeltMap, roughness: 0.72, metalness: 0.12 })
    );
    belt2.position.set(4.9, 0.94, 0.9);
    belt2.receiveShadow = true;
    belt2.castShadow = true;
    this.conv2Group.add(belt2);

    for (const rx of [4.3, 5.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 3.1), aluMat);
      rail.position.set(rx, 0.96, 0.9);
      this.conv2Group.add(rail);
    }

    for (const lz of [-0.3, 2.1]) {
      for (const lx of [4.35, 5.45]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.9, 0.09), darkSteelMat);
        leg.position.set(lx, 0.45, lz);
        this.conv2Group.add(leg);
      }
    }

    // Robot Pickup Sensor LED (I0.6) at z = 2.05
    this.robotSensorLedMat = new THREE.MeshStandardMaterial({
      color: '#fb7185',
      emissive: '#fb7185',
      emissiveIntensity: 0.2
    });
    const sensPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.25, 0.06), aluMat);
    sensPost.position.set(4.25, 0.625, 2.05);
    this.conv2Group.add(sensPost);
    const sensLed = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12), this.robotSensorLedMat);
    sensLed.position.set(4.25, 1.28, 2.05);
    this.conv2Group.add(sensLed);

    this.conv2Group.visible = false;
    this.scene.add(this.conv2Group);

    // 2. Industrial 4-Axis Robot Palletizer (KUKA-orange + black servo joints) + Euro Pallet
    this.robotGroup = new THREE.Group();
    const kukaOrange = new THREE.MeshStandardMaterial({
      color: '#f97316',
      metalness: 0.38,
      roughness: 0.32
    });
    const jointMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      metalness: 0.72,
      roughness: 0.3
    });

    // Robot Pedestal at x = 6.3, z = 1.15
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.45, 0.9, 24), jointMat);
    ped.position.set(6.3, 0.45, 1.15);
    ped.userData = { inspectId: 'robot' };
    ped.castShadow = true;
    this.robotGroup.add(ped);

    this.robotYaw = new THREE.Group();
    this.robotYaw.position.set(6.3, 0.92, 1.15);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.35, 20), kukaOrange);
    turret.position.y = 0.17;
    turret.castShadow = true;
    this.robotYaw.add(turret);

    this.robotShoulder = new THREE.Group();
    this.robotShoulder.position.set(0, 0.34, 0);
    const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.22), kukaOrange);
    lowerArm.position.y = 0.65;
    lowerArm.castShadow = true;
    this.robotShoulder.add(lowerArm);

    const j1 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 16).rotateX(Math.PI / 2), jointMat);
    this.robotShoulder.add(j1);

    this.robotElbow = new THREE.Group();
    this.robotElbow.position.set(0, 1.32, 0);
    const j2 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.26, 16).rotateX(Math.PI / 2), jointMat);
    this.robotElbow.add(j2);

    const foreArm = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.18, 0.18), kukaOrange);
    foreArm.position.set(-0.65, 0, 0);
    foreArm.castShadow = true;
    this.robotElbow.add(foreArm);

    // Vacuum gripper head
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.32, 16), jointMat);
    wrist.position.set(-1.32, -0.16, 0);
    this.robotElbow.add(wrist);

    this.robotVacuumMat = new THREE.MeshStandardMaterial({
      color: '#2dd4bf',
      emissive: '#2dd4bf',
      emissiveIntensity: 0.2
    });
    const vacRing = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.07, 20), this.robotVacuumMat);
    vacRing.position.set(-1.32, -0.34, 0);
    this.robotElbow.add(vacRing);

    this.robotShoulder.add(this.robotElbow);
    this.robotYaw.add(this.robotShoulder);
    this.robotGroup.add(this.robotYaw);

    // Wooden Euro Pallet at x = 6.9, z = -0.6
    const woodMat = new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.85, metalness: 0.05 });
    const pallet = new THREE.Group();
    pallet.position.set(6.9, 0, -0.6);
    const pTop = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 1.45), woodMat);
    pTop.position.y = 0.14;
    pTop.receiveShadow = true;
    pTop.castShadow = true;
    pallet.add(pTop);
    for (const px of [-0.55, 0, 0.55]) {
      const runner = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 1.42), woodMat);
      runner.position.set(px, 0.06, 0);
      pallet.add(runner);
    }
    this.robotGroup.add(pallet);

    this.robotGroup.visible = false;
    this.scene.add(this.robotGroup);
  }

  private buildSensorsAndPusher(): void {
    this.sensorsGroup = new THREE.Group();
    this.scene.add(this.sensorsGroup);
    const aluMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.86, roughness: 0.22 });
    const sensorBodyMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.35, roughness: 0.4 });

    const exitX = 2.6;
    for (const pz of [-0.74, 0.74]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.35, 0.06), aluMat);
      post.position.set(exitX, 0.675, pz);
      this.sensorsGroup.add(post);
    }
    const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), sensorBodyMat);
    emitter.position.set(exitX, 1.24, -0.68);
    emitter.userData = { inspectId: 'photo' };
    this.sensorsGroup.add(emitter);

    this.exitLedMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#f59e0b', emissiveIntensity: 0.2 });
    const exitLed = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), this.exitLedMat);
    exitLed.position.set(exitX, 1.34, -0.68);
    this.sensorsGroup.add(exitLed);

    const laserGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.32, 8).rotateX(Math.PI / 2);
    this.exitLaserMesh = new THREE.Mesh(
      laserGeo,
      new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ff2222', emissiveIntensity: 2.8 })
    );
    this.exitLaserMesh.position.set(exitX, 1.24, 0);
    this.sensorsGroup.add(this.exitLaserMesh);

    const archGroup = new THREE.Group();
    for (const pz of [-0.78, 0.78]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.95, 0.08), aluMat);
      p.position.set(-0.35, 0.975, pz);
      archGroup.add(p);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.64), aluMat);
    topBar.position.set(-0.35, 1.92, 0);
    archGroup.add(topBar);

    this.heightLedMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 0.2 });
    const hLed = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), this.heightLedMat);
    hLed.position.set(-0.35, 1.98, 0);
    archGroup.add(hLed);

    const hLaserGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.48, 8).rotateX(Math.PI / 2);
    this.heightLaserMesh = new THREE.Mesh(
      hLaserGeo,
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#38bdf8', emissiveIntensity: 2.8 })
    );
    this.heightLaserMesh.position.set(-0.35, 1.64, 0);
    archGroup.add(this.heightLaserMesh);
    this.sensorsGroup.add(archGroup);

    const topGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 0.03, 1.5),
      new THREE.MeshPhysicalMaterial({ color: '#bae6fd', transparent: true, opacity: 0.24, roughness: 0.08 })
    );
    topGlass.position.set(0.05, 1.92, 0);
    this.sensorsGroup.add(topGlass);

    const cylBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.95),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.78, roughness: 0.28 })
    );
    cylBase.position.set(0.05, 1.24, -1.22);
    cylBase.userData = { inspectId: 'pusher' };
    this.sensorsGroup.add(cylBase);

    const cylStand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), aluMat);
    cylStand.position.set(0.05, 0.575, -1.22);
    this.sensorsGroup.add(cylStand);

    this.pusherRodGroup = new THREE.Group();
    this.pusherRodGroup.position.set(0.05, 1.24, -0.72);
    const rod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, 1.15, 16).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.98, roughness: 0.1 })
    );
    rod.position.set(0, 0, -0.52);
    this.pusherRodGroup.add(rod);

    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.32, 0.06),
      new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(), roughness: 0.45, metalness: 0.2 })
    );
    plate.position.set(0, 0, 0.06);
    this.pusherRodGroup.add(plate);
    this.sensorsGroup.add(this.pusherRodGroup);
  }

  private buildStackLight(): void {
    const mastX = 3.55;
    const mastZ = -0.82;
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.035, 2.2, 16),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.85, roughness: 0.2 })
    );
    mast.position.set(mastX, 1.1, mastZ);
    this.scene.add(mast);

    this.stackGreenMat = new THREE.MeshStandardMaterial({ color: '#16a34a', emissive: '#22c55e', emissiveIntensity: 0.08 });
    this.stackAmberMat = new THREE.MeshStandardMaterial({ color: '#d97706', emissive: '#f59e0b', emissiveIntensity: 0.08 });
    this.stackRedMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.08 });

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

    this.stackLight = new THREE.PointLight('#22c55e', 0, 5.5);
    this.stackLight.position.set(mastX, 2.45, mastZ);
    this.scene.add(this.stackLight);
  }

  private buildControlCabinet(): void {
    const cabinet = new THREE.Group();
    this.cabinetGroup = cabinet;
    cabinet.position.set(-2.35, 0, 1.85);
    cabinet.rotation.y = 0.22;

    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 1.15, 0.44),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.45, roughness: 0.48 })
    );
    stand.position.set(0, 0.575, 0);
    stand.castShadow = true;
    cabinet.add(stand);

    const backplate = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.78, 0.05),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.65, roughness: 0.38 })
    );
    backplate.position.set(0, 1.5, -0.06);
    cabinet.add(backplate);

    const plcRefs = buildRealisticS71200();
    plcRefs.group.position.set(-0.28, 1.5, 0.08);
    cabinet.add(plcRefs.group);
    this.plcRunLedMat = plcRefs.runLedMat;
    this.plcErrLedMat = plcRefs.errLedMat;
    this.profinetLedMat = plcRefs.profinetLedMat;
    this.plcInputLedMats = plcRefs.inputLedMats;
    this.plcOutputLedMats = plcRefs.outputLedMats;

    // SINAMICS G120 VFD
    const vfdX = 0.26;
    const vfdBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.48, 0.18),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.4, roughness: 0.42 })
    );
    vfdBody.position.set(vfdX, 1.5, 0.08);
    cabinet.add(vfdBody);

    this.vfdCanvas = document.createElement('canvas');
    this.vfdCanvas.width = 256;
    this.vfdCanvas.height = 160;
    this.vfdTex = new THREE.CanvasTexture(this.vfdCanvas);
    this.vfdTex.colorSpace = THREE.SRGBColorSpace;
    this.drawVfdScreen(0, false);

    const vfdScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.24, 0.15),
      new THREE.MeshStandardMaterial({
        map: this.vfdTex,
        emissiveMap: this.vfdTex,
        emissive: '#ffffff',
        emissiveIntensity: 1.35
      })
    );
    vfdScreen.position.set(vfdX, 1.58, 0.175);
    cabinet.add(vfdScreen);

    // 3D KTP700 HMI
    const hmiGroup = new THREE.Group();
    hmiGroup.position.set(0.0, 1.08, 0.34);
    hmiGroup.rotation.x = -0.52;
    hmiGroup.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.44, 0.05),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.45, roughness: 0.35 })
      )
    );

    this.hmi3dCanvas = document.createElement('canvas');
    this.hmi3dCanvas.width = 512;
    this.hmi3dCanvas.height = 320;
    this.hmi3dTex = new THREE.CanvasTexture(this.hmi3dCanvas);
    this.hmi3dTex.colorSpace = THREE.SRGBColorSpace;
    this.drawHmi3dScreen('STOP', false, false, 0, 0);

    const hmiPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.6, 0.36),
      new THREE.MeshStandardMaterial({
        map: this.hmi3dTex,
        emissiveMap: this.hmi3dTex,
        emissive: '#ffffff',
        emissiveIntensity: 0.95
      })
    );
    hmiPlane.position.set(0, 0, 0.028);
    hmiGroup.add(hmiPlane);
    cabinet.add(hmiGroup);

    this.scene.add(cabinet);
  }

  private drawVfdScreen(hz: number, running: boolean): void {
    const key = `${hz.toFixed(1)}-${running}`;
    if (key === this.lastVfdText) return;
    this.lastVfdText = key;

    const ctx = this.vfdCanvas.getContext('2d')!;
    ctx.fillStyle = '#07131a';
    ctx.fillRect(0, 0, 256, 160);
    ctx.strokeStyle = '#00a19c';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 152);
    ctx.fillStyle = '#00a19c';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('SINAMICS G120', 18, 32);
    ctx.fillStyle = running ? '#22c55e' : '#f59e0b';
    ctx.font = 'bold 54px monospace';
    ctx.fillText(`${hz.toFixed(1)}Hz`, 18, 102);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(running ? 'RUN // 2.4 A' : 'RDY // 0.0 A', 18, 140);
    this.vfdTex.needsUpdate = true;
  }

  private drawHmi3dScreen(
    mode: PlcMode,
    motorOn: boolean,
    faultOn: boolean,
    speedPct: number,
    delivered: number
  ): void {
    const key = `${mode}-${motorOn}-${faultOn}-${speedPct}-${delivered}`;
    if (key === this.lastHmiKey) return;
    this.lastHmiKey = key;
    const ctx = this.hmi3dCanvas.getContext('2d')!;
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, 512, 320);
    ctx.fillStyle = '#00a19c';
    ctx.fillRect(0, 0, 512, 46);
    ctx.fillStyle = '#042f2e';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('SIMATIC KTP700 // v3 PRO', 16, 32);
    ctx.fillStyle = mode === 'RUN' ? '#16a34a' : '#d97706';
    ctx.fillRect(20, 68, 140, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`PLC: ${mode}`, 32, 104);
    ctx.fillStyle = faultOn ? '#dc2626' : motorOn ? '#0ea5e9' : '#1e293b';
    ctx.fillRect(180, 68, 312, 54);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(faultOn ? 'FAULT ACTIVE' : motorOn ? 'LINE RUNNING' : 'STANDBY', 200, 104);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`SPEED: ${speedPct}%`, 20, 166);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(20, 180, 472, 30);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(20, 180, (472 * Math.min(100, speedPct)) / 100, 30);
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 34px monospace';
    ctx.fillText(`COUNT: ${delivered}`, 20, 276);
    this.hmi3dTex.needsUpdate = true;
  }

  private buildBins(): void {
    const binMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.48, roughness: 0.46 });
    const rejectBinMat = new THREE.MeshStandardMaterial({ color: '#451a1f', metalness: 0.4, roughness: 0.5 });

    this.exitBinGroup = new THREE.Group();
    this.exitBinGroup.position.set(5.05, 0, 0);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.5), binMat);
    floor.position.y = 0.04;
    this.exitBinGroup.add(floor);
    const wallMat = new THREE.MeshStandardMaterial({ color: '#0f766e', metalness: 0.42, roughness: 0.42 });
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.06), wallMat);
    w1.position.set(0, 0.34, 0.72);
    this.exitBinGroup.add(w1);
    const w2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 0.06), wallMat);
    w2.position.set(0, 0.34, -0.72);
    this.exitBinGroup.add(w2);
    const w3 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.65, 1.5), wallMat);
    w3.position.set(0.72, 0.34, 0);
    this.exitBinGroup.add(w3);
    this.scene.add(this.exitBinGroup);

    const chute = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.06, 1.15),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.78, roughness: 0.22 })
    );
    chute.position.set(0.05, 0.78, 1.15);
    chute.rotation.x = 0.32;
    this.binsGroup.add(chute);

    const rBin = new THREE.Group();
    rBin.position.set(0.05, 0, 2.05);
    const rFloor = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 1.15), rejectBinMat);
    rFloor.position.y = 0.04;
    rBin.add(rFloor);
    this.binsGroup.add(rBin);
  }

  private spawnBox(): void {
    const blocked = this.boxes.some((b) => b.state === 'on_belt' && b.mesh.position.x < -2.6);
    if (blocked) return;

    const isReject = this.sceneConfig.spawnRejects && Math.random() < this.sceneConfig.rejectRatio;
    const width = isReject ? 0.56 : 0.52;
    const height = isReject ? 0.78 : 0.44;
    const depth = isReject ? 0.56 : 0.52;

    const mesh = new THREE.Mesh(
      isReject ? this.rejectBoxGeo : this.goodBoxGeo,
      isReject ? this.rejectBoxMat : this.goodBoxMat
    );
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

  private updateRobot(dt: number, startCmd: boolean, boxAtPickup: SimBox | undefined): boolean {
    if (!this.sceneConfig.enableRobotLine) return false;

    if (this.robotState === 'idle') {
      this.robotYaw.rotation.y += (0.55 - this.robotYaw.rotation.y) * Math.min(1, dt * 4);
      this.robotShoulder.rotation.z += (0.15 - this.robotShoulder.rotation.z) * Math.min(1, dt * 4);
      this.robotElbow.rotation.z += (-0.15 - this.robotElbow.rotation.z) * Math.min(1, dt * 4);
      this.robotVacuumMat.emissiveIntensity = 0.2;

      if (startCmd && boxAtPickup) {
        this.robotTargetBox = boxAtPickup;
        this.robotState = 'pick_down';
        this.robotTimer = 0;
      }
      return false;
    }

    this.robotTimer += dt;
    const targetBox = this.robotTargetBox;

    if (this.robotState === 'pick_down') {
      this.robotYaw.rotation.y += (0.55 - this.robotYaw.rotation.y) * Math.min(1, dt * 8);
      this.robotShoulder.rotation.z += (0.48 - this.robotShoulder.rotation.z) * Math.min(1, dt * 8);
      this.robotElbow.rotation.z += (-0.52 - this.robotElbow.rotation.z) * Math.min(1, dt * 8);
      if (this.robotTimer > 0.45) {
        if (targetBox) targetBox.state = 'held_by_robot';
        this.robotVacuumMat.emissiveIntensity = 3.2;
        this.robotState = 'lift';
        this.robotTimer = 0;
      }
    } else if (this.robotState === 'lift') {
      this.robotShoulder.rotation.z += (0.05 - this.robotShoulder.rotation.z) * Math.min(1, dt * 7);
      this.robotElbow.rotation.z += (-0.05 - this.robotElbow.rotation.z) * Math.min(1, dt * 7);
      if (targetBox) {
        targetBox.mesh.position.y += (2.05 - targetBox.mesh.position.y) * Math.min(1, dt * 7);
      }
      if (this.robotTimer > 0.42) {
        this.robotState = 'swing_to_pallet';
        this.robotTimer = 0;
      }
    } else if (this.robotState === 'swing_to_pallet') {
      this.robotYaw.rotation.y += (-1.35 - this.robotYaw.rotation.y) * Math.min(1, dt * 5.5);
      if (targetBox) {
        const slot = this.palletSlotIndex % 8;
        const layer = Math.floor(slot / 4);
        const sx = (slot % 2 === 0 ? -0.32 : 0.32) + 6.9;
        const sz = (Math.floor((slot % 4) / 2) === 0 ? -0.32 : 0.32) - 0.6;
        targetBox.mesh.position.x += (sx - targetBox.mesh.position.x) * Math.min(1, dt * 5.5);
        targetBox.mesh.position.z += (sz - targetBox.mesh.position.z) * Math.min(1, dt * 5.5);
        targetBox.mesh.position.y = 2.0 + layer * 0.45;
      }
      if (this.robotTimer > 0.65) {
        this.robotState = 'place_down';
        this.robotTimer = 0;
      }
    } else if (this.robotState === 'place_down') {
      this.robotShoulder.rotation.z += (0.42 - this.robotShoulder.rotation.z) * Math.min(1, dt * 7);
      if (targetBox) {
        const slot = this.palletSlotIndex % 8;
        const layer = Math.floor(slot / 4);
        const targetY = 0.18 + targetBox.height / 2 + layer * targetBox.height;
        targetBox.mesh.position.y += (targetY - targetBox.mesh.position.y) * Math.min(1, dt * 8);
      }
      if (this.robotTimer > 0.42) {
        if (targetBox) {
          targetBox.state = 'palletized';
          targetBox.counted = true;
          if (targetBox.isReject) this.metrics.rejectBoxesMissed += 1;
          else {
            this.metrics.boxesPalletized += 1;
            this.metrics.goodBoxesDelivered += 1;
          }
        }
        this.palletSlotIndex += 1;
        this.robotTargetBox = null;
        this.robotVacuumMat.emissiveIntensity = 0.2;
        this.robotState = 'return_home';
        this.robotTimer = 0;
      }
    } else if (this.robotState === 'return_home') {
      this.robotYaw.rotation.y += (0.55 - this.robotYaw.rotation.y) * Math.min(1, dt * 6);
      this.robotShoulder.rotation.z += (0.15 - this.robotShoulder.rotation.z) * Math.min(1, dt * 6);
      if (this.robotTimer > 0.5) {
        this.robotState = 'idle';
        this.robotTimer = 0;
      }
    }

    return true;
  }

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

    let targetSpeed = 0;
    if (outputs.conveyorMotor && !this.faults.motorOverheat) {
      if (this.sceneConfig.useAnalogSpeed || outputs.vfdSpeedAnalog > 0) {
        targetSpeed = Math.max(0, Math.min(1, outputs.vfdSpeedAnalog / 27648)) * 2.1;
      } else {
        targetSpeed = 1.45;
      }
    }
    this.currentBeltSpeed += (targetSpeed - this.currentBeltSpeed) * Math.min(1, dt * 6.5);
    const speedPct = Math.round((this.currentBeltSpeed / 2.1) * 100);
    this.metrics.currentBeltSpeedPct = speedPct;

    const target2 = outputs.conveyor2Motor ? 1.45 : 0;
    this.currentBelt2Speed += (target2 - this.currentBelt2Speed) * Math.min(1, dt * 7);

    this.drawVfdScreen((this.currentBeltSpeed / 2.1) * 50.0, this.currentBeltSpeed > 0.05);

    this.hmi3dRedrawAccum += dt;
    if (this.hmi3dRedrawAccum >= 0.25) {
      this.hmi3dRedrawAccum = 0;
      this.drawHmi3dScreen(
        plcMode,
        outputs.conveyorMotor,
        outputs.lampFault,
        speedPct,
        this.sceneConfig.enableRobotLine ? this.metrics.boxesPalletized : this.metrics.goodBoxesDelivered
      );
    }

    if (this.currentBeltSpeed > 0.005) {
      this.beltMap.offset.y -= this.currentBeltSpeed * dt * 0.58;
      this.beltBump.offset.y = this.beltMap.offset.y;
      for (const r of this.rollers) r.rotation.z -= this.currentBeltSpeed * dt * 8.5;
    }
    if (this.currentBelt2Speed > 0.005) {
      this.conv2BeltMap.offset.y -= this.currentBelt2Speed * dt * 0.55;
    }

    if (outputs.conveyorMotor) {
      this.hadConveyorRunning = true;
      if (!panelInputs.startBtn && (this.prevStartBtn || this.hadConveyorRunning)) {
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

    if (outputs.lampFault) this.prevFaultLamp = true;
    else if (this.prevFaultLamp && panelInputs.resetBtn) this.metrics.jamFaultTriggeredAndReset = true;

    if (outputs.pusherExtend && !this.prevPusherOut && this.sceneConfig.stationType !== 'tank') {
      this.airBurst.emit(new THREE.Vector3(0.05, 1.32, -1.08));
    }
    this.prevPusherOut = outputs.pusherExtend;
    this.airBurst.update(dt);
    this.pusherExtension += ((outputs.pusherExtend ? 1 : 0) - this.pusherExtension) * Math.min(1, dt * 16);
    this.pusherRodGroup.position.z = -0.72 + this.pusherExtension * 1.18;

    if (this.currentBeltSpeed > 0.15 && this.sceneConfig.stationType !== 'tank') {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnBox();
        this.spawnTimer = this.sceneConfig.spawnIntervalSec;
      }
    }

    let photoTriggered = this.jamSimulated;
    let heightTriggered = false;
    let boxAtPickup: SimBox | undefined;

    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      const pos = b.mesh.position;

      if (b.state === 'on_belt') {
        const heldByJam = this.jamSimulated && Math.abs(pos.x - 2.6) < 0.35;
        const blockedAhead = this.boxes.some(
          (o) => o.id !== b.id && o.state === 'on_belt' && o.mesh.position.x > pos.x && o.mesh.position.x - pos.x < (b.width + o.width) * 0.54
        );
        if (!heldByJam && !blockedAhead) pos.x += this.currentBeltSpeed * dt;

        if (Math.abs(pos.x - -0.35) < b.width * 0.55 && pos.y + b.height / 2 >= 1.62) {
          heightTriggered = true;
        }
        if (Math.abs(pos.x - 2.6) < b.width * 0.55) photoTriggered = true;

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
            if (b.isReject) this.metrics.rejectBoxesSorted += 1;
            else this.metrics.goodBoxesWronglyPushed += 1;
          }
        }

        if (pos.x > 4.25) {
          if (this.sceneConfig.enableRobotLine) {
            b.state = 'on_belt2';
            pos.x = 4.9;
            pos.y = 0.98 + b.height / 2;
            pos.z = 0.0;
          } else {
            b.state = 'falling_exit';
            b.vx = Math.max(0.85, this.currentBeltSpeed);
            b.vy = 0.2;
            b.rotVz = -2.2;
            if (!b.counted) {
              b.counted = true;
              if (b.isReject) this.metrics.rejectBoxesMissed += 1;
              else this.metrics.goodBoxesDelivered += 1;
            }
          }
        }
      } else if (b.state === 'on_belt2') {
        const blockedAhead2 = this.boxes.some(
          (o) => o.id !== b.id && o.state === 'on_belt2' && o.mesh.position.z > pos.z && o.mesh.position.z - pos.z < (b.depth + o.depth) * 0.56
        );
        if (pos.z < 2.05 && !blockedAhead2) {
          pos.z += this.currentBelt2Speed * dt;
        }
        if (pos.z >= 1.85 && pos.z <= 2.3) {
          boxAtPickup = b;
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
        }
      } else if (b.state === 'settled') {
        b.ageAfterSettled += dt;
        if (b.ageAfterSettled > 4.0) {
          b.mesh.scale.multiplyScalar(Math.max(0.01, 1 - dt * 2.5));
          if (b.mesh.scale.x < 0.08) {
            this.scene.remove(b.mesh);
                  this.boxes.splice(i, 1);
          }
        }
      }
    }

    const robotBusy = this.updateRobot(dt, outputs.robotStartCycle, boxAtPickup);
    const robotPickupSensor = Boolean(boxAtPickup);
    this.robotSensorLedMat.emissiveIntensity = robotPickupSensor ? 3.2 : 0.2;

    this.exitLaserMesh.scale.y = photoTriggered ? 0.45 : 1.0;
    this.exitLaserMesh.position.z = photoTriggered ? -0.36 : 0;
    this.exitLedMat.emissiveIntensity = photoTriggered ? 3.2 : 0.2;

    this.heightLaserMesh.scale.y = heightTriggered ? 0.42 : 1.0;
    this.heightLaserMesh.position.z = heightTriggered ? -0.38 : 0;
    this.heightLedMat.emissiveIntensity = heightTriggered ? 3.2 : 0.2;

    this.stackGreenMat.emissiveIntensity = outputs.lampRun ? 3.0 : 0.06;
    this.stackAmberMat.emissiveIntensity = outputs.lampReady ? 3.0 : 0.06;
    this.stackRedMat.emissiveIntensity = outputs.lampFault ? 3.4 : 0.06;
    this.stackLight.intensity = outputs.lampFault ? 2.4 : outputs.lampReady ? 1.8 : outputs.lampRun ? 1.6 : 0;
    if (outputs.lampFault) this.stackLight.color.set('#ef4444');
    else if (outputs.lampReady) this.stackLight.color.set('#f59e0b');
    else if (outputs.lampRun) this.stackLight.color.set('#22c55e');

    if (plcMode === 'RUN') {
      this.plcRunLedMat.color.set('#22c55e');
      this.plcRunLedMat.emissive.set('#22c55e');
      this.plcRunLedMat.emissiveIntensity = 2.8;
    } else {
      this.plcRunLedMat.color.set('#f59e0b');
      this.plcRunLedMat.emissive.set('#f59e0b');
      this.plcRunLedMat.emissiveIntensity = 2.0;
    }
    this.plcErrLedMat.emissiveIntensity = outputs.lampFault ? 3.0 : 0;

    const inBits = [
      panelInputs.startBtn,
      panelInputs.stopBtn,
      panelInputs.eStopNc,
      photoTriggered,
      heightTriggered,
      panelInputs.resetBtn,
      robotPickupSensor,
      robotBusy
    ];
    inBits.forEach((v, idx) => {
      if (this.plcInputLedMats[idx]) this.plcInputLedMats[idx].emissiveIntensity = v ? 2.8 : 0;
    });

    const outBits = [
      outputs.conveyorMotor,
      outputs.lampRun,
      outputs.pusherExtend,
      outputs.lampReady,
      outputs.lampFault,
      outputs.conveyor2Motor,
      outputs.robotStartCycle
    ];
    outBits.forEach((v, idx) => {
      if (this.plcOutputLedMats[idx]) this.plcOutputLedMats[idx].emissiveIntensity = v ? 2.8 : 0;
    });

    if (this.camTargetPos && this.camTargetLook) {
      this.camera.position.lerp(this.camTargetPos, Math.min(1, dt * 6));
      this.controls.target.lerp(this.camTargetLook, Math.min(1, dt * 6));
      if (this.camera.position.distanceTo(this.camTargetPos) < 0.04) {
        this.camTargetPos = null;
        this.camTargetLook = null;
      }
    }

    this.controls.update();
    if (this.ultraGraphics && this.composer) {
      try {
        this.composer.render();
      } catch {
        this.ultraGraphics = false;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Process Tank Physics (Levels 7-8)
    if (this.sceneConfig.stationType === 'tank') {
      const valveOpen = this.faults.valveStuckClosed ? 0 : Math.max(0, Math.min(1, outputs.inletValveAnalog / 27648));
      const inflow = valveOpen * 26.0; // % per sec
      const outflow = outputs.drainPump ? 14.5 : 0.8;
      this.tankLevelPct = Math.max(2, Math.min(98, this.tankLevelPct + (inflow - outflow) * dt));
      this.metrics.tankLevelPct = this.tankLevelPct;
      if (this.tankLevelPct >= 60 && this.tankLevelPct <= 70 && outputs.drainPump) {
        this.metrics.tankStableSec += dt;
      } else {
        this.metrics.tankStableSec = Math.max(0, this.metrics.tankStableSec - dt * 0.5);
      }

      const normLvl = this.tankLevelPct / 100;
      this.tankRefs.liquidMesh.scale.y = Math.max(0.02, normLvl);
      this.tankRefs.liquidSurfaceMesh.position.y = 0.88 + 2.1 * Math.max(0.02, normLvl);
      this.tankRefs.valveIndicatorMat.emissiveIntensity = valveOpen > 0.05 ? 2.8 : 0.15;
      this.tankRefs.pumpLedMat.emissiveIntensity = outputs.drainPump ? 2.8 : 0.1;

      const tKey = `${Math.round(this.tankLevelPct)}-${Math.round(valveOpen * 100)}`;
      if (tKey !== this.lastTankGaugeKey) {
        this.lastTankGaugeKey = tKey;
        const gCtx = this.tankRefs.levelGaugeCanvas.getContext('2d')!;
        gCtx.fillStyle = '#07131a';
        gCtx.fillRect(0, 0, 256, 128);
        gCtx.strokeStyle = '#38bdf8';
        gCtx.lineWidth = 4;
        gCtx.strokeRect(4, 4, 248, 120);
        gCtx.fillStyle = '#94a3b8';
        gCtx.font = 'bold 20px monospace';
        gCtx.fillText('LEVEL IW66', 18, 34);
        gCtx.fillStyle = '#22d3ee';
        gCtx.font = 'bold 54px monospace';
        gCtx.fillText(`${Math.round(this.tankLevelPct)}%`, 18, 98);
        gCtx.fillStyle = '#5eead4';
        gCtx.font = 'bold 20px monospace';
        gCtx.fillText(`V:${Math.round(valveOpen * 100)}%`, 156, 98);
        this.tankRefs.levelGaugeTex.needsUpdate = true;
      }
    }

    // Blink PROFINET Link/Activity LED
    this.pnBlinkAccum += dt;
    this.profinetLedMat.emissiveIntensity = Math.sin(this.pnBlinkAccum * 18) > 0 ? 2.6 : 0.6;

    const finalPhoto = this.faults.photoSensorBroken ? false : photoTriggered;

    return {
      startBtn: panelInputs.startBtn,
      stopBtn: panelInputs.stopBtn,
      eStopNc: panelInputs.eStopNc,
      photoSensor: finalPhoto,
      heightSensor: heightTriggered,
      resetBtn: panelInputs.resetBtn,
      robotPickupSensor,
      robotBusy,
      speedPotAnalog: panelInputs.speedPotAnalog,
      tankLevelAnalog: Math.round((this.tankLevelPct / 100) * 27648)
    };
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  }

  public inspectAtClientPoint(clientX: number, clientY: number): InspectedObjectInfo | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.scene.children, true);
    for (const h of hits) {
      let cur: THREE.Object3D | null = h.object;
      while (cur) {
        const id = cur.userData?.inspectId as InspectedObjectInfo['id'] | undefined;
        if (id) {
          if (id === 'plc') {
            return {
              id: 'plc',
              title: 'SIEMENS S7-1200 CPU 1214C',
              tag: 'PROFINET X1 P1 · SM 1234',
              status: 'Цикл OB1 активен, шина 24V OK'
            };
          }
          if (id === 'motor') {
            return {
              id: 'motor',
              title: '3-фазный двигатель + ЧРП G120',
              tag: 'Q0.0 / QW64',
              status: this.faults.motorOverheat
                ? 'АВАРИЯ: Перегрев теплового реле!'
                : `Скорость: ${this.metrics.currentBeltSpeedPct}%`,
              faultKey: 'motorOverheat',
              faultLabel: 'Перегрев двигателя'
            };
          }
          if (id === 'photo') {
            return {
              id: 'photo',
              title: 'Фотодатчик выхода',
              tag: 'I0.3',
              status: this.faults.photoSensorBroken ? 'АВАРИЯ: Обрыв кабеля (всегда 0)' : 'Лазерный луч в норме',
              faultKey: 'photoSensorBroken',
              faultLabel: 'Обрыв датчика I0.3'
            };
          }
          if (id === 'pusher') {
            return {
              id: 'pusher',
              title: 'Пневмоцилиндр сброса',
              tag: 'Q0.2',
              status: `Шток: ${Math.round(this.pusherExtension * 100)}% · 6 бар`
            };
          }
          if (id === 'robot') {
            return {
              id: 'robot',
              title: 'Робот-паллетайзер 4-Axis',
              tag: 'Q0.6 / I0.6 / I0.7',
              status: `Уложено на паллету: ${this.metrics.boxesPalletized} шт.`
            };
          }
          if (id === 'tank') {
            return {
              id: 'tank',
              title: 'Процессный бак + Клапан QW66',
              tag: 'IW66 / QW66 / Q0.7',
              status: this.faults.valveStuckClosed
                ? 'АВАРИЯ: Клапан заклинило (закрыт)!'
                : `Уровень: ${Math.round(this.tankLevelPct)}%`,
              faultKey: 'valveStuckClosed',
              faultLabel: 'Заклинить клапан QW66'
            };
          }
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
