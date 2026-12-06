import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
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
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;

  public ultraGraphics = true;

  // Dynamic visual references
  private beltMap!: THREE.CanvasTexture;
  private beltBump!: THREE.CanvasTexture;
  private rollers: THREE.Mesh[] = [];
  private pusherRodGroup!: THREE.Group;
  private pusherExtension = 0;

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

  // Live 3D SINAMICS VFD OLED screen + 3D KTP700 HMI display
  private vfdCanvas!: HTMLCanvasElement;
  private vfdTex!: THREE.CanvasTexture;
  private lastVfdText = '';

  private hmi3dCanvas!: HTMLCanvasElement;
  private hmi3dTex!: THREE.CanvasTexture;
  private hmi3dRedrawAccum = 0;

  // Shared box assets
  private goodBoxMat!: THREE.MeshStandardMaterial;
  private rejectBoxMat!: THREE.MeshStandardMaterial;

  // Physics & simulation state
  private boxes: SimBox[] = [];
  private nextBoxId = 1;
  private spawnTimer = 0;
  private currentBeltSpeed = 0;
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
    const initW = container.clientWidth || 360;
    const initH = container.clientHeight || 300;

    // 1. Flagship WebGL Renderer tuned for iQOO 15 (Snapdragon + 12GB RAM)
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

    // 2. Scene + Studio/Factory IBL Reflections
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0a0f1a');
    this.scene.fog = new THREE.FogExp2('#0a0f1a', 0.026);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3. Camera + Mobile Touch OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, initW / initH, 0.1, 70);
    this.camera.position.set(4.8, 4.3, 6.4);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 16.0;
    this.controls.target.set(0.2, 1.1, 0);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camTargetPos = null;
      this.camTargetLook = null;
    });

    // 4. Post-Processing Pipeline (UnrealBloomPass for Lasers, LEDs, High-Bay Lights)
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(initW, initH),
      0.38, // strength
      0.52, // radius
      0.86  // threshold: only bright emissive LEDs, lasers & lights bloom
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    // 5. Build Factory Hall, Lights, Conveyor, Sensors, Safety Guard, S7-1200 + SINAMICS + 3D HMI
    this.setupLighting();
    this.buildFactoryHall();
    this.buildConveyor();
    this.buildSensorsAndPusher();
    this.buildStackLight();
    this.buildControlCabinet();
    this.buildBins();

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

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  public setUltraGraphics(enabled: boolean): void {
    this.ultraGraphics = enabled;
    this.renderer.setPixelRatio(enabled ? Math.min(window.devicePixelRatio || 1, 2.5) : Math.min(window.devicePixelRatio || 1, 1.5));
    this.handleResize();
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
      this.camTargetPos = new THREE.Vector3(-2.35, 2.05, 3.65);
      this.camTargetLook = new THREE.Vector3(-2.35, 1.48, 1.85);
    } else if (preset === 'sorting') {
      this.camTargetPos = new THREE.Vector3(2.4, 2.7, 3.6);
      this.camTargetLook = new THREE.Vector3(0.3, 1.2, 0.2);
    }
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#c8e1ff', '#1e293b', 0.65);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight('#fff7eb', 2.25);
    dir.position.set(5.5, 9.8, 6.2);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 2048;
    dir.shadow.mapSize.height = 2048;
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 26;
    dir.shadow.camera.left = -8;
    dir.shadow.camera.right = 8;
    dir.shadow.camera.top = 8;
    dir.shadow.camera.bottom = -8;
    dir.shadow.bias = -0.0004;
    this.scene.add(dir);

    const rim = new THREE.DirectionalLight('#38bdf8', 1.0);
    rim.position.set(-6.5, 5.2, -5.5);
    this.scene.add(rim);
  }

  private buildFactoryHall(): void {
    const floorTex = createFactoryFloorTexture();
    const floorGeo = new THREE.PlaneGeometry(38, 38);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.36,
      metalness: 0.22
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Safety perimeter line
    const borderGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(11.6, 0.01, 5.4));
    const borderMat = new THREE.LineBasicMaterial({ color: '#f59e0b' });
    const border = new THREE.LineSegments(borderGeo, borderMat);
    border.position.set(0.3, 0.012, 0.5);
    this.scene.add(border);

    // Industrial steel columns + overhead truss & High-Bay LED lights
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

    const colCoords: [number, number][] = [
      [-6.5, -4.2],
      [6.8, -4.2],
      [-6.5, 4.8],
      [6.8, 4.8]
    ];
    for (const [cx, cz] of colCoords) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.34, 6.2, 0.34), steelMat);
      col.position.set(cx, 3.1, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      this.scene.add(col);
    }

    // Overhead roof beams & High-Bay LED strips
    for (const bx of [-3.2, 3.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 9.2), steelMat);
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
    const length = 8.4;
    const width = 1.24;
    const beltY = 1.0;

    const aluMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      metalness: 0.85,
      roughness: 0.24
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.68,
      roughness: 0.36
    });
    const siemensBlueMat = new THREE.MeshStandardMaterial({
      color: '#009999',
      metalness: 0.48,
      roughness: 0.32
    });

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

    const guideMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      metalness: 0.55,
      roughness: 0.28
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

    // End rollers
    const rollerGeo = new THREE.CylinderGeometry(0.11, 0.11, width - 0.06, 24);
    rollerGeo.rotateX(Math.PI / 2);
    const rollerMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      metalness: 0.92,
      roughness: 0.16
    });
    for (const rx of [-length / 2, length / 2]) {
      const roller = new THREE.Mesh(rollerGeo, rollerMat);
      roller.position.set(rx, beltY - 0.06, 0);
      roller.castShadow = true;
      group.add(roller);
      this.rollers.push(roller);
    }

    // Legs
    const legGeo = new THREE.BoxGeometry(0.09, beltY - 0.08, 0.09);
    const footGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.04, 16);
    for (const lx of [-3.6, -1.2, 1.2, 3.6]) {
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

    // Siemens 3-phase motor & gearbox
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
      metalness: 0.86,
      roughness: 0.22
    });
    const sensorBodyMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.35,
      roughness: 0.4
    });

    // Exit Photoelectric Sensor (I0.3) at x = 2.6
    const exitX = 2.6;
    const postGeo = new THREE.BoxGeometry(0.06, 1.35, 0.06);
    for (const pz of [-0.74, 0.74]) {
      const post = new THREE.Mesh(postGeo, aluMat);
      post.position.set(exitX, 0.675, pz);
      post.castShadow = true;
      this.scene.add(post);
    }

    const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), sensorBodyMat);
    emitter.position.set(exitX, 1.24, -0.68);
    this.scene.add(emitter);

    const reflector = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.14, 0.04),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.92, roughness: 0.1 })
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

    const laserGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.32, 8);
    laserGeo.rotateX(Math.PI / 2);
    this.exitLaserMesh = new THREE.Mesh(
      laserGeo,
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#ff2222',
        emissiveIntensity: 2.8
      })
    );
    this.exitLaserMesh.position.set(exitX, 1.24, 0);
    this.scene.add(this.exitLaserMesh);

    // Height Inspection Gantry (I0.4) at x = -0.35
    const archGroup = new THREE.Group();
    const tallPostGeo = new THREE.BoxGeometry(0.08, 1.95, 0.08);
    for (const pz of [-0.78, 0.78]) {
      const p = new THREE.Mesh(tallPostGeo, aluMat);
      p.position.set(-0.35, 0.975, pz);
      p.castShadow = true;
      archGroup.add(p);
    }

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

    const hLaserGeo = new THREE.CylinderGeometry(0.013, 0.013, 1.48, 8);
    hLaserGeo.rotateX(Math.PI / 2);
    this.heightLaserMesh = new THREE.Mesh(
      hLaserGeo,
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 2.8
      })
    );
    this.heightLaserMesh.position.set(-0.35, 1.64, 0);
    archGroup.add(this.heightLaserMesh);
    this.scene.add(archGroup);

    // Transparent Polycarbonate Safety Hood over Sorting Zone
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.24,
      roughness: 0.08,
      metalness: 0.05,
      reflectivity: 0.9
    });
    const topGlass = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.03, 1.5), glassMat);
    topGlass.position.set(0.05, 1.92, 0);
    this.scene.add(topGlass);

    // Pneumatic Reject Pusher Cylinder (Q0.2)
    const cylBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.95),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.78, roughness: 0.28 })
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
      metalness: 0.98,
      roughness: 0.1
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
      roughness: 0.2
    });
    this.stackAmberMat = new THREE.MeshStandardMaterial({
      color: '#d97706',
      emissive: '#f59e0b',
      emissiveIntensity: 0.08,
      roughness: 0.2
    });
    this.stackRedMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#ef4444',
      emissiveIntensity: 0.08,
      roughness: 0.2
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

    this.stackLight = new THREE.PointLight('#22c55e', 0, 5.5);
    this.stackLight.position.set(mastX, 2.45, mastZ);
    this.scene.add(this.stackLight);
  }

  private buildControlCabinet(): void {
    const cabinet = new THREE.Group();
    cabinet.position.set(-2.35, 0, 1.85);
    cabinet.rotation.y = 0.22;

    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 1.15, 0.44),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.45, roughness: 0.48 })
    );
    stand.position.set(0, 0.575, 0);
    stand.castShadow = true;
    stand.receiveShadow = true;
    cabinet.add(stand);

    const backplate = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.78, 0.05),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.65, roughness: 0.38 })
    );
    backplate.position.set(0, 1.5, -0.06);
    backplate.castShadow = true;
    cabinet.add(backplate);

    const dinRail = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.07, 0.03),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.92, roughness: 0.18 })
    );
    dinRail.position.set(0, 1.5, -0.02);
    cabinet.add(dinRail);

    // 1. Siemens S7-1200 CPU 1214C (left side of DIN rail)
    const plcX = -0.34;
    const plcBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.42, 0.16),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.28, roughness: 0.42 })
    );
    plcBody.position.set(plcX, 1.5, 0.07);
    plcBody.castShadow = true;
    cabinet.add(plcBody);

    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.36, 0.02),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 })
    );
    face.position.set(plcX, 1.5, 0.155);
    cabinet.add(face);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.045, 0.024),
      new THREE.MeshStandardMaterial({ color: '#00a19c', roughness: 0.32, metalness: 0.25 })
    );
    stripe.position.set(plcX, 1.64, 0.158);
    cabinet.add(stripe);

    this.plcRunLedMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 2.2
    });
    const runLed = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.02), this.plcRunLedMat);
    runLed.position.set(plcX - 0.2, 1.58, 0.165);
    cabinet.add(runLed);

    this.plcErrLedMat = new THREE.MeshStandardMaterial({
      color: '#450a0a',
      emissive: '#ef4444',
      emissiveIntensity: 0
    });
    const errLed = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.022, 0.02), this.plcErrLedMat);
    errLed.position.set(plcX - 0.15, 1.58, 0.165);
    cabinet.add(errLed);

    this.plcInputLedMats = [];
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#064e3b',
        emissive: '#22c55e',
        emissiveIntensity: 0
      });
      this.plcInputLedMats.push(mat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 0.018), mat);
      led.position.set(plcX - 0.12 + i * 0.052, 1.53, 0.165);
      cabinet.add(led);
    }

    this.plcOutputLedMats = [];
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#064e3b',
        emissive: '#22c55e',
        emissiveIntensity: 0
      });
      this.plcOutputLedMats.push(mat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 0.018), mat);
      led.position.set(plcX - 0.12 + i * 0.052, 1.4, 0.165);
      cabinet.add(led);
    }

    // 2. 3D SINAMICS G120 Frequency Inverter (right side of DIN rail) with LIVE Hz OLED!
    const vfdX = 0.26;
    const vfdBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.48, 0.18),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.4, roughness: 0.42 })
    );
    vfdBody.position.set(vfdX, 1.5, 0.08);
    vfdBody.castShadow = true;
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
        emissiveIntensity: 1.35,
        roughness: 0.2
      })
    );
    vfdScreen.position.set(vfdX, 1.58, 0.175);
    cabinet.add(vfdScreen);

    // 3. Angled 3D KTP700 HMI Panel mounted on top-right of the cabinet pedestal
    const hmiGroup = new THREE.Group();
    hmiGroup.position.set(0.0, 1.08, 0.34);
    hmiGroup.rotation.x = -0.52;

    const hmiBezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.44, 0.05),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.45, roughness: 0.35 })
    );
    hmiBezel.castShadow = true;
    hmiGroup.add(hmiBezel);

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
        emissiveIntensity: 0.95,
        roughness: 0.15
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
    const ctx = this.hmi3dCanvas.getContext('2d')!;
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, 512, 320);

    // Header
    ctx.fillStyle = '#00a19c';
    ctx.fillRect(0, 0, 512, 46);
    ctx.fillStyle = '#042f2e';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('SIMATIC KTP700 // LIVE', 16, 32);

    // Status pills
    ctx.fillStyle = mode === 'RUN' ? '#16a34a' : '#d97706';
    ctx.fillRect(20, 68, 140, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(`PLC: ${mode}`, 32, 104);

    ctx.fillStyle = faultOn ? '#dc2626' : motorOn ? '#0ea5e9' : '#1e293b';
    ctx.fillRect(180, 68, 312, 54);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(faultOn ? 'FAULT ACTIVE' : motorOn ? 'CONVEYOR RUN' : 'STANDBY', 200, 104);

    // Speed bar
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`BELT SPEED: ${speedPct}%`, 20, 166);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(20, 180, 472, 30);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(20, 180, (472 * Math.min(100, speedPct)) / 100, 30);

    // Counter
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 34px monospace';
    ctx.fillText(`DELIVERED: ${delivered}`, 20, 276);

    this.hmi3dTex.needsUpdate = true;
  }

  private buildBins(): void {
    const binMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.48,
      roughness: 0.46
    });
    const rejectBinMat = new THREE.MeshStandardMaterial({
      color: '#451a1f',
      metalness: 0.4,
      roughness: 0.5
    });

    const exitBin = new THREE.Group();
    exitBin.position.set(5.05, 0, 0);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.5), binMat);
    floor.position.y = 0.04;
    floor.receiveShadow = true;
    exitBin.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({
      color: '#0f766e',
      metalness: 0.42,
      roughness: 0.42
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

    const chute = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.06, 1.15),
      new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.78, roughness: 0.22 })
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
    const blocked = this.boxes.some((b) => b.state === 'on_belt' && b.mesh.position.x < -2.6);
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
    if (outputs.conveyorMotor) {
      if (this.sceneConfig.useAnalogSpeed || outputs.vfdSpeedAnalog > 0) {
        const ratio = Math.max(0, Math.min(1, outputs.vfdSpeedAnalog / 27648));
        targetSpeed = ratio * 2.1;
      } else {
        targetSpeed = 1.45;
      }
    }
    this.currentBeltSpeed += (targetSpeed - this.currentBeltSpeed) * Math.min(1, dt * 6.5);
    const speedPct = Math.round((this.currentBeltSpeed / 2.1) * 100);
    this.metrics.currentBeltSpeedPct = speedPct;

    // Update live 3D SINAMICS G120 Hz screen & 3D KTP700 HMI panel
    const hz = (this.currentBeltSpeed / 2.1) * 50.0;
    this.drawVfdScreen(hz, this.currentBeltSpeed > 0.05);

    this.hmi3dRedrawAccum += dt;
    if (this.hmi3dRedrawAccum >= 0.25) {
      this.hmi3dRedrawAccum = 0;
      this.drawHmi3dScreen(
        plcMode,
        outputs.conveyorMotor,
        outputs.lampFault,
        speedPct,
        this.metrics.goodBoxesDelivered
      );
    }

    if (this.currentBeltSpeed > 0.005) {
      this.beltMap.offset.y -= this.currentBeltSpeed * dt * 0.58;
      this.beltBump.offset.y = this.beltMap.offset.y;
      for (const r of this.rollers) {
        r.rotation.z -= this.currentBeltSpeed * dt * 8.5;
      }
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

    if (outputs.lampFault) {
      this.prevFaultLamp = true;
    } else if (this.prevFaultLamp && panelInputs.resetBtn) {
      this.metrics.jamFaultTriggeredAndReset = true;
    }

    const targetPush = outputs.pusherExtend ? 1 : 0;
    this.pusherExtension += (targetPush - this.pusherExtension) * Math.min(1, dt * 16);
    this.pusherRodGroup.position.z = -0.72 + this.pusherExtension * 1.18;

    if (this.currentBeltSpeed > 0.15) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnBox();
        this.spawnTimer = this.sceneConfig.spawnIntervalSec;
      }
    }

    let photoTriggered = this.jamSimulated;
    let heightTriggered = false;

    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const b = this.boxes[i];
      const pos = b.mesh.position;

      if (b.state === 'on_belt') {
        const heldByJam = this.jamSimulated && Math.abs(pos.x - 2.6) < 0.35;
        if (!heldByJam) pos.x += this.currentBeltSpeed * dt;

        if (Math.abs(pos.x - -0.35) < b.width * 0.55 && pos.y + b.height / 2 >= 1.62) {
          heightTriggered = true;
        }
        if (Math.abs(pos.x - 2.6) < b.width * 0.55) {
          photoTriggered = true;
        }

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

    this.exitLaserMesh.scale.y = photoTriggered ? 0.45 : 1.0;
    this.exitLaserMesh.position.z = photoTriggered ? -0.36 : 0;
    this.exitLedMat.emissiveIntensity = photoTriggered ? 3.2 : 0.2;

    this.heightLaserMesh.scale.y = heightTriggered ? 0.42 : 1.0;
    this.heightLaserMesh.position.z = heightTriggered ? -0.38 : 0;
    this.heightLedMat.emissiveIntensity = heightTriggered ? 3.2 : 0.2;

    this.stackGreenMat.emissiveIntensity = outputs.lampRun ? 3.0 : 0.06;
    this.stackAmberMat.emissiveIntensity = outputs.lampReady ? 3.0 : 0.06;
    this.stackRedMat.emissiveIntensity = outputs.lampFault ? 3.4 : 0.06;

    if (outputs.lampFault) {
      this.stackLight.color.set('#ef4444');
      this.stackLight.intensity = 2.4;
    } else if (outputs.lampReady) {
      this.stackLight.color.set('#f59e0b');
      this.stackLight.intensity = 1.8;
    } else if (outputs.lampRun) {
      this.stackLight.color.set('#22c55e');
      this.stackLight.intensity = 1.6;
    } else {
      this.stackLight.intensity = 0;
    }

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
      panelInputs.resetBtn
    ];
    inBits.forEach((v, idx) => {
      if (this.plcInputLedMats[idx]) {
        this.plcInputLedMats[idx].emissiveIntensity = v ? 2.8 : 0;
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
        this.plcOutputLedMats[idx].emissiveIntensity = v ? 2.8 : 0;
      }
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
    if (this.ultraGraphics) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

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
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
