export const buildVrHtml = (modelUrl: string) => `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #8ec5f7; touch-action: none; }
    canvas { display: block; width: 100vw; height: 100vh; }
    #divider {
      position: fixed; top: 0; left: 50%; width: 2px; height: 100%;
      background: rgba(15, 23, 42, 0.25); transform: translateX(-50%);
      pointer-events: none; z-index: 4;
    }
    .vignette {
      position: fixed; top: 0; height: 100%; pointer-events: none;
      opacity: 0; z-index: 3; will-change: opacity;
      background: radial-gradient(circle at center, rgba(6, 10, 20, 0) 54%, rgba(6, 10, 20, 0.88) 100%);
    }
    #vigL { left: 0; width: 50%; }
    #vigR { left: 50%; width: 50%; }
    #vigMono { left: 0; width: 100%; display: none; }

    /* Quick comfort blink fade during gaze teleport */
    #blinkFade {
      position: fixed; inset: 0; background: #050a18;
      opacity: 0; pointer-events: none; z-index: 6; will-change: opacity;
    }

    #tapOverlay {
      position: fixed; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 12px;
      background: rgba(12, 24, 48, 0.72); color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      z-index: 10; text-align: center; padding: 24px;
    }
    #startBtn {
      background: #f5b400; color: #0b0f19; border: none; border-radius: 999px;
      padding: 14px 30px; font-size: 16px; font-weight: 800;
    }
    #status { font-size: 13px; color: #e2e8f0; max-width: 390px; line-height: 1.45; }
  </style>
  <script type="importmap">
    {
      "imports": {
        "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.min.js",
        "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"
      }
    }
  </script>
</head>
<body>
  <div id="vigL" class="vignette"></div>
  <div id="vigR" class="vignette"></div>
  <div id="vigMono" class="vignette"></div>
  <div id="blinkFade"></div>
  <div id="divider"></div>

  <div id="tapOverlay">
    <button id="startBtn">Tap to Enter Daylight VR</button>
    <div id="status">Loading 3D NYC City...</div>
  </div>

  <script type="module">
    import * as THREE from 'three';
    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

    const initialUrl = ${JSON.stringify(modelUrl)};
    const divider = document.getElementById('divider');
    const vigL = document.getElementById('vigL');
    const vigR = document.getElementById('vigR');
    const vigMono = document.getElementById('vigMono');
    const blinkFade = document.getElementById('blinkFade');
    const tapOverlay = document.getElementById('tapOverlay');
    const statusEl = document.getElementById('status');

    // =========================================================================
    // REUSABLE INTERACTION DATA (Easy to swap for Library Racks / Waypoints)
    // =========================================================================
    const EYE_HEIGHT = 1.66;
    const SIDEWALK_H = 0.16;
    const PLAYER_RADIUS = 0.42;
    const START_POS = new THREE.Vector3(5.2, EYE_HEIGHT + SIDEWALK_H, 9.5);

    const TELEPORT_POINTS = [
      { id: 'tp_se_start',  label: 'South-East Sidewalk',  x:  5.2, z:   9.5 },
      { id: 'tp_se_corner', label: 'Midtown Crosswalk SE', x:  4.8, z:   4.4 },
      { id: 'tp_ne_corner', label: 'North-East Corner',    x:  4.8, z:  -4.4 },
      { id: 'tp_nw_corner', label: 'North-West Corner',    x: -4.8, z:  -4.4 },
      { id: 'tp_sw_corner', label: 'South-West Corner',    x: -4.8, z:   4.4 },
      { id: 'tp_north_ave', label: 'North Avenue Vista',   x:  5.0, z: -12.2 },
    ];

    const INFO_HOTSPOTS = [
      {
        id: 'hs_crosswalk',
        x: 4.5, y: 2.35, z: 3.9,
        tag: 'LIVE TRAFFIC SYSTEM',
        title: 'Midtown Avenue Crossing',
        line1: 'Signals cycle Green -> Yellow -> Red every 16s.',
        line2: 'Cabs brake at stop lines & yield when you cross.',
        accent: '#f5b400',
      },
      {
        id: 'hs_east_block',
        x: 6.4, y: 2.45, z: 7.4,
        tag: 'ARCHITECTURAL BLOCK',
        title: 'East Side Storefronts',
        line1: 'Classic Manhattan brick & brownstone facades.',
        line2: 'Solid walls & 16cm sidewalk curb physics active.',
        accent: '#38bdf8',
      },
      {
        id: 'hs_west_block',
        x: -5.4, y: 2.45, z: -5.8,
        tag: 'TRANSIT CORRIDOR',
        title: 'West Avenue Promenade',
        line1: 'Look at glowing sidewalk rings to teleport here.',
        line2: 'Switch Step / Auto / Tilt walk in top HUD anytime.',
        accent: '#34d399',
      },
      {
        id: 'hs_skyline',
        x: 5.5, y: 2.55, z: -10.8,
        tag: 'HORIZON OVERLOOK',
        title: 'Uptown Skyline View',
        line1: 'Sunlit daylight atmosphere with drifting clouds.',
        line2: 'Ready for WebXR room-scale upgrade on Quest 3.',
        accent: '#a78bfa',
      },
    ];

    // --- Crisp Daylight WebGL Renderer ---
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xcce6ff);
    scene.fog = new THREE.Fog(0xd4e9fc, 55, 240);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      precision: 'highp',
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // --- Clear-Day Sky Dome with Forward Sun & Soft Halo ---
    function createDaylightSkyDome() {
      const geo = new THREE.SphereGeometry(245, 24, 16);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);

      const cGround = new THREE.Color(0xbcd3e8);
      const cHorizon = new THREE.Color(0xdcf0ff);
      const cMidSky = new THREE.Color(0x6fb6f5);
      const cZenith = new THREE.Color(0x2869c9);
      const tmp = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const yNorm = pos.getY(i) / 245;
        if (yNorm < 0) {
          tmp.copy(cHorizon).lerp(cGround, Math.min(1, -yNorm * 4.0));
        } else if (yNorm < 0.28) {
          tmp.copy(cHorizon).lerp(cMidSky, yNorm / 0.28);
        } else {
          tmp.copy(cMidSky).lerp(cZenith, (yNorm - 0.28) / 0.72);
        }
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const dome = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })
      );

      const sunHalo = new THREE.Mesh(
        new THREE.CircleGeometry(28, 28),
        new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, opacity: 0.32, fog: false, depthWrite: false })
      );
      sunHalo.position.set(42, 92, -165);
      sunHalo.lookAt(0, 0, 0);
      dome.add(sunHalo);

      const sunDisc = new THREE.Mesh(
        new THREE.CircleGeometry(13, 28),
        new THREE.MeshBasicMaterial({ color: 0xfffff2, fog: false, depthWrite: false })
      );
      sunDisc.position.set(42, 92, -163);
      sunDisc.lookAt(0, 0, 0);
      dome.add(sunDisc);

      return dome;
    }

    const skyDome = createDaylightSkyDome();
    scene.add(skyDome);

    // --- Drifting Procedural Daylight Clouds ---
    function createCloudTexture() {
      const w = 256, h = 128;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      const puffs = [
        [75, 74, 46], [116, 56, 56], [160, 66, 50],
        [192, 78, 36], [56, 82, 32], [134, 78, 44],
      ];
      for (const [cx, cy, r] of puffs) {
        const g = ctx.createRadialGradient(cx, cy, r * 0.15, cx, cy, r);
        g.addColorStop(0.0, 'rgba(255, 255, 255, 0.78)');
        g.addColorStop(0.55, 'rgba(244, 249, 255, 0.45)');
        g.addColorStop(1.0, 'rgba(235, 245, 255, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    const cloudGroup = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      map: createCloudTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    const clouds = [];
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + (i % 3) * 0.18;
      const dist = 85 + (i % 4) * 28;
      const cw = 36 + (i % 3) * 18;
      const ch = cw * 0.5;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), cloudMat);
      mesh.position.set(
        Math.cos(angle) * dist,
        62 + (i % 5) * 7.5,
        Math.sin(angle) * dist
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.z = (i * 0.7) % Math.PI;
      cloudGroup.add(mesh);
      clouds.push({ mesh, speed: 1.1 + (i % 3) * 0.45 });
    }
    scene.add(cloudGroup);

    // --- Daylight Rig Matched to Forward Sun ---
    const hemi = new THREE.HemisphereLight(0xeef7ff, 0xa89f92, 1.95);
    scene.add(hemi);

    const sunKey = new THREE.DirectionalLight(0xfff8e8, 2.85);
    sunKey.position.set(42, 92, -110);
    scene.add(sunKey);

    const skyFill = new THREE.DirectionalLight(0xb8dcff, 1.15);
    skyFill.position.set(-55, 52, 65);
    scene.add(skyFill);

    // --- Live Intersection Traffic & Pedestrian Walk Signals ---
    const signalMatRed = new THREE.MeshBasicMaterial({ color: 0x3b0d0d });
    const signalMatYellow = new THREE.MeshBasicMaterial({ color: 0x3b2c08 });
    const signalMatGreen = new THREE.MeshBasicMaterial({ color: 0x0b3818 });
    const walkBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff6b2b });
    const housingMat = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.65 });

    const signalGroup = new THREE.Group();
    const bulbGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const housingGeo = new THREE.BoxGeometry(0.32, 0.92, 0.30);
    const walkBoxGeo = new THREE.BoxGeometry(0.28, 0.28, 0.22);

    const signalCorners = [
      { x: 4.32, z: -3.75, rotY: 0 },
      { x: -4.32, z: 3.75, rotY: Math.PI },
      { x: -4.32, z: -3.75, rotY: 0 },
      { x: 4.32, z: 3.75, rotY: Math.PI },
    ];
    for (const sc of signalCorners) {
      const head = new THREE.Group();
      head.position.set(sc.x, 4.55, sc.z);
      head.rotation.y = sc.rotY;

      head.add(new THREE.Mesh(housingGeo, housingMat));
      const rBulb = new THREE.Mesh(bulbGeo, signalMatRed);
      rBulb.position.set(0, 0.26, 0.14);
      const yBulb = new THREE.Mesh(bulbGeo, signalMatYellow);
      yBulb.position.set(0, 0.0, 0.14);
      const gBulb = new THREE.Mesh(bulbGeo, signalMatGreen);
      gBulb.position.set(0, -0.26, 0.14);
      head.add(rBulb, yBulb, gBulb);

      const pedBox = new THREE.Mesh(walkBoxGeo, housingMat);
      pedBox.position.set(0, -1.85, 0);
      const pedLens = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.20), walkBeaconMat);
      pedLens.position.set(0, -1.85, 0.12);
      const pedLensBack = pedLens.clone();
      pedLensBack.position.z = -0.12;
      pedLensBack.rotation.y = Math.PI;
      head.add(pedBox, pedLens, pedLensBack);

      signalGroup.add(head);
    }
    scene.add(signalGroup);

    let trafficClock = 0;
    let currentLightPhase = 'green';

    function updateTrafficLights(dt) {
      trafficClock = (trafficClock + dt) % 16.0;
      const nextPhase = trafficClock < 8.5 ? 'green' : trafficClock < 10.5 ? 'yellow' : 'red';
      if (nextPhase === currentLightPhase) return;
      currentLightPhase = nextPhase;

      signalMatGreen.color.setHex(nextPhase === 'green' ? 0x22ff66 : 0x0b3818);
      signalMatYellow.color.setHex(nextPhase === 'yellow' ? 0xffcc22 : 0x3b2c08);
      signalMatRed.color.setHex(nextPhase === 'red' ? 0xff2a2a : 0x3b0d0d);
      walkBeaconMat.color.setHex(nextPhase === 'red' ? 0xe0f7ff : 0xff5a1f);
    }

    const demoGroup = new THREE.Group();
    demoGroup.add(new THREE.GridHelper(60, 60, 0xf5b400, 0x475569));
    scene.add(demoGroup);

    // --- Soft Ground Contact Shadow Texture ---
    function createContactShadowTexture(peakOpacity) {
      const size = 128;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.10, size / 2, size / 2, size * 0.50);
      grad.addColorStop(0.0, 'rgba(10, 18, 34, ' + peakOpacity + ')');
      grad.addColorStop(0.55, 'rgba(10, 18, 34, ' + (peakOpacity * 0.58) + ')');
      grad.addColorStop(1.0, 'rgba(10, 18, 34, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    const carShadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(0.62),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const treeShadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(0.38),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    const shadowGroup = new THREE.Group();
    scene.add(shadowGroup);

    // --- Player Free-Roam Rig ---
    const playerRig = new THREE.Object3D();
    playerRig.position.copy(START_POS);

    const yawRig = new THREE.Object3D();
    const camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.1, 280);
    yawRig.add(camera);
    playerRig.add(yawRig);
    scene.add(playerRig);

    const stereo = new THREE.StereoCamera();
    stereo.eyeSep = 0.064;

    // =========================================================================
    // UPGRADE 4: STEREO 3D GAZE RETICLE + TELEPORT RINGS + FLOATING INFO CARDS
    // =========================================================================
    const reticleCanvas = document.createElement('canvas');
    reticleCanvas.width = 128;
    reticleCanvas.height = 128;
    const reticleCtx = reticleCanvas.getContext('2d');
    const reticleTex = new THREE.CanvasTexture(reticleCanvas);
    reticleTex.colorSpace = THREE.SRGBColorSpace;

    const reticleMat = new THREE.MeshBasicMaterial({
      map: reticleTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: false,
    });
    const reticleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), reticleMat);
    reticleMesh.position.set(0, 0, -3.5);
    reticleMesh.renderOrder = 999;
    reticleMesh.visible = false;
    camera.add(reticleMesh);

    let lastReticleKey = '';
    function drawReticle(progress, hovering, colorHex) {
      const pBucket = Math.round(progress * 40);
      const key = pBucket + '_' + (hovering ? '1' : '0') + '_' + colorHex;
      if (key === lastReticleKey) return;
      lastReticleKey = key;

      const ctx = reticleCtx;
      ctx.clearRect(0, 0, 128, 128);

      ctx.beginPath();
      ctx.arc(64, 64, hovering ? 9 : 6, 0, Math.PI * 2);
      ctx.fillStyle = hovering ? colorHex : 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.stroke();

      if (hovering) {
        ctx.beginPath();
        ctx.arc(64, 64, 42, 0, Math.PI * 2);
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.stroke();

        if (progress > 0.01) {
          ctx.beginPath();
          ctx.arc(64, 64, 42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress));
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.strokeStyle = colorHex;
          ctx.stroke();
        }
      }
      reticleTex.needsUpdate = true;
    }
    drawReticle(0, false, '#f5b400');

    function createInfoCardTexture(spec) {
      const w = 512, h = 240;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');

      const r = 24;
      ctx.beginPath();
      ctx.moveTo(r, 8);
      ctx.lineTo(w - r, 8);
      ctx.quadraticCurveTo(w - 8, 8, w - 8, r);
      ctx.lineTo(w - 8, h - r);
      ctx.quadraticCurveTo(w - 8, h - 8, w - r, h - 8);
      ctx.lineTo(r, h - 8);
      ctx.quadraticCurveTo(8, h - 8, 8, h - r);
      ctx.lineTo(8, r);
      ctx.quadraticCurveTo(8, 8, r, 8);
      ctx.closePath();

      ctx.fillStyle = 'rgba(11, 18, 34, 0.90)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = spec.accent;
      ctx.stroke();

      ctx.fillStyle = spec.accent;
      ctx.fillRect(28, 34, 8, 172);

      ctx.fillStyle = spec.accent;
      ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(spec.tag, 54, 60);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(spec.title, 54, 108);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(spec.line1, 54, 154);
      ctx.fillText(spec.line2, 54, 188);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
      return tex;
    }

    function createTeleportRingTexture() {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      const g = ctx.createRadialGradient(128, 128, 36, 128, 128, 122);
      g.addColorStop(0.0, 'rgba(56, 189, 248, 0.08)');
      g.addColorStop(0.68, 'rgba(56, 189, 248, 0.24)');
      g.addColorStop(0.84, 'rgba(125, 211, 252, 0.95)');
      g.addColorStop(0.94, 'rgba(56, 189, 248, 0.55)');
      g.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);

      ctx.beginPath();
      ctx.arc(128, 128, 66, 0, Math.PI * 2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
      ctx.stroke();

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    const interactGroup = new THREE.Group();
    scene.add(interactGroup);

    const gazeHitMeshes = [];
    const teleportPads = [];
    const infoHotspots = [];

    const tpRingTex = createTeleportRingTexture();
    const hitInvisibleMat = new THREE.MeshBasicMaterial({ visible: false });

    for (const tp of TELEPORT_POINTS) {
      const baseY = SIDEWALK_H + 0.028;
      const padGroup = new THREE.Group();
      padGroup.position.set(tp.x, baseY, tp.z);

      const ringMat = new THREE.MeshBasicMaterial({
        map: tpRingTex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.35), ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      padGroup.add(ringMesh);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.54, 28), haloMat);
      haloMesh.rotation.x = -Math.PI / 2;
      haloMesh.position.y = 0.08;
      padGroup.add(haloMesh);

      const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.55, 12), hitInvisibleMat);
      hitMesh.position.y = 0.25;
      hitMesh.userData = {
        kind: 'teleport',
        dwellSec: 0.95,
        color: '#38bdf8',
        tpData: tp,
        padGroup,
      };
      padGroup.add(hitMesh);

      interactGroup.add(padGroup);
      gazeHitMeshes.push(hitMesh);
      teleportPads.push({ tp, padGroup, ringMesh, ringMat, haloMesh, haloMat, hitMesh });
    }

    const pinGeo = new THREE.OctahedronGeometry(0.16, 0);
    const pinRingGeo = new THREE.RingGeometry(0.22, 0.27, 24);

    for (const hs of INFO_HOTSPOTS) {
      const hsGroup = new THREE.Group();
      hsGroup.position.set(hs.x, hs.y, hs.z);

      const pinMat = new THREE.MeshStandardMaterial({
        color: hs.accent,
        emissive: hs.accent,
        emissiveIntensity: 0.45,
        roughness: 0.25,
        metalness: 0.2,
      });
      const pinMesh = new THREE.Mesh(pinGeo, pinMat);
      hsGroup.add(pinMesh);

      const orbitRing = new THREE.Mesh(
        pinRingGeo,
        new THREE.MeshBasicMaterial({ color: hs.accent, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
      );
      hsGroup.add(orbitRing);

      const cardMat = new THREE.MeshBasicMaterial({
        map: createInfoCardTexture(hs),
        transparent: true,
        opacity: 0.98,
        side: THREE.DoubleSide,
      });
      const cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 1.0), cardMat);
      cardMesh.position.set(0, 0.88, 0);
      cardMesh.scale.set(0.001, 0.001, 0.001);
      cardMesh.visible = false;
      hsGroup.add(cardMesh);

      const hitMesh = new THREE.Mesh(new THREE.SphereGeometry(0.52, 10, 10), hitInvisibleMat);
      hitMesh.userData = {
        kind: 'info',
        dwellSec: 0.75,
        color: hs.accent,
        hotspotRef: null,
      };
      hsGroup.add(hitMesh);

      const entry = {
        hs,
        hsGroup,
        pinMesh,
        orbitRing,
        cardMesh,
        hitMesh,
        baseY: hs.y,
        openAmount: 0,
        openTimer: 0,
        phase: infoHotspots.length * 1.4,
      };
      hitMesh.userData.hotspotRef = entry;

      interactGroup.add(hsGroup);
      gazeHitMeshes.push(hitMesh);
      infoHotspots.push(entry);
    }

    const raycaster = new THREE.Raycaster();
    const centerNDC = new THREE.Vector2(0, 0);
    const camWorldPos = new THREE.Vector3();
    let gazedObj = null;
    let gazeTimer = 0;
    let gazeLockedCooldown = 0;

    let blinkStage = 0;
    let blinkAlpha = 0;
    let pendingTeleport = null;

    function triggerTeleport(tp) {
      pendingTeleport = tp;
      blinkStage = 1;
    }

    function updateGazeAndInteractables(dt, tSec) {
      camera.getWorldPosition(camWorldPos);

      for (let i = 0; i < teleportPads.length; i++) {
        const p = teleportPads[i];
        const dist = Math.hypot(playerRig.position.x - p.tp.x, playerRig.position.z - p.tp.z);
        const tooClose = dist < 1.85;
        p.padGroup.visible = !tooClose;
        p.hitMesh.userData.disabled = tooClose;

        if (!tooClose && !isPaused) {
          const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.6 + i);
          p.haloMesh.position.y = 0.06 + pulse * 0.24;
          p.haloMat.opacity = 0.55 * (1.0 - pulse * 0.75);
          p.ringMesh.rotation.z = tSec * 0.45;
        }
      }

      for (let i = 0; i < infoHotspots.length; i++) {
        const h = infoHotspots[i];
        if (!isPaused) {
          h.pinMesh.rotation.y = tSec * 1.35 + h.phase;
          h.pinMesh.position.y = Math.sin(tSec * 2.2 + h.phase) * 0.08;
        }
        h.orbitRing.lookAt(camWorldPos);
        if (!isPaused) h.orbitRing.rotation.z = tSec * 0.9;

        if (h.openTimer > 0 && !isPaused) {
          h.openTimer = Math.max(0, h.openTimer - dt);
        }
        const targetOpen = h.openTimer > 0 ? 1.0 : 0.0;
        h.openAmount += (targetOpen - h.openAmount) * (1 - Math.exp(-10 * dt));

        if (h.openAmount > 0.015) {
          h.cardMesh.visible = true;
          const s = h.openAmount;
          h.cardMesh.scale.set(s, s, s);
          h.cardMesh.lookAt(camWorldPos);
        } else {
          h.cardMesh.visible = false;
        }
      }

      if (blinkStage === 1) {
        blinkAlpha = Math.min(0.92, blinkAlpha + dt * 7.5);
        blinkFade.style.opacity = blinkAlpha.toFixed(3);
        if (blinkAlpha >= 0.90 && pendingTeleport) {
          playerRig.position.x = pendingTeleport.x;
          playerRig.position.z = pendingTeleport.z;
          if (cityModel) resolveCollisions(playerRig.position);
          currentGroundY = isOnRoad(playerRig.position.x, playerRig.position.z) ? 0.0 : SIDEWALK_H;
          playerRig.position.y = currentGroundY + EYE_HEIGHT;
          currentSpeed = 0;
          stepEnergy = 0;
          pendingTeleport = null;
          blinkStage = 2;
        }
      } else if (blinkStage === 2) {
        blinkAlpha = Math.max(0, blinkAlpha - dt * 5.2);
        blinkFade.style.opacity = blinkAlpha < 0.01 ? '0' : blinkAlpha.toFixed(3);
        if (blinkAlpha <= 0.01) blinkStage = 0;
      }

      if (!started || isPaused) {
        reticleMesh.visible = false;
        gazedObj = null;
        gazeTimer = 0;
        return;
      }
      reticleMesh.visible = true;

      if (gazeLockedCooldown > 0) {
        gazeLockedCooldown = Math.max(0, gazeLockedCooldown - dt);
      }

      raycaster.setFromCamera(centerNDC, camera);
      raycaster.far = 26.0;
      const hits = raycaster.intersectObjects(gazeHitMeshes, false);

      let validHit = null;
      for (let i = 0; i < hits.length; i++) {
        if (!hits[i].object.userData.disabled) {
          validHit = hits[i];
          break;
        }
      }

      if (validHit && blinkStage === 0) {
        const hitObj = validHit.object;
        const meta = hitObj.userData;

        const d = Math.max(1.5, Math.min(18.0, validHit.distance - 0.12));
        reticleMesh.position.set(0, 0, -d);
        const s = d * 0.42;
        reticleMesh.scale.set(s, s, 1);

        if (hitObj === gazedObj) {
          if (meta.kind === 'info' && meta.hotspotRef.openTimer > 0.2) {
            meta.hotspotRef.openTimer = 5.5;
            drawReticle(1, true, meta.color);
          } else if (gazeLockedCooldown <= 0) {
            gazeTimer += dt;
            const pct = Math.min(1, gazeTimer / meta.dwellSec);
            drawReticle(pct, true, meta.color);

            if (gazeTimer >= meta.dwellSec) {
              if (meta.kind === 'teleport') {
                triggerTeleport(meta.tpData);
              } else if (meta.kind === 'info') {
                for (let k = 0; k < infoHotspots.length; k++) {
                  infoHotspots[k].openTimer = 0;
                }
                meta.hotspotRef.openTimer = 6.0;
              }
              gazeTimer = 0;
              gazeLockedCooldown = 0.75;
            }
          }
        } else {
          gazedObj = hitObj;
          gazeTimer = 0;
          drawReticle(0, true, meta.color);
        }
      } else {
        gazedObj = null;
        gazeTimer = 0;
        reticleMesh.position.set(0, 0, -4.0);
        reticleMesh.scale.set(1.0, 1.0, 1);
        drawReticle(0, false, '#f5b400');
      }
    }

    // --- City, Colliders, Trees & Traffic State ---
    let cityModel = null;
    const movingCars = [];
    const staticBoxes = [];
    const treeTrunks = [];
    const swayingTrees = [];
    const loader = new GLTFLoader();
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

    const TRAFFIC_SPECS = {
      NYC_Cab_NB_Hero: -1,
      NYC_SUV_NB_Obsidian: -1,
      NYC_Cab_NB_North: -1,
      NYC_Sedan_NB_Silver: -1,
      NYC_Cab_SB_Hero: 1,
      NYC_DeliveryVan_SB: 1,
      NYC_Sedan_SB_Navy: 1,
      NYC_SUV_SB_Burgundy: 1,
    };

    const IGNORE_COLLIDER_KEYWORDS = [
      'road', 'asphalt', 'sidewalk', 'avenue', 'horizon', 'ground',
      'paint', 'crosswalk', 'base', 'skyline', 'awning', 'canopy', 'lamp',
    ];

    function isOnRoad(x, z) {
      return Math.abs(x) < 4.0 || Math.abs(z) < 3.5;
    }

    function clearShadowGroup() {
      while (shadowGroup.children.length > 0) {
        const child = shadowGroup.children.pop();
        if (child.geometry) child.geometry.dispose();
      }
    }

    function addContactShadow(w, d, x, y, z, mat) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, y, z);
      shadowGroup.add(mesh);
      return mesh;
    }

    function pushOutOfBox(pos, box, radius) {
      const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq >= radius * radius) return;

      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      } else {
        const dLeft = Math.abs(pos.x - box.minX);
        const dRight = Math.abs(box.maxX - pos.x);
        const dTop = Math.abs(pos.z - box.minZ);
        const dBot = Math.abs(box.maxZ - pos.z);
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) pos.x = box.minX - radius;
        else if (m === dRight) pos.x = box.maxX + radius;
        else if (m === dTop) pos.z = box.minZ - radius;
        else pos.z = box.maxZ + radius;
      }
    }

    function pushOutOfCircle(pos, cx, cz, minDist) {
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minDist * minDist) return;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = minDist - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      } else {
        pos.x += minDist;
      }
    }

    const tmpCarBox = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

    function resolveCollisions(pos) {
      for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < staticBoxes.length; i++) {
          pushOutOfBox(pos, staticBoxes[i], PLAYER_RADIUS);
        }
        for (let i = 0; i < treeTrunks.length; i++) {
          const t = treeTrunks[i];
          pushOutOfCircle(pos, t.x, t.z, t.r + PLAYER_RADIUS);
        }
        for (let i = 0; i < movingCars.length; i++) {
          const c = movingCars[i];
          const s = c.obj.scale.x;
          if (s < 0.35) continue;
          const cx = c.obj.position.x + c.centerOffset.x * s;
          const cz = c.obj.position.z + c.centerOffset.z * s;
          tmpCarBox.minX = cx - c.halfX * s;
          tmpCarBox.maxX = cx + c.halfX * s;
          tmpCarBox.minZ = cz - c.halfZ * s;
          tmpCarBox.maxZ = cz + c.halfZ * s;
          pushOutOfBox(pos, tmpCarBox, PLAYER_RADIUS);
        }
      }
      pos.x = Math.max(-19.0, Math.min(19.0, pos.x));
      pos.z = Math.max(-42.0, Math.min(19.0, pos.z));
    }

    // --- Runtime & Smooth Walking Physics ---
    let vrMode = true;
    let walkMode = 'step';
    let started = false;
    let isPaused = false;
    let stepEnergy = 0;
    let currentSpeed = 0;
    let stridePhase = 0;
    let currentGroundY = SIDEWALK_H;
    let vignetteAlpha = 0;
    const MAX_WALK_SPEED = 2.4;

    let lastFrameTime = performance.now();
    let hasGyro = false;
    let latestYaw = 0;

    const zee = new THREE.Vector3(0, 0, 1);
    const euler = new THREE.Euler();
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
    const targetQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const lookDir = new THREE.Vector3();

    function applyGyro(alpha, beta, gamma, screenDeg) {
      hasGyro = true;
      const orient = THREE.MathUtils.degToRad(screenDeg || 90);
      euler.set(beta, alpha, -gamma, 'YXZ');
      targetQuat.setFromEuler(euler);
      targetQuat.multiply(q1);
      targetQuat.multiply(q0.setFromAxisAngle(zee, -orient));
      tmpEuler.setFromQuaternion(targetQuat, 'YXZ');
      latestYaw = tmpEuler.y;
    }

    function updateVignetteMode() {
      divider.style.display = vrMode ? 'block' : 'none';
      vigL.style.display = vrMode ? 'block' : 'none';
      vigR.style.display = vrMode ? 'block' : 'none';
      vigMono.style.display = vrMode ? 'none' : 'block';
    }

    function loadModel(url) {
      if (!url) return;
      statusEl.textContent = 'Downloading 3D NYC city... 0%';
      tapOverlay.style.display = 'flex';

      loader.load(
        url,
        (gltf) => {
          if (cityModel) scene.remove(cityModel);
          clearShadowGroup();
          movingCars.length = 0;
          staticBoxes.length = 0;
          treeTrunks.length = 0;
          swayingTrees.length = 0;

          cityModel = gltf.scene;
          scene.add(cityModel);
          cityModel.updateMatrixWorld(true);

          const vehicleSet = new Set();
          const tmpBox = new THREE.Box3();
          const tmpCenter = new THREE.Vector3();
          const tmpSize = new THREE.Vector3();

          cityModel.traverse((obj) => {
            if (TRAFFIC_SPECS[obj.name]) {
              obj.matrixAutoUpdate = true;
              obj.traverse((child) => {
                child.matrixAutoUpdate = true;
                vehicleSet.add(child);
              });
              tmpBox.setFromObject(obj);
              tmpBox.getCenter(tmpCenter);
              tmpBox.getSize(tmpSize);

              const centerOffset = tmpCenter.clone().sub(obj.position);
              const shadowW = Math.max(1.8, tmpSize.x * 1.25);
              const shadowD = Math.max(3.6, tmpSize.z * 1.18);
              const shadowMesh = addContactShadow(
                shadowW,
                shadowD,
                tmpCenter.x,
                0.025,
                tmpCenter.z,
                carShadowMat
              );

              movingCars.push({
                obj,
                dir: TRAFFIC_SPECS[obj.name],
                speed: 3.6,
                maxSpeed: 3.8 + (movingCars.length % 3) * 0.35,
                centerOffset,
                halfX: Math.max(0.85, tmpSize.x * 0.48),
                halfZ: Math.max(1.8, tmpSize.z * 0.48),
                shadowMesh,
              });
            }
          });

          cityModel.traverse((obj) => {
            if (!obj.isMesh) return;

            obj.frustumCulled = true;
            if (!vehicleSet.has(obj)) {
              obj.matrixAutoUpdate = false;
              obj.updateMatrix();
            }

            const lname = (obj.name || '').toLowerCase();
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const mat of mats) {
              if (!mat) continue;
              if (mat.map) {
                mat.map.anisotropy = maxAniso;
                mat.map.needsUpdate = true;
              }
              const mname = (mat.name || '').toLowerCase();
              if (mat.emissiveMap) {
                mat.emissiveIntensity = 0.06;
                if ('roughness' in mat) mat.roughness = 0.14;
                if ('metalness' in mat) mat.metalness = 0.42;
                if ('envMapIntensity' in mat) mat.envMapIntensity = 1.5;
              } else if (mname.includes('canopy') || mname.includes('leaf') || mname.includes('foliage')) {
                if ('envMapIntensity' in mat) mat.envMapIntensity = 0.65;
              } else {
                if (mat.emissiveIntensity && mat.emissiveIntensity > 0.4) {
                  mat.emissiveIntensity = 0.25;
                }
                if ('envMapIntensity' in mat) mat.envMapIntensity = 1.05;
              }
            }

            if (vehicleSet.has(obj)) return;

            tmpBox.setFromObject(obj);
            tmpBox.getSize(tmpSize);
            tmpBox.getCenter(tmpCenter);

            if (lname.includes('tree')) {
              treeTrunks.push({ x: tmpCenter.x, z: tmpCenter.z, r: 0.56 });
              const shadeD = Math.max(3.2, Math.min(5.2, Math.max(tmpSize.x, tmpSize.z) * 1.1));
              addContactShadow(shadeD, shadeD, tmpCenter.x, SIDEWALK_H + 0.018, tmpCenter.z, treeShadowMat);

              const pivotDist = Math.hypot(obj.position.x - tmpCenter.x, obj.position.z - tmpCenter.z);
              if (pivotDist < 1.2) {
                obj.matrixAutoUpdate = true;
                swayingTrees.push({
                  obj,
                  baseRotX: obj.rotation.x,
                  baseRotZ: obj.rotation.z,
                  phase: swayingTrees.length * 1.7,
                });
              }
              return;
            }

            if (IGNORE_COLLIDER_KEYWORDS.some((kw) => lname.includes(kw))) return;
            if (tmpBox.min.y > 1.85 || tmpSize.y < 0.65) return;
            if (tmpSize.x > 22.0 && tmpSize.z > 22.0) return;

            const pad = PLAYER_RADIUS + 0.15;
            if (
              START_POS.x >= tmpBox.min.x - pad && START_POS.x <= tmpBox.max.x + pad &&
              START_POS.z >= tmpBox.min.z - pad && START_POS.z <= tmpBox.max.z + pad
            ) {
              return;
            }

            const inset = (tmpSize.x > 4.0 && tmpSize.z > 4.0) ? 0.12 : 0.0;
            staticBoxes.push({
              minX: tmpBox.min.x + inset,
              maxX: tmpBox.max.x - inset,
              minZ: tmpBox.min.z + inset,
              maxZ: tmpBox.max.z - inset,
            });
          });

          demoGroup.visible = false;
          playerRig.position.copy(START_POS);
          currentGroundY = isOnRoad(START_POS.x, START_POS.z) ? 0.0 : SIDEWALK_H;
          statusEl.textContent = 'Interactive Daylight NYC VR ready! Look at pins & rings.';
        },
        (xhr) => {
          if (xhr.total) {
            const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
            statusEl.textContent = 'Downloading 3D NYC city... ' + pct + '%';
          }
        },
        (err) => {
          statusEl.textContent = 'Failed to load .glb — verify the URL is public.';
          console.error(err);
        }
      );
    }

    function handleMessage(event) {
      try {
        const msg = JSON.parse(event.data);
        if (msg.t === 'm') {
          applyGyro(msg.a, msg.b, msg.g, msg.o);
          if (msg.s === 1 && started && !isPaused && walkMode === 'step') {
            stepEnergy = 0.85;
          }
        } else if (msg.t === 'walkMode') {
          walkMode = msg.mode;
          if (walkMode !== 'step') stepEnergy = 0;
        } else if (msg.t === 'pause') {
          isPaused = !!msg.paused;
          if (isPaused) {
            stepEnergy = 0;
            currentSpeed = 0;
            gazeTimer = 0;
          }
        } else if (msg.t === 'vr') {
          vrMode = !!msg.enabled;
          updateVignetteMode();
        } else if (msg.t === 'recenter') {
          yawRig.rotation.y = -latestYaw;
        } else if (msg.t === 'load') {
          loadModel(msg.url);
        }
      } catch (_) {}
    }
    window.addEventListener('message', handleMessage);
    document.addEventListener('message', handleMessage);

    let dragging = false, lx = 0, ly = 0, mYaw = 0, mPitch = 0;
    window.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
    window.addEventListener('pointerup', () => { dragging = false; });
    window.addEventListener('pointermove', (e) => {
      if (!dragging || hasGyro) return;
      mYaw += (e.clientX - lx) * 0.004;
      mPitch = Math.max(-1.4, Math.min(1.4, mPitch + (e.clientY - ly) * 0.004));
      lx = e.clientX; ly = e.clientY;
    });

    document.getElementById('startBtn').addEventListener('click', () => {
      started = true;
      tapOverlay.style.display = 'none';
      yawRig.rotation.y = -latestYaw;
    });

    if (initialUrl) loadModel(initialUrl);

    window.addEventListener('resize', () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    function updateSmartTraffic(dt) {
      const Z_LIM = 19.2;
      const lightHold = currentLightPhase === 'red' || currentLightPhase === 'yellow';

      for (let i = 0; i < movingCars.length; i++) {
        const c = movingCars[i];
        const cx = c.obj.position.x + c.centerOffset.x;
        const cz = c.obj.position.z + c.centerOffset.z;
        let targetCarSpeed = c.maxSpeed;

        if (lightHold) {
          if (c.dir === -1 && cz > 5.0 && cz < 8.4) targetCarSpeed = 0;
          if (c.dir === 1 && cz < -5.0 && cz > -8.4) targetCarSpeed = 0;
        }

        if (started && targetCarSpeed > 0) {
          const aheadDist = (playerRig.position.z - cz) * c.dir;
          const lateralDist = Math.abs(playerRig.position.x - cx);
          if (aheadDist > 0.6 && aheadDist < c.halfZ + 4.8 && lateralDist < c.halfX + 1.1) {
            targetCarSpeed = 0;
          }
        }

        if (targetCarSpeed > 0) {
          for (let j = 0; j < movingCars.length; j++) {
            if (i === j) continue;
            const o = movingCars[j];
            if (o.dir !== c.dir) continue;
            const ox = o.obj.position.x + o.centerOffset.x;
            const oz = o.obj.position.z + o.centerOffset.z;
            if (Math.abs(ox - cx) > 1.2) continue;
            const gap = (oz - cz) * c.dir;
            if (gap > 0.2 && gap < c.halfZ + o.halfZ + 2.6) {
              targetCarSpeed = Math.min(targetCarSpeed, o.speed * 0.85);
              if (gap < c.halfZ + o.halfZ + 1.5) targetCarSpeed = 0;
            }
          }
        }

        const rate = targetCarSpeed < c.speed ? 6.5 : 2.6;
        c.speed += (targetCarSpeed - c.speed) * (1 - Math.exp(-rate * dt));
        c.obj.position.z += c.dir * c.speed * dt;

        if (c.obj.position.z > Z_LIM) c.obj.position.z = -Z_LIM;
        if (c.obj.position.z < -Z_LIM) c.obj.position.z = Z_LIM;

        const edge = Z_LIM - Math.abs(c.obj.position.z);
        const s = edge < 2.2 ? Math.max(0.01, edge / 2.2) : 1.0;
        c.obj.scale.set(s, s, s);

        c.shadowMesh.position.x = c.obj.position.x + c.centerOffset.x * s;
        c.shadowMesh.position.z = c.obj.position.z + c.centerOffset.z * s;
        c.shadowMesh.scale.set(s, s, 1);
      }
    }

    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
      lastFrameTime = now;
      const tSec = now * 0.001;

      // 1) Update head orientation (always active even while paused for VR comfort)
      if (hasGyro) {
        const smooth = 1 - Math.exp(-16 * dt);
        camera.quaternion.slerp(targetQuat, smooth);
      } else {
        camera.rotation.order = 'YXZ';
        camera.rotation.y = mYaw;
        camera.rotation.x = mPitch;
      }

      // 2) Update live traffic lights, smart braking cars, clouds & tree breeze
      if (!isPaused) {
        updateTrafficLights(dt);
        updateSmartTraffic(dt);

        for (let i = 0; i < clouds.length; i++) {
          const cl = clouds[i];
          cl.mesh.position.x += cl.speed * dt;
          if (cl.mesh.position.x > 165) cl.mesh.position.x = -165;
        }

        for (let i = 0; i < swayingTrees.length; i++) {
          const tr = swayingTrees[i];
          tr.obj.rotation.z = tr.baseRotZ + Math.sin(tSec * 1.15 + tr.phase) * 0.016;
          tr.obj.rotation.x = tr.baseRotX + Math.cos(tSec * 0.85 + tr.phase) * 0.010;
        }
      }

      // 3) Free-Roam Movement + Solid Collisions + 16cm Curb Physics
      camera.getWorldDirection(lookDir);
      let targetSpeed = 0;

      if (started && !isPaused && blinkStage === 0) {
        if (walkMode === 'auto') {
          targetSpeed = MAX_WALK_SPEED * 0.85;
        } else if (walkMode === 'tilt') {
          if (lookDir.y < -0.24) targetSpeed = MAX_WALK_SPEED;
        } else {
          if (stepEnergy > 0) {
            stepEnergy = Math.max(0, stepEnergy - dt);
            targetSpeed = MAX_WALK_SPEED;
          }
        }
      }

      const accel = targetSpeed > currentSpeed ? 5.5 : 3.8;
      currentSpeed += (targetSpeed - currentSpeed) * (1 - Math.exp(-accel * dt));

      if (currentSpeed > 0.03) {
        lookDir.y = 0;
        if (lookDir.lengthSq() > 1e-4) {
          lookDir.normalize();
          playerRig.position.addScaledVector(lookDir, currentSpeed * dt);
        }
        stridePhase += dt * currentSpeed * 3.8;
      }

      if (started && cityModel) {
        resolveCollisions(playerRig.position);
      }

      const targetGroundY = isOnRoad(playerRig.position.x, playerRig.position.z) ? 0.0 : SIDEWALK_H;
      currentGroundY += (targetGroundY - currentGroundY) * (1 - Math.exp(-14 * dt));

      const bob =
        currentSpeed > 0.03
          ? Math.sin(stridePhase * 2.0) * 0.036 * (currentSpeed / MAX_WALK_SPEED)
          : 0.0;
      const targetEyeY = currentGroundY + EYE_HEIGHT + bob;
      playerRig.position.y += (targetEyeY - playerRig.position.y) * (1 - Math.exp(-16 * dt));

      const targetVig = started && !isPaused ? Math.min(0.55, (currentSpeed / MAX_WALK_SPEED) * 0.55) : 0;
      vignetteAlpha += (targetVig - vignetteAlpha) * (1 - Math.exp(-8 * dt));
      const vigStr = vignetteAlpha < 0.01 ? '0' : vignetteAlpha.toFixed(3);
      if (vrMode) {
        vigL.style.opacity = vigStr;
        vigR.style.opacity = vigStr;
      } else {
        vigMono.style.opacity = vigStr;
      }

      skyDome.position.copy(playerRig.position);
      cloudGroup.position.set(playerRig.position.x, 0, playerRig.position.z);

      // 4) Update camera world matrix & process Gaze Reticle / Info Cards / Teleport
      playerRig.updateMatrixWorld(true);
      updateGazeAndInteractables(dt, tSec);

      // 5) Render Stereo Split-Screen or Mono
      const w = window.innerWidth;
      const h = window.innerHeight;

      if (vrMode) {
        camera.aspect = (w * 0.5) / h;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        stereo.update(camera);

        renderer.setScissorTest(true);
        renderer.setScissor(0, 0, w * 0.5, h);
        renderer.setViewport(0, 0, w * 0.5, h);
        renderer.render(scene, stereo.cameraL);

        renderer.setScissor(w * 0.5, 0, w * 0.5, h);
        renderer.setViewport(w * 0.5, 0, w * 0.5, h);
        renderer.render(scene, stereo.cameraR);
        renderer.setScissorTest(false);
      } else {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setViewport(0, 0, w, h);
        renderer.render(scene, camera);
      }
    }
    requestAnimationFrame(animate);
  </script>
</body>
</html>`;