import * as THREE from 'three';
import { VRM } from '@pixiv/three-vrm';
import { OutfitFinishId, OutfitPiece3DId } from '../lib/characterStudio';

export interface BoneMountTransform {
  bone: THREE.Object3D;
  mountQuat: THREE.Quaternion;
  mountInvScale: THREE.Vector3;
  worldPos: THREE.Vector3;
}

export interface VrmBodyMetrics {
  faceForwardSign: 1 | -1;
  canonicalWorldQuat: THREE.Quaternion;
  mounts: {
    head: BoneMountTransform | null;
    upperChest: BoneMountTransform | null;
    hips: BoneMountTransform | null;
  };
  headBoxLocal: THREE.Box3;
  crownHairMaxYLocal: number;
  eyeCenterLocal: THREE.Vector3;
  eyeDist: number;
  eyeFrontZLocal: number;
  neckOffsetFromChest: THREE.Vector3;
  neckRadius: number;
  shoulderHalfW: number;
  chestFrontZ: number;
  chestBackZ: number;
  waistOffsetFromHips: THREE.Vector3;
  waistRx: number;
  waistRz: number;
  hipRx: number;
  hipRz: number;
  capeLength: number;
  overskirtLength: number;
}

export interface AnimatedOutfitPieceHandle {
  group: THREE.Object3D;
  role: 'cape' | 'overskirt' | 'scarfTail';
  baseRotX: number;
  baseRotZ: number;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _sA = new THREE.Vector3();
const _matA = new THREE.Matrix4();

const HAIR_OR_ACCE_EXCLUDE_REGEX =
  /(hair|bang|ponytail|braid|twintail|ahoge|kami|ribbon|bow|acce|hat|cape|skirt_frill)/i;

function getVrmBone(vrm: VRM, name: Parameters<NonNullable<VRM['humanoid']>['getRawBoneNode']>[0]): THREE.Object3D | null {
  const humanoid = vrm.humanoid;
  if (!humanoid) return null;
  return humanoid.getRawBoneNode(name) || humanoid.getNormalizedBoneNode(name) || null;
}

function buildBoneMountTransform(
  bone: THREE.Object3D | null,
  canonicalWorldQuat: THREE.Quaternion
): BoneMountTransform | null {
  if (!bone) return null;
  bone.updateMatrixWorld(true);
  bone.matrixWorld.decompose(_vA, _qA, _sA);
  const mountQuat = _qA.clone().invert().multiply(canonicalWorldQuat);
  const mountInvScale = new THREE.Vector3(
    Math.abs(_sA.x) > 1e-4 ? 1 / _sA.x : 1,
    Math.abs(_sA.y) > 1e-4 ? 1 / _sA.y : 1,
    Math.abs(_sA.z) > 1e-4 ? 1 / _sA.z : 1
  );
  return {
    bone,
    mountQuat,
    mountInvScale,
    worldPos: _vA.clone(),
  };
}

function worldPointToMountLocal(
  worldPt: THREE.Vector3,
  mount: BoneMountTransform,
  canonicalWorldQuatInv: THREE.Quaternion
): THREE.Vector3 {
  return worldPt
    .clone()
    .sub(mount.worldPos)
    .applyQuaternion(canonicalWorldQuatInv);
}

/**
 * Measures posed VRM skeleton & vertex Box3 bounds once upon VRM load so all
 * 3D fashion layers attach cleanly in canonical bone-local space with zero clipping.
 */
export function measureVrmBodyMetrics(vrm: VRM): VrmBodyMetrics {
  vrm.humanoid?.update();
  vrm.scene.updateMatrixWorld(true);

  const headBone = getVrmBone(vrm, 'head');
  const neckBone = getVrmBone(vrm, 'neck') || headBone;
  const upperChestBone =
    getVrmBone(vrm, 'upperChest') ||
    getVrmBone(vrm, 'chest') ||
    getVrmBone(vrm, 'spine');
  const chestBone = getVrmBone(vrm, 'chest') || upperChestBone;
  const spineBone = getVrmBone(vrm, 'spine') || getVrmBone(vrm, 'hips');
  const hipsBone = getVrmBone(vrm, 'hips') || spineBone;

  const leftEyeBone = getVrmBone(vrm, 'leftEye');
  const rightEyeBone = getVrmBone(vrm, 'rightEye');
  const leftShoulderBone =
    getVrmBone(vrm, 'leftUpperArm') || getVrmBone(vrm, 'leftShoulder');
  const rightShoulderBone =
    getVrmBone(vrm, 'rightUpperArm') || getVrmBone(vrm, 'rightShoulder');
  const leftFootBone =
    getVrmBone(vrm, 'leftFoot') || getVrmBone(vrm, 'leftLowerLeg');
  const rightFootBone =
    getVrmBone(vrm, 'rightFoot') || getVrmBone(vrm, 'rightLowerLeg');

  const headPos = new THREE.Vector3(0, 1.42, 0);
  if (headBone) headBone.getWorldPosition(headPos);

  const neckPos = new THREE.Vector3(0, 1.33, 0);
  if (neckBone) neckBone.getWorldPosition(neckPos);

  const chestPos = new THREE.Vector3(0, 1.18, 0);
  if (upperChestBone) upperChestBone.getWorldPosition(chestPos);
  else if (chestBone) chestBone.getWorldPosition(chestPos);

  const spinePos = new THREE.Vector3(0, 1.02, 0);
  if (spineBone) spineBone.getWorldPosition(spinePos);

  const hipsPos = new THREE.Vector3(0, 0.88, 0);
  if (hipsBone) hipsBone.getWorldPosition(hipsPos);

  // Determine exact world forward direction (+Z for normalized VRM 0.x/1.0)
  const worldForward = new THREE.Vector3(0, 0, 1);
  const leftEyePos = new THREE.Vector3();
  const rightEyePos = new THREE.Vector3();
  let hasEyeBones = false;

  if (leftEyeBone && rightEyeBone) {
    leftEyeBone.getWorldPosition(leftEyePos);
    rightEyeBone.getWorldPosition(rightEyePos);
    const eyeMid = _vB.copy(leftEyePos).add(rightEyePos).multiplyScalar(0.5);
    _vC.copy(eyeMid).sub(headPos);
    _vC.y = 0;
    if (_vC.lengthSq() > 1e-5) {
      worldForward.copy(_vC).normalize();
      hasEyeBones = true;
    }
  }

  const faceForwardSign: 1 | -1 = worldForward.z >= 0 ? 1 : -1;
  const worldUp = new THREE.Vector3(0, 1, 0);
  const worldLeft = new THREE.Vector3().crossVectors(worldUp, worldForward).normalize();

  const basisMat = new THREE.Matrix4().makeBasis(worldLeft, worldUp, worldForward);
  const canonicalWorldQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);
  const canonicalWorldQuatInv = canonicalWorldQuat.clone().invert();

