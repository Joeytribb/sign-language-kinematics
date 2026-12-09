/**
 * SAMMY Real-Time Verlet Cloth Sundress & Linen Material Engine
 * Replaces the sci-fi bodysuit look on ReadyPlayerMe avatars with a sunlit
 * woven linen bodice + pleated A-line sundress skirt simulated in world space
 * with structural/shear/bend springs, studio breeze, and hip/thigh collisions.
 */
import * as THREE from 'three';

function createSundressTextures() {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  // Rich baked-terracotta / clay-rust woven linen base (high contrast against porcelain skin)
  ctx.fillStyle = '#993d27';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven linen warp & weft slub threads
  for (let i = 0; i < size; i += 3) {
    ctx.fillStyle = i % 6 === 0 ? 'rgba(255, 232, 212, 0.08)' : 'rgba(48, 16, 10, 0.09)';
    ctx.fillRect(i, 0, 1, size);
    ctx.fillRect(0, i, size, 1);
  }

  // Delicate cream-linen botanical micro-floral motif
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const cx = (col + (row % 2) * 0.5) * (size / 12);
      const cy = (row + 0.5) * (size / 12);
      ctx.fillStyle = 'rgba(246, 232, 214, 0.62)';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 4.4, cy - 3.0, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(92, 32, 20, 0.38)';
      ctx.beginPath();
      ctx.arc(cx, cy, 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Woven waistband shadow & cream piping along bottom hem
  ctx.fillStyle = 'rgba(78, 26, 16, 0.34)';
  ctx.fillRect(0, 0, size, 16);
  ctx.fillStyle = 'rgba(246, 234, 218, 0.78)';
  ctx.fillRect(0, size - 22, size, 8);
  ctx.fillStyle = 'rgba(95, 34, 20, 0.45)';
  ctx.fillRect(0, size - 26, size, 2);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;

  // Bodice texture (same rich terracotta linen without hem piping or waist band)
  const topCanvas = document.createElement('canvas');
  topCanvas.width = size;
  topCanvas.height = size;
  const tctx = topCanvas.getContext('2d');
  tctx.drawImage(colorCanvas, 0, 0);
  tctx.fillStyle = '#993d27';
  tctx.fillRect(0, 0, size, 24);
  tctx.fillRect(0, size - 32, size, 32);
  const bodiceMap = new THREE.CanvasTexture(topCanvas);
  bodiceMap.wrapS = THREE.RepeatWrapping;
  bodiceMap.wrapT = THREE.RepeatWrapping;
  bodiceMap.repeat.set(2, 2);
  bodiceMap.colorSpace = THREE.SRGBColorSpace;

  // Bump weave canvas
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 2) {
    bctx.fillStyle = i % 4 === 0 ? '#989898' : '#6a6a6a';
    bctx.fillRect(i, 0, 1, 256);
    bctx.fillRect(0, i, 256, 1);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 4);

  return { map, bodiceMap, bumpMap };
}

export class SammyClothDress {
  constructor(avatarRoot, scene) {
    this.avatarRoot = avatarRoot;
    this.scene = scene;
    this.cols = 36;
    this.rows = 12;
    this.totalTime = 0;
    this._clayMode = false;
    this._initialized = false;

    this.hips = avatarRoot.getObjectByName('Hips');
    this.spine = avatarRoot.getObjectByName('Spine') || this.hips;
    this.lUpLeg = avatarRoot.getObjectByName('LeftUpLeg');
    this.lLeg = avatarRoot.getObjectByName('LeftLeg');
    this.rUpLeg = avatarRoot.getObjectByName('RightUpLeg');
    this.rLeg = avatarRoot.getObjectByName('RightLeg');
    this.lHand = avatarRoot.getObjectByName('LeftHand');
    this.rHand = avatarRoot.getObjectByName('RightHand');

    const { map, bodiceMap, bumpMap } = createSundressTextures();
    this.skirtMat = new THREE.MeshPhysicalMaterial({
      map,
      bumpMap,
      bumpScale: 0.0045,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.28,
      sheenColor: new THREE.Color('#f4ccb2'),
      sheenRoughness: 0.78,
      side: THREE.DoubleSide,
    });
    this.bodiceMat = new THREE.MeshPhysicalMaterial({
      map: bodiceMap,
      bumpMap,
      bumpScale: 0.004,
      roughness: 0.87,
      metalness: 0.0,
      sheen: 0.24,
      sheenColor: new THREE.Color('#f4ccb2'),
      sheenRoughness: 0.78,
    });
    this.clayMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ded8cf'),
      roughness: 0.58,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    this.particles = []; // { cur, prev, pinned, pinLocalHips }
    this.constraints = []; // { a, b, rest, stiffness }
    this.mesh = null;
    this._waistBand = null;

    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpC = new THREE.Vector3();
    this._tmpD = new THREE.Vector3();
    this._colliders = [];
  }