  const headMount = buildBoneMountTransform(headBone, canonicalWorldQuat);
  const chestMount = buildBoneMountTransform(upperChestBone, canonicalWorldQuat);
  const hipsMount = buildBoneMountTransform(hipsBone, canonicalWorldQuat);

  // Measure posed mesh vertices in world space
  const headBoxWorld = new THREE.Box3();
  const torsoChestBox = new THREE.Box3();
  const waistBox = new THREE.Box3();
  const hipsBox = new THREE.Box3();
  const neckBox = new THREE.Box3();
  let crownHairMaxY = headPos.y + 0.14;

  const waistTargetY = THREE.MathUtils.lerp(hipsPos.y, spinePos.y, 0.72);
  let shoulderHalfW = 0.17;
  if (leftShoulderBone && rightShoulderBone) {
    leftShoulderBone.getWorldPosition(_vA);
    rightShoulderBone.getWorldPosition(_vB);
    const dist = Math.hypot(_vA.x - _vB.x, _vA.z - _vB.z);
    if (dist > 0.14 && dist < 0.65) {
      shoulderHalfW = dist * 0.5;
    }
  }

  let footY = 0.04;
  if (leftFootBone && rightFootBone) {
    leftFootBone.getWorldPosition(_vA);
    rightFootBone.getWorldPosition(_vB);
    footY = Math.min(_vA.y, _vB.y);
  }

  const worldPt = new THREE.Vector3();
  const torsoXLimit = Math.max(shoulderHalfW * 0.96, 0.165);

  vrm.scene.traverse((obj) => {
    if (obj.userData?.isBishoOutfitPiece) return;
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const posAttr = mesh.geometry?.attributes?.position;
    if (!posAttr) return;

    const isHairMesh = HAIR_OR_ACCE_EXCLUDE_REGEX.test(mesh.name || '');
    const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
    const skinned = mesh as THREE.SkinnedMesh;
    const count = posAttr.count;
    const step = Math.max(1, Math.floor(count / 4500));

    for (let i = 0; i < count; i += step) {
      worldPt.fromBufferAttribute(posAttr, i);
      if (isSkinned) {
        skinned.applyBoneTransform(i, worldPt);
      }
      worldPt.applyMatrix4(mesh.matrixWorld);

      const dxHead = Math.hypot(worldPt.x - headPos.x, worldPt.z - headPos.z);

      // Crown hair height check (tight radius around top of head to avoid ponytail spikes)
      if (worldPt.y > headPos.y && dxHead < 0.075 && worldPt.y < headPos.y + 0.34) {
        if (worldPt.y > crownHairMaxY) {
          crownHairMaxY = worldPt.y;
        }
      }

      if (isHairMesh) continue;

      // Head / skull box
      if (worldPt.y >= neckPos.y - 0.01 && dxHead < 0.16) {
        headBoxWorld.expandByPoint(worldPt);
      }

      // Neck box
      if (Math.abs(worldPt.y - neckPos.y) <= 0.032 && dxHead < 0.075) {
        neckBox.expandByPoint(worldPt);
      }

      // Chest / upper torso box (restrict X to shoulder core so arms don't inflate width)
      const dxTorso = Math.abs(worldPt.x - chestPos.x);
      if (
        worldPt.y >= chestPos.y - 0.08 &&
        worldPt.y <= neckPos.y - 0.01 &&
        dxTorso < torsoXLimit
      ) {
        torsoChestBox.expandByPoint(worldPt);
      }

      // Waist box
      if (Math.abs(worldPt.y - waistTargetY) <= 0.045 && dxTorso < torsoXLimit * 0.92) {
        waistBox.expandByPoint(worldPt);
      }

      // Hips box
      if (
        worldPt.y >= hipsPos.y - 0.14 &&
        worldPt.y <= hipsPos.y + 0.06 &&
        dxTorso < torsoXLimit * 1.15
      ) {
        hipsBox.expandByPoint(worldPt);
      }
    }
  });

  // Convert head Box3 into headMount local space
  const headBoxLocal = new THREE.Box3();
  if (!headBoxWorld.isEmpty() && headMount) {
    const corners = [
      new THREE.Vector3(headBoxWorld.min.x, headBoxWorld.min.y, headBoxWorld.min.z),
      new THREE.Vector3(headBoxWorld.max.x, headBoxWorld.min.y, headBoxWorld.min.z),
      new THREE.Vector3(headBoxWorld.min.x, headBoxWorld.max.y, headBoxWorld.min.z),
      new THREE.Vector3(headBoxWorld.max.x, headBoxWorld.max.y, headBoxWorld.min.z),
      new THREE.Vector3(headBoxWorld.min.x, headBoxWorld.min.y, headBoxWorld.max.z),
      new THREE.Vector3(headBoxWorld.max.x, headBoxWorld.min.y, headBoxWorld.max.z),
      new THREE.Vector3(headBoxWorld.min.x, headBoxWorld.max.y, headBoxWorld.max.z),
      new THREE.Vector3(headBoxWorld.max.x, headBoxWorld.max.y, headBoxWorld.max.z),
    ];
    for (const c of corners) {
      headBoxLocal.expandByPoint(
        worldPointToMountLocal(c, headMount, canonicalWorldQuatInv)
      );
    }
  } else {
    headBoxLocal.set(
      new THREE.Vector3(-0.088, -0.04, -0.095),
      new THREE.Vector3(0.088, 0.175, 0.095)
    );
  }

  const crownHairMaxYLocal = headMount
    ? crownHairMaxY - headMount.worldPos.y
    : headBoxLocal.max.y + 0.015;

  // Eye center & distance in headMount local space
  let eyeCenterLocal = new THREE.Vector3(
    0,
    (headBoxLocal.min.y + headBoxLocal.max.y) * 0.44,
    headBoxLocal.max.z * 0.78
  );
  let eyeDist = 0.068;
  let eyeFrontZLocal = headBoxLocal.max.z * 0.84;

  if (hasEyeBones && headMount) {
    const lLocal = worldPointToMountLocal(leftEyePos, headMount, canonicalWorldQuatInv);
    const rLocal = worldPointToMountLocal(rightEyePos, headMount, canonicalWorldQuatInv);
    eyeCenterLocal = lLocal.clone().add(rLocal).multiplyScalar(0.5);
    const rawDist = lLocal.distanceTo(rLocal);
    if (rawDist > 0.038 && rawDist < 0.12) {
      eyeDist = rawDist;
    }
    eyeFrontZLocal = Math.max(lLocal.z, rLocal.z, headBoxLocal.max.z * 0.78);
  }

  // Neck metrics in chestMount local space
  const neckOffsetFromChest = chestMount
    ? worldPointToMountLocal(neckPos, chestMount, canonicalWorldQuatInv)
    : new THREE.Vector3(0, 0.15, 0);
  let neckRadius = 0.048;
  if (!neckBox.isEmpty()) {
    const nSize = neckBox.getSize(new THREE.Vector3());
    neckRadius = THREE.MathUtils.clamp(Math.max(nSize.x, nSize.z) * 0.5, 0.042, 0.068);
  }

  // Chest front/back Z in chestMount local space
  let chestFrontZ = 0.095;
  let chestBackZ = -0.085;
  if (!torsoChestBox.isEmpty() && chestMount) {
    const minL = worldPointToMountLocal(torsoChestBox.min, chestMount, canonicalWorldQuatInv);
    const maxL = worldPointToMountLocal(torsoChestBox.max, chestMount, canonicalWorldQuatInv);
    chestFrontZ = THREE.MathUtils.clamp(Math.max(minL.z, maxL.z), 0.065, 0.15);
    chestBackZ = THREE.MathUtils.clamp(Math.min(minL.z, maxL.z), -0.15, -0.055);
  }

  // Waist metrics in hipsMount local space
  const waistOffsetFromHips = hipsMount
    ? worldPointToMountLocal(
        new THREE.Vector3(hipsPos.x, waistTargetY, hipsPos.z),
        hipsMount,
        canonicalWorldQuatInv
      )
    : new THREE.Vector3(0, 0.095, 0);

  let waistRx = 0.105;
  let waistRz = 0.085;
  if (!waistBox.isEmpty()) {
    const wSize = waistBox.getSize(new THREE.Vector3());
    waistRx = THREE.MathUtils.clamp(wSize.x * 0.5, 0.085, 0.16);
    waistRz = THREE.MathUtils.clamp(wSize.z * 0.5, 0.068, 0.14);
  }

  // Hip metrics in hipsMount local space (for pleated overskirt clearance)
  let hipRx = 0.135;
  let hipRz = 0.105;
  if (!hipsBox.isEmpty()) {
    const hSize = hipsBox.getSize(new THREE.Vector3());
    hipRx = THREE.MathUtils.clamp(hSize.x * 0.5, 0.11, 0.21);
    hipRz = THREE.MathUtils.clamp(hSize.z * 0.5, 0.088, 0.18);
  }

  const dropToAnkle = Math.max(hipsPos.y - footY, 0.62);
  const overskirtLength = THREE.MathUtils.clamp(dropToAnkle * 0.86, 0.54, 0.76);
  const capeLength = THREE.MathUtils.clamp(chestPos.y - footY - 0.14, 0.72, 1.06);

  return {
    faceForwardSign,
    canonicalWorldQuat,
    mounts: {
      head: headMount,
      upperChest: chestMount,
      hips: hipsMount,
    },
    headBoxLocal,
    crownHairMaxYLocal,
    eyeCenterLocal,
    eyeDist,
    eyeFrontZLocal,
    neckOffsetFromChest,
    neckRadius,
    shoulderHalfW,
    chestFrontZ,
    chestBackZ,
    waistOffsetFromHips,
    waistRx,
    waistRz,
    hipRx,
    hipRz,
    capeLength,
    overskirtLength,
  };
}

function createFabricMaterial(
  colorHex: string,
  finish: OutfitFinishId,
  darkenFactor = 1.0
): THREE.MeshStandardMaterial {
  const baseColor = new THREE.Color(colorHex);
  if (darkenFactor !== 1.0) {
    baseColor.multiplyScalar(darkenFactor);
  }

  let roughness = 0.58;
  let metalness = 0.04;
  if (finish === 'silk') {
    roughness = 0.3;
    metalness = 0.08;
  } else if (finish === 'velvet') {
    roughness = 0.88;
    metalness = 0.0;
  } else if (finish === 'pearl') {
    roughness = 0.34;
    metalness = 0.12;
    baseColor.lerp(new THREE.Color('#FFFFFF'), 0.08);
  }

  return new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness,
    metalness,
    side: THREE.DoubleSide,
  });
}