  /** Must be called once after avatarRoot has been scaled & posed at resting standing pose */
  init() {
    if (!this.hips || this._initialized) return;
    this.avatarRoot.updateMatrixWorld(true);

    const hipsPos = new THREE.Vector3();
    const spinePos = new THREE.Vector3();
    this.hips.getWorldPosition(hipsPos);
    this.spine.getWorldPosition(spinePos);

    // Natural-high waist seam overlapping cleanly over Wolf3D_Outfit_Top & above Outfit_Bottom
    const waistY = spinePos.y + 0.058;
    const skirtLen = 0.59;
    const waistCx = spinePos.x;
    const waistCz = spinePos.z + 0.012;

    const geo = new THREE.BufferGeometry();
    const nCols = this.cols + 1; // extra UV seam column sharing positions with col 0
    const nVerts = nCols * this.rows;
    const positions = new Float32Array(nVerts * 3);
    const uvs = new Float32Array(nVerts * 2);

    this.particles = [];
    for (let r = 0; r < this.rows; r++) {
      const vFrac = r / (this.rows - 1);
      // Fitted waist contour (hug X sides flush at r=0) flaring smoothly into A-line knife pleats
      const rx = THREE.MathUtils.lerp(0.112, 0.305, Math.pow(vFrac, 0.80));
      const rz = THREE.MathUtils.lerp(0.106, 0.265, Math.pow(vFrac, 0.84));
      const y = waistY - vFrac * skirtLen;
      const cz = waistCz + vFrac * 0.014;

      for (let c = 0; c < this.cols; c++) {
        const theta = (c / this.cols) * Math.PI * 2;
        const pleat = Math.sin(theta * 12) * 0.015 * Math.pow(vFrac, 1.15);
        const wx = waistCx + (rx + pleat) * Math.cos(theta);
        const wz = cz + (rz + pleat) * Math.sin(theta);

        const worldPt = new THREE.Vector3(wx, y, wz);
        const pinned = r <= 1;
        // Pin waist ring r=0 to Spine so torso twists never open a seam; r=1 to Hips
        const pinBone = r === 0 ? this.spine : this.hips;
        const pinLocal = pinned ? pinBone.worldToLocal(worldPt.clone()) : null;

        this.particles.push({
          cur: worldPt.clone(),
          prev: worldPt.clone(),
          pinned,
          pinBone,
          pinLocal,
        });
      }
    }

    // Build triangles wrapping seam col 0..cols
    const indices = [];
    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < this.cols; c++) {
        const a = r * nCols + c;
        const b = r * nCols + (c + 1);
        const d = (r + 1) * nCols + c;
        const e = (r + 1) * nCols + (c + 1);
        indices.push(a, d, b);
        indices.push(b, d, e);
      }
    }
    for (let r = 0; r < this.rows; r++) {
      const v = 1.0 - r / (this.rows - 1);
      for (let c = 0; c < nCols; c++) {
        const idx = r * nCols + c;
        uvs[idx * 2] = c / this.cols;
        uvs[idx * 2 + 1] = v;
      }
    }

    geo.setIndex(indices);
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    this.mesh = new THREE.Mesh(geo, this._clayMode ? this.clayMat : this.skirtMat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);

    // Build structural + shear + bend springs over particle grid
    const pIdx = (r, c) => r * this.cols + ((c + this.cols) % this.cols);
    const addSpring = (iA, iB, stiffness) => {
      const rest = this.particles[iA].cur.distanceTo(this.particles[iB].cur);
      this.constraints.push({ a: iA, b: iB, rest, stiffness });
    };

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const me = pIdx(r, c);
        // Ring structural
        addSpring(me, pIdx(r, c + 1), 0.78);
        // Ring bend (keeps pleated A-line bell shape)
        addSpring(me, pIdx(r, c + 2), 0.42);
        if (r + 1 < this.rows) {
          // Vertical structural
          addSpring(me, pIdx(r + 1, c), 0.96);
          // Diagonal shear
          addSpring(me, pIdx(r + 1, c + 1), 0.55);
          addSpring(me, pIdx(r + 1, c - 1), 0.55);
        }
        if (r + 2 < this.rows) {
          // Vertical bend
          addSpring(me, pIdx(r + 2, c), 0.50);
        }
      }
    }

    this._syncGeometry();
    this._initialized = true;
  }

  setClayMode(enabled) {
    this._clayMode = !!enabled;
    if (this.mesh) {
      this.mesh.material = this._clayMode ? this.clayMat : this.skirtMat;
    }
  }

  _updateColliders() {
    this._colliders.length = 0;
    const addBoneCapsule = (bStart, bEnd, r0, r1) => {
      if (!bStart || !bEnd) return;
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      bStart.getWorldPosition(p0);
      bEnd.getWorldPosition(p1);
      for (const f of [0.0, 0.35, 0.7, 1.0]) {
        const center = p0.clone().lerp(p1, f);
        this._colliders.push({ c: center, r: THREE.MathUtils.lerp(r0, r1, f) });
      }
    };

    if (this.hips) {
      const hp = new THREE.Vector3();
      this.hips.getWorldPosition(hp);
      this._colliders.push({ c: hp.clone().add(new THREE.Vector3(0, 0.02, 0.015)), r: 0.145 });
      this._colliders.push({ c: hp.clone().add(new THREE.Vector3(0, -0.07, 0.015)), r: 0.168 });
    }
    addBoneCapsule(this.lUpLeg, this.lLeg, 0.124, 0.082);
    addBoneCapsule(this.rUpLeg, this.rLeg, 0.124, 0.082);
  }

  resetToPose() {
    if (!this._initialized) return;
    this.avatarRoot.updateMatrixWorld(true);
    // Reset cloth gently below waist if sequence jumps discontinuously
    for (const p of this.particles) {
      if (p.pinned && p.pinBone && p.pinLocal) {
        this._tmpA.copy(p.pinLocal);
        p.pinBone.localToWorld(this._tmpA);
        p.cur.copy(this._tmpA);
        p.prev.copy(this._tmpA);
      }
    }
  }

  step(dt) {
    if (!this._initialized || !this.hips) return;
    const hDt = Math.min(0.022, Math.max(0.004, dt || 0.016));
    this.totalTime += hDt;
    this.avatarRoot.updateMatrixWorld(true);
    this._updateColliders();

    const subSteps = 2;
    const subDt = hDt / subSteps;
    const dt2 = subDt * subDt;
    const damping = 0.94;

    for (let s = 0; s < subSteps; s++) {
      // 1. Update pinned waistband particles from Hips world matrix + Verlet integration on free particles
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        if (p.pinned && p.pinBone && p.pinLocal) {
          this._tmpA.copy(p.pinLocal);
          p.pinBone.localToWorld(this._tmpA);
          p.cur.copy(this._tmpA);
          p.prev.copy(this._tmpA);
        } else {
          // Subtle warm studio breeze rippling gently across skirt folds
          const windX = 0.35 * Math.sin(this.totalTime * 1.45 + p.cur.y * 5.0 + p.cur.z * 4.0);
          const windZ = 0.28 * Math.cos(this.totalTime * 1.15 + p.cur.x * 5.5);

          const vx = (p.cur.x - p.prev.x) * damping;
          const vy = (p.cur.y - p.prev.y) * damping;
          const vz = (p.cur.z - p.prev.z) * damping;

          p.prev.copy(p.cur);
          p.cur.x += vx + windX * dt2;
          p.cur.y += vy - 8.2 * dt2;
          p.cur.z += vz + windZ * dt2;
        }
      }

      // 2. Constraint relaxation + leg/hip collision resolution
      for (let iter = 0; iter < 3; iter++) {
        for (let k = 0; k < this.constraints.length; k++) {
          const c = this.constraints[k];
          const pA = this.particles[c.a];
          const pB = this.particles[c.b];
          this._tmpB.subVectors(pB.cur, pA.cur);
          const dist = this._tmpB.length();
          if (dist < 1e-6) continue;
          const diff = ((dist - c.rest) / dist) * c.stiffness;
          this._tmpB.multiplyScalar(diff);
          if (pA.pinned && !pB.pinned) {
            pB.cur.sub(this._tmpB);
          } else if (!pA.pinned && pB.pinned) {
            pA.cur.add(this._tmpB);
          } else if (!pA.pinned && !pB.pinned) {
            this._tmpB.multiplyScalar(0.5);
            pA.cur.add(this._tmpB);
            pB.cur.sub(this._tmpB);
          }
        }

        // Push cloth cleanly outside hips & thigh colliders
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          if (p.pinned) continue;
          for (let ci = 0; ci < this._colliders.length; ci++) {
            const col = this._colliders[ci];
            this._tmpC.subVectors(p.cur, col.c);
            const d2 = this._tmpC.lengthSq();
            const minR = col.r;
            if (d2 < minR * minR && d2 > 1e-8) {
              const d = Math.sqrt(d2);
              this._tmpC.multiplyScalar((minR - d) / d);
              p.cur.add(this._tmpC);
            }
          }
          if (p.cur.y < 0.04) p.cur.y = 0.04;
        }
      }
    }

    this._syncGeometry();
  }

  _syncGeometry() {
    if (!this.mesh) return;
    const posAttr = this.mesh.geometry.attributes.position;
    const arr = posAttr.array;
    const nCols = this.cols + 1;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < nCols; c++) {
        const p = this.particles[r * this.cols + (c % this.cols)].cur;
        const idx = (r * nCols + c) * 3;
        arr[idx] = p.x;
        arr[idx + 1] = p.y;
        arr[idx + 2] = p.z;
      }
    }
    posAttr.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