function createTrimAccentMaterial(colorHex: string): THREE.MeshStandardMaterial {
  const c = new THREE.Color(colorHex);
  const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
  // Warm champagne gold on dark fabrics, soft antique bronze/rose gold on light fabrics
  const metalColor = lum < 0.45 ? 0xd8b878 : 0x9b7a48;
  return new THREE.MeshStandardMaterial({
    color: metalColor,
    roughness: 0.24,
    metalness: 0.84,
    side: THREE.DoubleSide,
  });
}

function tagOutfitPieceRoot(
  root: THREE.Object3D,
  pieceId: OutfitPiece3DId,
  mount: BoneMountTransform
): THREE.Group {
  const holder = new THREE.Group();
  holder.name = 'bisho-outfit-piece';
  holder.userData.isBishoOutfitPiece = true;
  holder.userData.bishoPieceId = pieceId;
  holder.quaternion.copy(mount.mountQuat);
  holder.scale.copy(mount.mountInvScale);
  holder.add(root);
  mount.bone.add(holder);
  return holder;
}

/**
 * 1. كاب ملكي خلفي (Royal Back Shoulder Cloak)
 */
function buildRoyalCapePiece(
  m: VrmBodyMetrics,
  colorHex: string,
  finish: OutfitFinishId
): AnimatedOutfitPieceHandle | null {
  const mount = m.mounts.upperChest;
  if (!mount) return null;

  const capeRoot = new THREE.Group();
  const fabricMat = createFabricMaterial(colorHex, finish);
  const liningMat = createFabricMaterial(colorHex, 'silk', 0.72);
  const metalMat = createTrimAccentMaterial(colorHex);

  const collarY = m.neckOffsetFromChest.y - 0.025;
  const shoulderW = Math.max(m.shoulderHalfW * 1.18, 0.21);
  const hemW = shoulderW * 1.68;
  const cloakLen = m.capeLength;
  const backClearZ = Math.min(m.chestBackZ - 0.032, -0.115);

  // Draped multi-ring back cloak geometry (theta: 108° -> 252°, where PI = straight back -Z)
  const uSegs = 36;
  const vSegs = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const thetaStart = THREE.MathUtils.degToRad(108);
  const thetaEnd = THREE.MathUtils.degToRad(252);

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs; // 0 = collar, 1 = hem
    const easeOut = Math.pow(v, 0.82);
    const rx = THREE.MathUtils.lerp(shoulderW, hemW, easeOut);
    const rzBack = THREE.MathUtils.lerp(Math.abs(backClearZ), Math.abs(backClearZ) + 0.14, v);
    const rzFrontShoulder = THREE.MathUtils.lerp(m.neckRadius * 1.28, 0.08, v);
    const y = collarY - v * cloakLen;

    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const theta = THREE.MathUtils.lerp(thetaStart, thetaEnd, u);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // <= -0.31 at ends, -1 at center back

      // Pleat ripple widens smoothly toward hem
      const edgeFade = Math.sin(u * Math.PI);
      const pleat = Math.sin(u * Math.PI * 9) * 0.016 * v * edgeFade;

      const x = sinT * (rx + pleat * 0.45);
      // Use back ellipse curve so sides clear shoulders cleanly and sweep behind torso
      const baseZ = cosT < 0 ? cosT * rzBack : cosT * rzFrontShoulder;
      const z = baseZ - pleat - v * 0.045;
      const hemCurveY = y - Math.sin(u * Math.PI) * 0.025 * v;

      positions.push(x, hemCurveY, z);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * (uSegs + 1) + iu;
      const b = a + 1;
      const c = a + (uSegs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const cloakGeo = new THREE.BufferGeometry();
  cloakGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  cloakGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  cloakGeo.setIndex(indices);
  cloakGeo.computeVertexNormals();

  const swayPivot = new THREE.Group();
  swayPivot.position.set(0, collarY, 0);

  const cloakMesh = new THREE.Mesh(cloakGeo, fabricMat);
  cloakMesh.position.set(0, -collarY, 0);
  swayPivot.add(cloakMesh);

  // Structured rolled mantle collar framing the shoulders
  const collarPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const ang = THREE.MathUtils.lerp(
      THREE.MathUtils.degToRad(58),
      THREE.MathUtils.degToRad(302),
      t
    );
    const cx = Math.sin(ang) * (m.neckRadius * 1.55 + 0.045 * Math.pow(Math.sin(t * Math.PI), 0.7));
    const cz =
      Math.cos(ang) * (ang > Math.PI * 0.5 && ang < Math.PI * 1.5 ? Math.abs(backClearZ) * 0.92 : m.chestFrontZ * 0.85);
    const cy = -0.005 + (Math.cos(ang) > 0 ? -0.022 : 0.012);
    collarPoints.push(new THREE.Vector3(cx, cy, cz));
  }
  const collarCurve = new THREE.CatmullRomCurve3(collarPoints);
  const collarGeo = new THREE.TubeGeometry(collarCurve, 32, 0.014, 10, false);
  const collarMesh = new THREE.Mesh(collarGeo, liningMat);
  swayPivot.add(collarMesh);

  capeRoot.add(swayPivot);

  // Front twin metallic clasps + slender curved chest chain anchoring the cape in front view
  const claspX = m.neckRadius * 1.22;
  const claspY = collarY - 0.028;
  const claspZ = m.chestFrontZ + 0.016;
  const claspGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.005, 14);
  claspGeo.rotateX(Math.PI / 2);

  const leftClasp = new THREE.Mesh(claspGeo, metalMat);
  leftClasp.position.set(claspX, claspY, claspZ);
  capeRoot.add(leftClasp);

  const rightClasp = new THREE.Mesh(claspGeo.clone(), metalMat);
  rightClasp.position.set(-claspX, claspY, claspZ);
  capeRoot.add(rightClasp);

  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(claspX, claspY, claspZ),
    new THREE.Vector3(claspX * 0.45, claspY - 0.018, claspZ + 0.012),
    new THREE.Vector3(0, claspY - 0.025, claspZ + 0.015),
    new THREE.Vector3(-claspX * 0.45, claspY - 0.018, claspZ + 0.012),
    new THREE.Vector3(-claspX, claspY, claspZ),
  ]);
  const chainGeo = new THREE.TubeGeometry(chainCurve, 20, 0.0022, 6, false);
  const chainMesh = new THREE.Mesh(chainGeo, metalMat);
  capeRoot.add(chainMesh);

  tagOutfitPieceRoot(capeRoot, 'cape', mount);

  return {
    group: swayPivot,
    role: 'cape',
    baseRotX: swayPivot.rotation.x,
    baseRotZ: swayPivot.rotation.z,
  };
}

/**
 * 2. تنورة سهرة طويلة (Pleated A-Line Long Evening Overskirt)
 */
function buildEveningOverskirtPiece(
  m: VrmBodyMetrics,
  colorHex: string,
  finish: OutfitFinishId
): AnimatedOutfitPieceHandle | null {
  const mount = m.mounts.hips;
  if (!mount) return null;

  const skirtRoot = new THREE.Group();
  const fabricMat = createFabricMaterial(colorHex, finish);
  const trimMat = createFabricMaterial(colorHex, 'silk', 0.8);
  const metalMat = createTrimAccentMaterial(colorHex);

  const waistY = m.waistOffsetFromHips.y + 0.01;
  // +14% outer clearance over existing shorts/skirts/thighs
  const topRx = Math.max(m.waistRx * 1.15, m.hipRx * 0.94);
  const topRz = Math.max(m.waistRz * 1.16, m.hipRz * 0.95);
  const hipFlareRx = m.hipRx * 1.18;
  const hipFlareRz = m.hipRz * 1.2;
  const hemRx = m.hipRx * 1.92;
  const hemRz = m.hipRz * 1.88;
  const skirtLen = m.overskirtLength;

  const radialSegs = 60;
  const vSegs = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    // Smooth waist -> hip -> flowing A-line flare curve
    const hipCurve = Math.sin(Math.min(v * 2.2, 1) * (Math.PI * 0.5));
    const lowerCurve = Math.pow(v, 1.12);
    const rx = THREE.MathUtils.lerp(topRx, hipFlareRx, hipCurve) + (hemRx - hipFlareRx) * lowerCurve;
    const rz = THREE.MathUtils.lerp(topRz, hipFlareRz, hipCurve) + (hemRz - hipFlareRz) * lowerCurve;
    const y = -v * skirtLen;

    for (let iu = 0; iu <= radialSegs; iu++) {
      const u = iu / radialSegs;
      const theta = u * Math.PI * 2;
      const pleatWave = Math.sin(theta * 14) * 0.015 * Math.pow(v, 0.9);
      const x = Math.sin(theta) * (rx + pleatWave);
      const z = Math.cos(theta) * (rz + pleatWave);
      const scallopY = y - Math.cos(theta * 7) * 0.008 * v;

      positions.push(x, scallopY, z);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < radialSegs; iu++) {
      const a = iv * (radialSegs + 1) + iu;
      const b = a + 1;
      const c = a + (radialSegs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  skirtGeo.setIndex(indices);
  skirtGeo.computeVertexNormals();

  const swayPivot = new THREE.Group();
  swayPivot.position.set(0, waistY, 0);

  const skirtMesh = new THREE.Mesh(skirtGeo, fabricMat);
  swayPivot.add(skirtMesh);

  // Satin structured waistband ring at top of overskirt
  const bandPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) {
    const th = (i / 40) * Math.PI * 2;
    bandPts.push(
      new THREE.Vector3(
        Math.sin(th) * (topRx + 0.004),
        0,
        Math.cos(th) * (topRz + 0.004)
      )
    );
  }
  const bandCurve = new THREE.CatmullRomCurve3(bandPts, true);
  const bandGeo = new THREE.TubeGeometry(bandCurve, 44, 0.011, 8, true);
  const bandMesh = new THREE.Mesh(bandGeo, trimMat);
  swayPivot.add(bandMesh);

  // Delicate metallic waist clasp gem at front center
  const gemGeo = new THREE.OctahedronGeometry(0.011, 0);
  const gemMesh = new THREE.Mesh(gemGeo, metalMat);
  gemMesh.position.set(0, 0, topRz + 0.013);
  gemMesh.scale.set(1.1, 0.9, 0.55);
  swayPivot.add(gemMesh);

  skirtRoot.add(swayPivot);
  tagOutfitPieceRoot(skirtRoot, 'overskirt', mount);

  return {
    group: swayPivot,
    role: 'overskirt',
    baseRotX: swayPivot.rotation.x,
    baseRotZ: swayPivot.rotation.z,
  };
}

/**
 * 3. وشاح شتوي أنيق (Cozy Wrapped Neck Scarf + Draped Front Tails)
 */
function buildWinterScarfPiece(
  m: VrmBodyMetrics,
  colorHex: string,
  finish: OutfitFinishId
): AnimatedOutfitPieceHandle | null {
  const mount = m.mounts.upperChest;
  if (!mount) return null;

  const scarfRoot = new THREE.Group();
  // Knit/velvet texture feel on scarf unless explicitly silk/pearl
  const effectiveFinish = finish === 'original' ? 'velvet' : finish;
  const fabricMat = createFabricMaterial(colorHex, effectiveFinish);
  const ribMat = createFabricMaterial(colorHex, effectiveFinish, 0.86);

  const neckY = m.neckOffsetFromChest.y;
  const neckZ = m.neckOffsetFromChest.z;
  const rWrap = m.neckRadius * 1.32;

  // Wrapped double-coil neck loop
  for (let ring = 0; ring < 2; ring++) {
    const pts: THREE.Vector3[] = [];
    const yOff = ring === 0 ? 0.008 : -0.014;
    const radScale = ring === 0 ? 1.0 : 1.07;
    for (let i = 0; i <= 32; i++) {
      const th = (i / 32) * Math.PI * 2;
      const x = Math.sin(th) * rWrap * radScale;
      const z = neckZ + Math.cos(th) * (rWrap * 1.08 * radScale);
      const y = neckY + yOff + Math.cos(th) * -0.008;
      pts.push(new THREE.Vector3(x, y, z));
    }
    const loopCurve = new THREE.CatmullRomCurve3(pts, true);
    const loopGeo = new THREE.TubeGeometry(loopCurve, 36, 0.022, 12, true);
    const loopMesh = new THREE.Mesh(loopGeo, ring === 0 ? fabricMat : ribMat);
    scarfRoot.add(loopMesh);
  }

  // Front scarf knot tucked cleanly above chest
  const frontZ = Math.max(m.chestFrontZ + 0.028, neckZ + rWrap + 0.018);
  const knotGeo = new THREE.SphereGeometry(0.026, 16, 12);
  knotGeo.scale(1.15, 0.9, 0.78);
  const knotMesh = new THREE.Mesh(knotGeo, fabricMat);
  knotMesh.position.set(0.012, neckY - 0.032, frontZ);
  scarfRoot.add(knotMesh);

  // Two asymmetric draped front scarf tails resting cleanly over front chest
  const tailsGroup = new THREE.Group();
  tailsGroup.position.set(0, neckY - 0.034, frontZ);

  const buildTail = (
    xOff: number,
    length: number,
    width: number,
    zExtra: number,
    tiltZ: number
  ) => {
    const shape = new THREE.Shape();
    shape.moveTo(-width * 0.42, 0);
    shape.lineTo(width * 0.42, 0);
    shape.lineTo(width * 0.56, -length);
    shape.lineTo(-width * 0.56, -length);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.009,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    const tailMesh = new THREE.Mesh(geo, fabricMat);
    tailMesh.position.set(xOff, 0, zExtra);
    tailMesh.rotation.z = tiltZ;
    // Slight forward drape angle so tail rests outside chest contour
    tailMesh.rotation.x = -0.06;
    tailsGroup.add(tailMesh);

    // Subtle fringed hem bar
    const fringeGeo = new THREE.BoxGeometry(width * 1.12, 0.014, 0.012);
    const fringeMesh = new THREE.Mesh(fringeGeo, ribMat);
    fringeMesh.position.set(
      xOff - Math.sin(tiltZ) * length,
      -Math.cos(tiltZ) * length - 0.006,
      zExtra + 0.004
    );
    fringeMesh.rotation.z = tiltZ;
    tailsGroup.add(fringeMesh);
  };

  buildTail(0.024, 0.22, 0.044, 0.004, 0.08);
  buildTail(-0.022, 0.165, 0.04, -0.004, -0.11);

  scarfRoot.add(tailsGroup);
  tagOutfitPieceRoot(scarfRoot, 'scarf', mount);

  return {
    group: tailsGroup,
    role: 'scarfTail',
    baseRotX: tailsGroup.rotation.x,
    baseRotZ: tailsGroup.rotation.z,
  };
}

/**
 * 4. حزام وفيونكة سهرة (Couture Waist Belt & Sculpted Bow)
 */
function buildWaistRibbonPiece(
  m: VrmBodyMetrics,
  colorHex: string,
  finish: OutfitFinishId
): void {
  const mount = m.mounts.hips;
  if (!mount) return;

  const ribbonRoot = new THREE.Group();
  const effectiveFinish = finish === 'original' ? 'silk' : finish;
  const fabricMat = createFabricMaterial(colorHex, effectiveFinish);
  const trimMat = createTrimAccentMaterial(colorHex);

  const waistY = m.waistOffsetFromHips.y + 0.012;
  const rx = m.waistRx * 1.09;
  const rz = m.waistRz * 1.1;

  // Contoured waist sash belt (custom elliptic band)
  const segs = 48;
  const beltH = 0.034;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= 2; iy++) {
    const t = iy / 2;
    const y = waistY + (t - 0.5) * beltH;
    const bulge = iy === 1 ? 1.02 : 1.0;
    for (let iu = 0; iu <= segs; iu++) {
      const u = iu / segs;
      const th = u * Math.PI * 2;
      positions.push(Math.sin(th) * rx * bulge, y, Math.cos(th) * rz * bulge);
      uvs.push(u, t);
    }
  }
  for (let iy = 0; iy < 2; iy++) {
    for (let iu = 0; iu < segs; iu++) {
      const a = iy * (segs + 1) + iu;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }
  const beltGeo = new THREE.BufferGeometry();
  beltGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  beltGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  beltGeo.setIndex(indices);
  beltGeo.computeVertexNormals();
  ribbonRoot.add(new THREE.Mesh(beltGeo, fabricMat));

  // Sculpted couture bow on front-right hip so it reads cleanly in 3/4 view & clears cape
  const bowAngle = 0.42;
  const bowGroup = new THREE.Group();
  bowGroup.position.set(
    Math.sin(bowAngle) * (rx + 0.008),
    waistY,
    Math.cos(bowAngle) * (rz + 0.012)
  );
  bowGroup.rotation.y = bowAngle;

  const makeBowLoop = (dir: 1 | -1) => {
    const loopShape = new THREE.Shape();
    loopShape.moveTo(0, 0);
    loopShape.bezierCurveTo(dir * 0.025, 0.026, dir * 0.068, 0.024, dir * 0.066, 0);
    loopShape.bezierCurveTo(dir * 0.068, -0.024, dir * 0.025, -0.026, 0, 0);
    const geo = new THREE.ExtrudeGeometry(loopShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    const mesh = new THREE.Mesh(geo, fabricMat);
    mesh.position.set(0, 0, -0.006);
    mesh.rotation.y = dir * -0.18;
    return mesh;
  };
  bowGroup.add(makeBowLoop(1));
  bowGroup.add(makeBowLoop(-1));

  // Central bow knot + metallic pearl brooch
  const knotGeo = new THREE.BoxGeometry(0.02, 0.028, 0.022);
  bowGroup.add(new THREE.Mesh(knotGeo, fabricMat));

  const claspGeo = new THREE.SphereGeometry(0.0075, 12, 10);
  const claspMesh = new THREE.Mesh(claspGeo, trimMat);
  claspMesh.position.set(0, 0, 0.012);
  bowGroup.add(claspMesh);

  // Two flowing ribbon sash tails hanging gracefully below the bow
  const makeRibbonTail = (dir: 1 | -1, len: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(dir * 0.018, 0);
    s.lineTo(dir * 0.036, -len);
    s.lineTo(dir * 0.012, -len + 0.014);
    s.lineTo(dir * 0.002, -len);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.005,
      bevelEnabled: true,
      bevelThickness: 0.0015,
      bevelSize: 0.0015,
      bevelSegments: 1,
    });
    const mesh = new THREE.Mesh(g, fabricMat);
    mesh.position.set(dir * 0.003, -0.008, 0.002);
    mesh.rotation.x = -0.12;
    mesh.rotation.z = dir * -0.12;
    return mesh;
  };
  bowGroup.add(makeRibbonTail(1, 0.145));
  bowGroup.add(makeRibbonTail(-1, 0.125));

  ribbonRoot.add(bowGroup);
  tagOutfitPieceRoot(ribbonRoot, 'waistRibbon', mount);
}

/**
 * 5. قبعة بيريه فرنسية (Parisian Beret sitting cleanly on measured headBox.max.y)
 */
function buildParisianBeretPiece(
  m: VrmBodyMetrics,
  colorHex: string,
  finish: OutfitFinishId
): void {
  const mount = m.mounts.head;
  if (!mount) return;

  const beretRoot = new THREE.Group();
  const effectiveFinish = finish === 'original' ? 'velvet' : finish;
  const fabricMat = createFabricMaterial(colorHex, effectiveFinish);
  const bandMat = createFabricMaterial(colorHex, 'silk', 0.55);

  const headRx = Math.max(m.headBoxLocal.getSize(new THREE.Vector3()).x * 0.5, 0.082);
  const bandR = headRx * 0.98;
  const outerR = headRx * 1.34;

  // Classic beret Lathe profile
  const profile = [
    new THREE.Vector2(bandR * 0.9, 0.0),
    new THREE.Vector2(bandR, 0.0),
    new THREE.Vector2(bandR * 1.03, 0.016),
    new THREE.Vector2(outerR * 0.94, 0.036),
    new THREE.Vector2(outerR, 0.056),
    new THREE.Vector2(outerR * 0.9, 0.076),
    new THREE.Vector2(outerR * 0.55, 0.088),
    new THREE.Vector2(outerR * 0.18, 0.084),
    new THREE.Vector2(0.0, 0.082),
  ];
  const domeGeo = new THREE.LatheGeometry(profile, 36);
  const domeMesh = new THREE.Mesh(domeGeo, fabricMat);
  beretRoot.add(domeMesh);

  // Contrasting base band trim
  const trimGeo = new THREE.TorusGeometry(bandR, 0.005, 10, 32);
  trimGeo.rotateX(Math.PI / 2);
  const trimMesh = new THREE.Mesh(trimGeo, bandMat);
  trimMesh.position.y = 0.004;
  beretRoot.add(trimMesh);

  // Iconic Parisian stem at crown apex
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.081, 0),
    new THREE.Vector3(0.002, 0.095, -0.002),
    new THREE.Vector3(0.005, 0.102, -0.005),
  ]);
  const stemGeo = new THREE.TubeGeometry(stemCurve, 8, 0.0032, 8, false);
  const stemMesh = new THREE.Mesh(stemGeo, bandMat);
  beretRoot.add(stemMesh);

  // Seat cleanly above headBox.max.y & crown hair, tilted slightly back off forehead
  const crownY = Math.max(m.headBoxLocal.max.y - 0.01, m.crownHairMaxYLocal - 0.022);
  beretRoot.position.set(0.012, crownY, -0.018);
  beretRoot.rotation.set(-0.16, 0, -0.22);

  tagOutfitPieceRoot(beretRoot, 'beret', mount);
}

/**
 * 6. نظارات كلاسيكية (Slender Metallic Anime Frames aligned to leftEye & rightEye)
 */
function buildClassicGlassesPiece(
  m: VrmBodyMetrics,
  colorHex: string
): void {
  const mount = m.mounts.head;
  if (!mount) return;

  const glassesRoot = new THREE.Group();
  const c = new THREE.Color(colorHex);
  const lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
  const frameMat = new THREE.MeshStandardMaterial({
    color: lum > 0.72 ? 0xd8c398 : c,
    metalness: 0.86,
    roughness: 0.2,
    side: THREE.DoubleSide,
  });
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f8ff,
    roughness: 0.06,
    metalness: 0.05,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const eyeSpacing = m.eyeDist;
  const halfSpan = eyeSpacing * 0.5;
  const lensR = THREE.MathUtils.clamp(eyeSpacing * 0.34, 0.017, 0.028);
  const wireR = 0.0021;

  // Center frames directly in front of measured eyes (with lash/nose clearance)
  const frameX = m.eyeCenterLocal.x;
  const frameY = m.eyeCenterLocal.y - 0.002;
  const frameZ = m.eyeFrontZLocal + 0.019;
  glassesRoot.position.set(frameX, frameY, frameZ);

  // Left & Right oval-round frames + translucent lenses
  const rimGeo = new THREE.TorusGeometry(lensR, wireR, 12, 32);
  const lensGeo = new THREE.CircleGeometry(lensR * 0.96, 28);

  for (const dir of [-1, 1] as const) {
    const rim = new THREE.Mesh(rimGeo, frameMat);
    rim.position.set(dir * halfSpan, 0, 0);
    rim.scale.set(1.06, 0.88, 1);
    glassesRoot.add(rim);

    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(dir * halfSpan, 0, -0.0005);
    lens.scale.set(1.06, 0.88, 1);
    glassesRoot.add(lens);

    // Subtle cat-eye corner lug + slender temple arm extending behind ears
    const templeStart = dir * (halfSpan + lensR * 1.04);
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(templeStart, lensR * 0.25, 0),
      new THREE.Vector3(dir * Math.max(halfSpan + lensR * 1.24, 0.066), lensR * 0.24, -0.035),
      new THREE.Vector3(dir * Math.max(halfSpan + lensR * 1.24, 0.066), lensR * 0.12, -0.095),
      new THREE.Vector3(dir * Math.max(halfSpan + lensR * 1.2, 0.064), -0.012, -0.118),
    ]);
    const armGeo = new THREE.TubeGeometry(armCurve, 16, wireR * 0.85, 8, false);
    glassesRoot.add(new THREE.Mesh(armGeo, frameMat));
  }

  // Delicate arched nose bridge connecting the two rims
  const innerGap = Math.max(halfSpan - lensR * 1.02, 0.004);
  const bridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-innerGap, 0.002, 0),
    new THREE.Vector3(0, 0.006, 0.003),
    new THREE.Vector3(innerGap, 0.002, 0),
  ]);
  const bridgeGeo = new THREE.TubeGeometry(bridgeCurve, 10, wireR * 0.95, 8, false);
  glassesRoot.add(new THREE.Mesh(bridgeGeo, frameMat));

  tagOutfitPieceRoot(glassesRoot, 'glasses', mount);
}

/**
 * Safely detaches and disposes all `'bisho-outfit-piece'` nodes & GPU buffers
 * so toggling pieces repeatedly causes ZERO stacking and ZERO memory leaks.
 */
export function removeAndDisposeOutfitPieces3D(vrm: VRM | null): void {
  if (!vrm) return;
  const toRemove: THREE.Object3D[] = [];

  const scanNode = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      if (obj.name === 'bisho-outfit-piece' || obj.userData?.isBishoOutfitPiece) {
        toRemove.push(obj);
      }
    });
  };

  scanNode(vrm.scene);
  if (vrm.humanoid?.normalizedHumanBonesRoot) {
    scanNode(vrm.humanoid.normalizedHumanBonesRoot);
  }

  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();

  for (const node of toRemove) {
    node.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      }
    });
    node.parent?.remove(node);
  }
}

/**
 * Rebuilds all active 3D clothing layers & accessories onto the VRM humanoid bones.
 */
export function buildAndAttachOutfitPieces3D(
  vrm: VRM | null,
  metrics: VrmBodyMetrics | null,
  pieceIds: OutfitPiece3DId[],
  pieceColorHex: string,
  finish: OutfitFinishId
): AnimatedOutfitPieceHandle[] {
  if (!vrm || !metrics) return [];

  removeAndDisposeOutfitPieces3D(vrm);

  if (!Array.isArray(pieceIds) || pieceIds.length === 0) {
    return [];
  }

  const color = /^#[0-9a-fA-F]{6}$/.test(pieceColorHex) ? pieceColorHex : '#1A1B22';
  const uniqueIds = Array.from(new Set(pieceIds));
  const animatedHandles: AnimatedOutfitPieceHandle[] = [];

  for (const id of uniqueIds) {
    if (id === 'cape') {
      const h = buildRoyalCapePiece(metrics, color, finish);
      if (h) animatedHandles.push(h);
    } else if (id === 'overskirt') {
      const h = buildEveningOverskirtPiece(metrics, color, finish);
      if (h) animatedHandles.push(h);
    } else if (id === 'scarf') {
      const h = buildWinterScarfPiece(metrics, color, finish);
      if (h) animatedHandles.push(h);
    } else if (id === 'waistRibbon') {
      buildWaistRibbonPiece(metrics, color, finish);
    } else if (id === 'beret') {
      buildParisianBeretPiece(metrics, color, finish);
    } else if (id === 'glasses') {
      buildClassicGlassesPiece(metrics, color);
    }
  }

  return animatedHandles;
}

/**
 * Updates subtle organic idle sway on draped cape, overskirt, and scarf tails.
 */
export function updateOutfitPiecesSway(
  handles: AnimatedOutfitPieceHandle[],
  elapsed: number
): void {
  if (handles.length === 0) return;
  for (const h of handles) {
    if (h.role === 'cape') {
      h.group.rotation.x = h.baseRotX + 0.02 + Math.sin(elapsed * 1.35) * 0.018;
      h.group.rotation.z = h.baseRotZ + Math.sin(elapsed * 0.72) * 0.012;
    } else if (h.role === 'overskirt') {
      h.group.rotation.z = h.baseRotZ + Math.sin(elapsed * 0.65 - 0.5) * 0.012;
      h.group.rotation.x = h.baseRotX + Math.sin(elapsed * 1.45 - 0.4) * 0.008;
    } else if (h.role === 'scarfTail') {
      h.group.rotation.x = h.baseRotX - 0.015 + Math.sin(elapsed * 1.45 + 0.3) * 0.014;
      h.group.rotation.z = h.baseRotZ + Math.sin(elapsed * 0.65 + 0.2) * 0.008;
    }
  }
}
