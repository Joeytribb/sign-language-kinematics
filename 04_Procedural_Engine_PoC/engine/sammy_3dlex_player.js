/**
 * SAMMY Studio — Direct 3D-LEX AnimationMixer, Crossfade & Prosody Engine
 * Loads studio-mocap GLB + JSON clips, enforces antipodal quaternion continuity
 * across every crossfade boundary (preventing joint collapse/twists), applies
 * context-aware ASL grammar ordering, and layers continuous non-manual emotion
 * prosody over the upper body & head.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MorphTargetFaceDriver } from './sammy_face_rig.js';
import { SammyClothDress } from './sammy_cloth_dress.js';

function _enforceTrackHemisphere(track, refQuat = null) {
  if (!(track instanceof THREE.QuaternionKeyframeTrack)) return;
  const vals = track.values;
  if (!vals || vals.length < 4) return;

  // 1. Align starting keyframe with reference pose quaternion (shortest hemisphere)
  if (refQuat) {
    const dot0 =
      vals[0] * refQuat.x +
      vals[1] * refQuat.y +
      vals[2] * refQuat.z +
      vals[3] * refQuat.w;
    if (dot0 < 0) {
      for (let k = 0; k < vals.length; k++) vals[k] = -vals[k];
    }
  }

  // 2. Enforce internal continuity frame-to-frame
  for (let i = 4; i < vals.length; i += 4) {
    const dot =
      vals[i] * vals[i - 4] +
      vals[i + 1] * vals[i - 3] +
      vals[i + 2] * vals[i - 2] +
      vals[i + 3] * vals[i - 1];
    if (dot < 0) {
      vals[i] = -vals[i];
      vals[i + 1] = -vals[i + 1];
      vals[i + 2] = -vals[i + 2];
      vals[i + 3] = -vals[i + 3];
    }
  }
}

function _sliceClipByTime(rawClip, name, tStart, tEnd, bindQuats = null, defaultHipsPos = null) {
  // Detect and exclude corrupted T-pose reset keyframes at start/end of GLB animations
  let safeStart = tStart;
  let safeEnd = tEnd;
  const hipsQuatTrack = rawClip.tracks.find((tr) => tr.name === 'Hips.quaternion');
  if (hipsQuatTrack && hipsQuatTrack.times.length >= 4) {
    const hts = hipsQuatTrack.times;
    const hv = hipsQuatTrack.values;
    const n = hts.length;
    const midIdx = Math.floor(n / 2) * 4;
    const mx = hv[midIdx];
    const my = hv[midIdx + 1];
    const mz = hv[midIdx + 2];
    const mw = hv[midIdx + 3];

    let lastValid = n - 1;
    const minTailScan = Math.max(2, n - 10);
    for (let k = n - 1; k >= minTailScan; k--) {
      const b = k * 4;
      const d = Math.abs(hv[b] * mx + hv[b + 1] * my + hv[b + 2] * mz + hv[b + 3] * mw);
      if (d < 0.75) {
        lastValid = k - 1;
      } else {
        break;
      }
    }
    if (lastValid < n - 1 && safeEnd > hts[lastValid] - 1e-3) {
      safeEnd = Math.max(safeStart + 0.25, hts[lastValid] - 0.005);
    }

    let firstValid = 0;
    const maxHeadScan = Math.min(n - 3, 6);
    for (let k = 0; k <= maxHeadScan; k++) {
      const b = k * 4;
      const d = Math.abs(hv[b] * mx + hv[b + 1] * my + hv[b + 2] * mz + hv[b + 3] * mw);
      if (d < 0.75) {
        firstValid = k + 1;
      } else {
        break;
      }
    }
    if (firstValid > 0 && safeStart < hts[firstValid] + 1e-3) {
      safeStart = Math.min(safeEnd - 0.25, hts[firstValid] + 0.005);
    }
  }

  const duration = Math.max(0.2, safeEnd - safeStart);
  const newTracks = [];
  let hasHipsPos = false;

  for (const track of rawClip.tracks) {
    // Drop bone scale tracks, Armature root tracks, and all non-Hips translation tracks so 123-ch vs 55-ch clips never stretch avatar limbs/neck/torso
    if (track.name.endsWith('.scale') || track.name.startsWith('Armature.')) continue;
    if (track.name.endsWith('.position') && track.name !== 'Hips.position') continue;

    const times = track.times;
    const values = track.values;
    const stride = track.getValueSize();
    if (!times || times.length === 0) continue;

    const interp = track.createInterpolant();
    const outTimes = [];
    const outValues = [];

    const pushSample = (tAbs, tOut) => {
      const sample = interp.evaluate(tAbs);
      outTimes.push(tOut);
      for (let k = 0; k < stride; k++) {
        outValues.push(sample[k]);
      }
    };

    pushSample(safeStart, 0.0);
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t > safeStart + 1e-4 && t < safeEnd - 1e-4) {
        outTimes.push(t - safeStart);
        const base = i * stride;
        for (let k = 0; k < stride; k++) {
          outValues.push(values[base + k]);
        }
      }
    }
    pushSample(safeEnd, duration);

    // Keep Hips centered and locked to consistent standing rest height across 123-ch, 55-ch & Vicon clips
    if (track.name === 'Hips.position' && stride === 3) {
      hasHipsPos = true;
      const x0 = outValues[0];
      const y0 = outValues[1];
      const z0 = outValues[2];
      const rx = defaultHipsPos ? defaultHipsPos[0] : 0;
      const ry = defaultHipsPos ? defaultHipsPos[1] : 0;
      const rz = defaultHipsPos ? defaultHipsPos[2] : z0;
      for (let i = 0; i < outValues.length; i += 3) {
        outValues[i] = outValues[i] - x0 + rx;
        outValues[i + 1] = outValues[i + 1] - y0 + ry;
        outValues[i + 2] = outValues[i + 2] - z0 + rz;
      }
    }

    const TrackCtor = track.constructor;
    const newTrack = new TrackCtor(track.name, outTimes, outValues);
    if (newTrack instanceof THREE.QuaternionKeyframeTrack && bindQuats) {
      const boneName = newTrack.name.replace(/\.quaternion$/, '');
      _enforceTrackHemisphere(newTrack, bindQuats[boneName] || null);
    }
    newTracks.push(newTrack);
  }

  // Ensure 55-ch GLBs (which omit Hips.position) keep grounded standing height
  if (!hasHipsPos && defaultHipsPos) {
    const hp = defaultHipsPos;
    newTracks.push(new THREE.VectorKeyframeTrack('Hips.position', [0, duration], [hp[0], hp[1], hp[2], hp[0], hp[1], hp[2]]));
  }

  return new THREE.AnimationClip(name, duration, newTracks);
}

const LIMB_COARTIC_TRACKS = [
  'RightArm.quaternion',
  'LeftArm.quaternion',
  'RightForeArm.quaternion',
  'LeftForeArm.quaternion',
  'RightHand.quaternion',
  'LeftHand.quaternion',
];

function _quatAngleDeg(a, ax, ay, az, aw) {
  const dot = Math.abs(a[0] * ax + a[1] * ay + a[2] * az + a[3] * aw);
  return (2 * Math.acos(Math.min(1.0, dot))) * (180 / Math.PI);
}

/**
 * Trim waist-hanging idle padding at clip start/end when the limbs match
 * the skeleton's hanging rest pose, letting consecutive signs bridge smoothly
 * across signing space without dropping arms between every word.
 */
function _trimClipRestPose(clip, restArmQuats) {
  if (!clip || !restArmQuats || clip.duration < 0.75) return clip;

  const checkTracks = [];
  for (const name of ['RightArm.quaternion', 'LeftArm.quaternion', 'RightForeArm.quaternion', 'LeftForeArm.quaternion']) {
    const tr = clip.tracks.find((t) => t.name === name);
    const ref = restArmQuats[name];
    if (tr && ref && tr.times.length >= 4) {
      checkTracks.push({ tr, interp: tr.createInterpolant(), ref });
    }
  }
  if (checkTracks.length < 2) return clip;

  const dt = 1 / 24;
  const nSteps = Math.max(8, Math.floor(clip.duration / dt));
  const sampleTimes = [];
  const samplePoses = [];

  for (let i = 0; i <= nSteps; i++) {
    const t = Math.min(clip.duration, (i / nSteps) * clip.duration);
    sampleTimes.push(t);
    samplePoses.push(checkTracks.map(({ interp }) => {
      const q = interp.evaluate(t);
      return [q[0], q[1], q[2], q[3]];
    }));
  }

  const maxDegBetween = (poseA, poseB) => {
    let m = 0;
    for (let j = 0; j < poseA.length; j++) {
      const d = _quatAngleDeg(poseA[j], poseB[j][0], poseB[j][1], poseB[j][2], poseB[j][3]);
      if (d > m) m = d;
    }
    return m;
  };
  const restRefPose = checkTracks.map(({ ref }) => ref);

  // Only trim head/tail if the clip's own endpoint is actually in a waist-hanging rest pose (<38 deg from seed rest)
  let startIdx = 0;
  const startPose = samplePoses[0];
  if (maxDegBetween(startPose, restRefPose) < 38) {
    let peakFromStart = 0;
    for (let i = 0; i < samplePoses.length; i++) {
      const d = maxDegBetween(samplePoses[i], startPose);
      if (d > peakFromStart) peakFromStart = d;
    }
    if (peakFromStart >= 22) {
      for (let i = 0; i < samplePoses.length; i++) {
        if (maxDegBetween(samplePoses[i], startPose) > 15) {
          startIdx = i;
          break;
        }
      }
    }
  }

  let endIdx = samplePoses.length - 1;
  const endPose = samplePoses[samplePoses.length - 1];
  if (maxDegBetween(endPose, restRefPose) < 38) {
    let peakFromEnd = 0;
    for (let i = 0; i < samplePoses.length; i++) {
      const d = maxDegBetween(samplePoses[i], endPose);
      if (d > peakFromEnd) peakFromEnd = d;
    }
    if (peakFromEnd >= 22) {
      for (let i = samplePoses.length - 1; i >= startIdx; i--) {
        if (maxDegBetween(samplePoses[i], endPose) > 20) {
          endIdx = i;
          break;
        }
      }
    }
  }

  const trimStart = Math.max(0, sampleTimes[startIdx] - 0.05);
  const trimEnd = Math.min(clip.duration, sampleTimes[endIdx] + 0.05);
  const newDur = trimEnd - trimStart;
  const totalCut = trimStart + (clip.duration - trimEnd);
  if (newDur < 0.55 || totalCut < 0.12) return clip;

  const outTracks = [];
  for (const track of clip.tracks) {
    const stride = track.getValueSize();
    const interp = track.createInterpolant();
    const outTimes = [];
    const outValues = [];

    const pushSample = (tAbs, tOut) => {
      const sample = interp.evaluate(tAbs);
      outTimes.push(tOut);
      for (let k = 0; k < stride; k++) outValues.push(sample[k]);
    };

    pushSample(trimStart, 0);
    for (let i = 0; i < track.times.length; i++) {
      const t = track.times[i];
      if (t > trimStart + 1e-4 && t < trimEnd - 1e-4) {
        outTimes.push(t - trimStart);
        const base = i * stride;
        for (let k = 0; k < stride; k++) outValues.push(track.values[base + k]);
      }
    }
    pushSample(trimEnd, newDur);

    if (track.name.includes('Hips') && track.name.endsWith('.position') && stride === 3) {
      const x0 = outValues[0];
      const y0 = outValues[1];
      for (let i = 0; i < outValues.length; i += 3) {
        outValues[i] -= x0;
        outValues[i + 1] -= y0;
      }
    }

    const TrackCtor = track.constructor;
    const nt = new TrackCtor(track.name, outTimes, outValues);
    if (nt instanceof THREE.QuaternionKeyframeTrack) {
      _enforceTrackHemisphere(nt, null);
    }
    outTracks.push(nt);
  }

  return new THREE.AnimationClip(clip.name, newDur, outTracks);
}

function _boundaryLimbDeltaDeg(clipA, clipB) {
  if (!clipA || !clipB) return 45;
  let maxDeg = 0;
  for (const tName of LIMB_COARTIC_TRACKS) {
    const trA = clipA.tracks.find((t) => t.name === tName);
    const trB = clipB.tracks.find((t) => t.name === tName);
    if (!trA || !trB || trA.values.length < 4 || trB.values.length < 4) continue;
    const va = trA.values;
    const vb = trB.values;
    const nA = va.length;
    const deg = _quatAngleDeg(
      [va[nA - 4], va[nA - 3], va[nA - 2], va[nA - 1]],
      vb[0], vb[1], vb[2], vb[3]
    );
    if (deg > maxDeg) maxDeg = deg;
  }
  return maxDeg || 45;
}

const CONTEXT_PROFILES = {
  conversation: { label: 'Conversation', speedMul: 1.0, fadeSec: 0.28 },
  question:     { label: 'Question (ASL Wh/Y-N)', speedMul: 0.94, fadeSec: 0.28 },
  urgent:       { label: 'Urgent / Medical', speedMul: 1.18, fadeSec: 0.18 },
  teaching:     { label: 'Clear Teaching', speedMul: 0.78, fadeSec: 0.34 },
};

const EMOTION_PROFILES = {
  neutral: {
    label: 'Neutral',
    breathAmp: 0.008,
    spinePitch: 0.0,
    headPitch: 0.0,
    headRoll: 0.0,
    headYawAmp: 0.012,
    nodAmp: 0.006,
    paceBias: 1.0,
  },
  questioning: {
    label: 'Questioning',
    breathAmp: 0.010,
    spinePitch: 0.045,
    headPitch: -0.04,
    headRoll: 0.065,
    headYawAmp: 0.02,
    nodAmp: 0.012,
    paceBias: 0.96,
  },
  urgent: {
    label: 'Urgent',
    breathAmp: 0.016,
    spinePitch: 0.06,
    headPitch: 0.015,
    headRoll: 0.0,
    headYawAmp: 0.025,
    nodAmp: 0.022,
    paceBias: 1.14,
  },
  empathetic: {
    label: 'Empathetic',
    breathAmp: 0.012,
    spinePitch: 0.035,
    headPitch: 0.025,
    headRoll: -0.045,
    headYawAmp: 0.015,
    nodAmp: 0.020,
    paceBias: 0.88,
  },
  happy: {
    label: 'Warm / Happy',
    breathAmp: 0.014,
    spinePitch: -0.015,
    headPitch: -0.02,
    headRoll: 0.03,
    headYawAmp: 0.032,
    nodAmp: 0.018,
    paceBias: 1.05,
  },
};

export class Sammy3DLexPlayer {
  constructor(scene, onStatus) {
    this.scene = scene;
    this.onStatus = onStatus || (() => {});
    this.loader = new GLTFLoader();
    this.manifest = null;
    this.avatarRoot = null;
    this.mixer = null;
    this._avatarPromise = null;
    this._loadGen = 0;
    this._clayMode = false;
    this._meshMaterials = [];
    this._defaultHipsPos = [0, 0, 0.99];
    this._legRestQuats = {};
    this._restArmQuats = {};
    this._bindQuats = {};
    this._bones = {};
    this.faceDriver = null;
    this.dress = null;
    this.learnerMode = true;
    this._hasWhQuestion = false;
    this.clipCache = new Map();
    this.segments = [];
    this.totalDuration = 0;
    this.globalTime = 0;
    this.fadeSec = 0.28;
    this.speed = 1.0;
    this.isPlaying = true;
    this.modelHeight = 1.72;

    // Context & Emotion adaptive state
    this.contextMode = 'conversation';
    this.emotionMode = 'neutral';
    this._prosodySmooth = { spinePitch: 0, headPitch: 0, headRoll: 0, headYaw: 0 };
    this._cleanUpperQuats = {};
    this._tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
    this._tmpDeltaQ = new THREE.Quaternion();
  }

  _restoreCleanUpperQuats() {
    for (const [bName, q] of Object.entries(this._cleanUpperQuats)) {
      const bone = this._bones[bName];
      if (bone && q) bone.quaternion.copy(q);
    }
  }

  _snapshotCleanUpperQuats() {
    for (const bName of ['Spine1', 'Spine2', 'Neck', 'Head']) {
      const bone = this._bones[bName];
      if (!bone) continue;
      if (!this._cleanUpperQuats[bName]) {
        this._cleanUpperQuats[bName] = new THREE.Quaternion();
      }
      this._cleanUpperQuats[bName].copy(bone.quaternion);
    }
  }

  async init() {
    this.onStatus('Loading mocap manifest...');
    const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    let res = isLocal ? await fetch('/api/3dlex/manifest').catch(() => null) : null;
    if (!res || !res.ok) {
      res = await fetch(new URL('../datasets/3dlex/3dlex_manifest.json', import.meta.url).href);
    }
    if (!res.ok) throw new Error('3D-LEX manifest unavailable');
    const raw = await res.json();
    const MOCAP_SOURCES = new Set(['3dlex_glb', '3dlex_vicon']);
    const mocapSigns = {};
    for (const [word, meta] of Object.entries(raw.signs || {})) {
      if (meta && MOCAP_SOURCES.has(meta.source)) {
        mocapSigns[word] = meta;
      }
    }
    const mocapAliases = {};
    for (const [alias, target] of Object.entries(raw.aliases || {})) {
      if (mocapSigns[target]) {
        mocapAliases[alias] = target;
      }
    }
    const mocapWords = Object.keys(mocapSigns).sort();
    this.manifest = {
      ...raw,
      signs: mocapSigns,
      aliases: mocapAliases,
      words: mocapWords,
    };
    return this.manifest;
  }

  async _loadUrlGltf(url) {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
  }

  async _loadRawGltf(filename) {
    const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    if (isLocal) {
      try {
        return await this._loadUrlGltf(`/api/3dlex/glb/${encodeURIComponent(filename)}`);
      } catch (_e) {
        // Fallback to static bundle if local API route is absent
      }
    }
    return this._loadUrlGltf(new URL(`../datasets/3dlex/glb/${encodeURIComponent(filename)}`, import.meta.url).href);
  }

  setClayMode(enabled) {
    this._clayMode = !!enabled;
    for (const item of this._meshMaterials) {
      item.mesh.material = this._clayMode ? item.clayMat : item.litMat;
    }
    this.dress?.setClayMode(this._clayMode);
  }

  setLearnerMode(enabled) {
    this.learnerMode = !!enabled;
    if (this.segments.length > 0) {
      this.setFade(this.fadeSec);
    }
  }

  setContextMode(mode) {
    if (CONTEXT_PROFILES[mode]) {
      this.contextMode = mode;
    }
  }

  setEmotionMode(mode) {
    if (EMOTION_PROFILES[mode]) {
      this.emotionMode = mode;
    }
  }

  getRecommendedTiming() {
    const ctx = CONTEXT_PROFILES[this.contextMode] || CONTEXT_PROFILES.conversation;
    const emo = EMOTION_PROFILES[this.emotionMode] || EMOTION_PROFILES.neutral;
    return {
      speed: Number((ctx.speedMul * emo.paceBias).toFixed(2)),
      fadeSec: ctx.fadeSec,
    };
  }

  async ensureAvatar(seedWord, seedFilename) {
    if (this.avatarRoot && this.mixer) return;
    if (this._avatarPromise) return this._avatarPromise;

    this._avatarPromise = (async () => {
      this.onStatus('Loading expressive 3D signer...');
      const [charGltf, seedGltf] = await Promise.all([
        this._loadUrlGltf(new URL('../assets/rpm_brunette.glb', import.meta.url).href).catch(() => null),
        this._loadRawGltf(seedFilename),
      ]);
      const gltf = charGltf || seedGltf;
      const root = gltf.scene;

      // Y-up ReadyPlayerMe GLBs need Armature rotated -90 deg on X to match 3D-LEX Z-up Hips tracks
      const armature = root.getObjectByName('Armature');
      if (charGltf && armature && armature.quaternion.w > 0.99) {
        armature.quaternion.set(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);
      }

      root.scale.setScalar(1.0);
      root.rotation.set(0, Math.PI, 0);
      root.position.set(0, 0, 0);

      this._meshMaterials = [];
      this._bindQuats = {};
      this._bones = {};
      this.dress = new SammyClothDress(root, this.scene);
      const morphMeshes = [];
      let leftEyeBone = null;
      let rightEyeBone = null;

      root.traverse((obj) => {
        if (obj.isBone || obj.type === 'Bone') {
          this._bindQuats[obj.name] = obj.quaternion.clone();
          if (/^(Spine|Spine1|Spine2|Neck|Head|LeftShoulder|RightShoulder|RightHand|LeftHand)$/.test(obj.name)) {
            this._bones[obj.name] = obj;
          }
          if (/lefteye/i.test(obj.name)) leftEyeBone = obj;
          if (/righteye/i.test(obj.name)) rightEyeBone = obj;
        }
        if (obj.isMesh) {
          const oldMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          const mName = oldMat?.name || obj.name || '';
          const idStr = `${obj.name || ''} ${mName}`;
          const isDelicate = /hair|eye|glasses|lens/i.test(idStr);
          obj.castShadow = !isDelicate;
          obj.receiveShadow = true;
          obj.frustumCulled = false;

          if (obj.morphTargetDictionary && obj.morphTargetInfluences) {
            morphMeshes.push(obj);
          }

          let litMat;
          if (/Outfit_Top/i.test(idStr) && this.dress) {
            // Matching sunlit woven terracotta linen bodice for the flowing sundress skirt
            litMat = this.dress.bodiceMat;
          } else if (/Outfit_Bottom/i.test(idStr)) {
            // Dark matte espresso under-tights tucked cleanly beneath the flowing sundress
            litMat = new THREE.MeshStandardMaterial({
              color: new THREE.Color('#252021'),
              roughness: 0.9,
              metalness: 0.0,
            });
          } else if (/Outfit_Footwear/i.test(idStr)) {
            // Clean warm dark-espresso matte suede shoes harmonizing with the sundress & tights
            litMat = new THREE.MeshStandardMaterial({
              color: new THREE.Color('#3d2c25'),
              roughness: 0.82,
              metalness: 0.04,
            });
          } else if (oldMat && typeof oldMat.clone === 'function') {
            litMat = oldMat.clone();
            if (litMat.map) {
              litMat.map.colorSpace = THREE.SRGBColorSpace;
              litMat.map.needsUpdate = true;
            }
            if (typeof litMat.roughness === 'number' && !isDelicate) {
              litMat.roughness = Math.max(0.45, Math.min(0.86, litMat.roughness));
            }
          } else {
            litMat = new THREE.MeshStandardMaterial({
              color: new THREE.Color('#ffffff'),
              roughness: 0.72,
              metalness: 0.02,
            });
          }

          const clayMat = new THREE.MeshStandardMaterial({
            color: new THREE.Color('#ded8cf'),
            roughness: 0.58,
            metalness: 0.04,
          });
          this._meshMaterials.push({ mesh: obj, litMat, clayMat });
          obj.material = this._clayMode ? clayMat : litMat;
        }
      });

      this.avatarRoot = root;
      this.scene.add(root);
      this.mixer = new THREE.AnimationMixer(root);
      if (morphMeshes.length > 0) {
        this.faceDriver = new MorphTargetFaceDriver(morphMeshes, leftEyeBone, rightEyeBone);
      }

      const rawClip = seedGltf.animations?.[0];
      const meta = this.manifest?.signs?.[seedWord];
      if (rawClip && meta) {
        for (const tr of rawClip.tracks) {
          if (/^(Left|Right)(Arm|ForeArm)\.quaternion$/.test(tr.name) && tr.values.length >= 4) {
            this._restArmQuats[tr.name] = [tr.values[0], tr.values[1], tr.values[2], tr.values[3]];
          }
        }
        const sliced = _sliceClipByTime(rawClip, seedWord, meta.trim_start, meta.trim_end, this._bindQuats, null);
        const subclip = _trimClipRestPose(sliced, this._restArmQuats);
        for (const tr of subclip.tracks) {
          if (tr.name === 'Hips.position' && tr.values.length >= 3) {
            this._defaultHipsPos = [tr.values[0], tr.values[1], tr.values[2]];
          } else if (/^(Left|Right)(UpLeg|Leg|Foot|ToeBase)\.quaternion$/.test(tr.name) && tr.values.length >= 4) {
            this._legRestQuats[tr.name] = [tr.values[0], tr.values[1], tr.values[2], tr.values[3]];
          }
        }
        this.clipCache.set(seedWord, { key: seedWord, meta, rawClip, subclip });
        const act = this.mixer.clipAction(subclip);
        act.play();
        act.time = 0;
        this.mixer.update(0);
        root.updateMatrixWorld(true);

        const foot = root.getObjectByName('LeftFoot') || root.getObjectByName('RightFoot');
        const head = root.getObjectByName('HeadTop_End') || root.getObjectByName('Head');
        const hips = root.getObjectByName('Hips');
        if (foot && head) {
          const fPos = new THREE.Vector3();
          const hPos = new THREE.Vector3();
          foot.getWorldPosition(fPos);
          head.getWorldPosition(hPos);
          const spanY = Math.abs(hPos.y - fPos.y);
          if (spanY > 0.4) {
            const s = (this.modelHeight - 0.08) / spanY;
            root.scale.setScalar(s);
            root.updateMatrixWorld(true);
            foot.getWorldPosition(fPos);
            root.position.y = -(fPos.y - 0.08 * s);
          }
        }
        if (hips) {
          const hipsPos = new THREE.Vector3();
          hips.getWorldPosition(hipsPos);
          root.position.x -= hipsPos.x;
          root.position.z -= hipsPos.z;
        }
        root.updateMatrixWorld(true);
        this.dress?.init();
        this.dress?.setClayMode(this._clayMode);
        this.mixer.stopAllAction();
        this.mixer.uncacheAction(subclip, root);
      }
    })();

    return this._avatarPromise;
  }

  async _getClipEntry(wordKey) {
    const key = wordKey.toUpperCase();
    const meta = this.manifest?.signs?.[key];
    if (!meta) return null;

    const seedMeta = Object.values(this.manifest.signs).find((m) => m.type === 'glb') || meta;
    await this.ensureAvatar(seedMeta.word, seedMeta.file);
    if (this.clipCache.has(key)) {
      return this.clipCache.get(key);
    }

    let subclip = null;
    if (meta.type === 'json' && meta.dir) {
      const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
      let res = isLocal
        ? await fetch(`/api/3dlex/clip/${encodeURIComponent(meta.dir)}/${encodeURIComponent(meta.file)}`).catch(() => null)
        : null;
      if (!res || !res.ok) {
        res = await fetch(new URL(`../datasets/3dlex/clips/${encodeURIComponent(meta.dir)}/${encodeURIComponent(meta.file)}`, import.meta.url).href);
      }
      if (!res.ok) return null;
      const data = await res.json();
      const kfTracks = [];
      const times = data.times || [];
      const dur = Math.max(0.2, data.duration || meta.active_dur);
      const hp = this._defaultHipsPos;
      kfTracks.push(new THREE.VectorKeyframeTrack('Hips.position', [0, dur], [hp[0], hp[1], hp[2], hp[0], hp[1], hp[2]]));
      for (const [legTrack, qv] of Object.entries(this._legRestQuats)) {
        kfTracks.push(new THREE.QuaternionKeyframeTrack(legTrack, [0, dur], [qv[0], qv[1], qv[2], qv[3], qv[0], qv[1], qv[2], qv[3]]));
      }
      const presentBones = new Set(Object.keys(data.tracks || {}));
      for (const coreBone of ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head']) {
        if (!presentBones.has(coreBone) && this._bindQuats[coreBone]) {
          const q = this._bindQuats[coreBone];
          kfTracks.push(new THREE.QuaternionKeyframeTrack(`${coreBone}.quaternion`, [0, dur], [q.x, q.y, q.z, q.w, q.x, q.y, q.z, q.w]));
        }
      }
      for (const [bname, vals] of Object.entries(data.tracks || {})) {
        const track = new THREE.QuaternionKeyframeTrack(`${bname}.quaternion`, times, vals.slice());
        _enforceTrackHemisphere(track, this._bindQuats[bname] || null);
        kfTracks.push(track);
      }
      const rawJsonClip = new THREE.AnimationClip(key, dur, kfTracks);
      subclip = _trimClipRestPose(rawJsonClip, this._restArmQuats);
    } else {
      const gltf = await this._loadRawGltf(meta.file);
      const rawClip = gltf.animations?.[0];
      if (!rawClip) return null;
      const sliced = _sliceClipByTime(rawClip, key, meta.trim_start, meta.trim_end, this._bindQuats, this._defaultHipsPos);
      subclip = _trimClipRestPose(sliced, this._restArmQuats);
    }

    const entry = { key, meta, subclip };
    this.clipCache.set(key, entry);
    return entry;
  }

  resolveSequence(rawText, contextMode = this.contextMode) {
    const ASL_DROP = new Set(['A', 'AN', 'THE', 'IS', 'AM', 'ARE', 'WAS', 'WERE', 'BE', 'BEEN', 'BEING', 'TO', 'OF', 'AS', 'FOR', 'DO', 'DOES']);
    const TIME_TOPICS = new Set(['YESTERDAY', 'TODAY', 'TOMORROW', 'MORNING', 'AFTERNOON', 'NIGHT', 'NOW', 'ALWAYS', 'LATE']);
    const WH_WORDS = new Set(['WHERE', 'WHAT', 'WHO', 'WHEN', 'WHY', 'HOW', 'WHICH']);
    const URGENT_FOCUS = new Set(['HELP', 'DOCTOR', 'NURSE', 'HOSPITAL', 'DANGER', 'FIRE', 'STOP', 'HURT', 'PAIN', 'NOW', 'WATER', 'BREATHE']);

    const rawClean = rawText.trim();
    const isQuestionMark = rawClean.includes('?');
    const tokens = rawClean
      .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
      .split(/\s+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const signs = this.manifest?.signs || {};
    const aliases = this.manifest?.aliases || {};
    const resolved = [];
    const dropped = [];
    const fingerspelled = [];
    const grammarNotes = [];

    const stemMatch = (w) => {
      if (signs[w]) return w;
      if (aliases[w] && signs[aliases[w]]) return aliases[w];
      if (w.endsWith('S') && w.length > 3 && signs[w.slice(0, -1)]) return w.slice(0, -1);
      if (w.endsWith('ES') && w.length > 4 && signs[w.slice(0, -2)]) return w.slice(0, -2);
      if (w.endsWith('ED') && w.length > 4) {
        if (signs[w.slice(0, -2)]) return w.slice(0, -2);
        if (signs[w.slice(0, -1)]) return w.slice(0, -1);
      }
      if (w.endsWith('ING') && w.length > 5) {
        if (signs[w.slice(0, -3)]) return w.slice(0, -3);
        if (signs[w.slice(0, -3) + 'E']) return w.slice(0, -3) + 'E';
      }
      return null;
    };

    // Lexical tokenization with bigram lookup first
    const wordUnits = [];
    for (let i = 0; i < tokens.length; i++) {
      const clean = tokens[i].replace(/['-]/g, '');
      if (!clean) continue;
      if (i + 1 < tokens.length) {
        const nextClean = tokens[i + 1].replace(/['-]/g, '');
        const bigram = `${clean} ${nextClean}`;
        if (signs[bigram]) {
          wordUnits.push({ token: bigram, match: bigram });
          i++;
          continue;
        }
      }
      if (ASL_DROP.has(clean) && !(contextMode === 'teaching' && signs[clean])) {
        dropped.push(clean);
        continue;
      }
      wordUnits.push({ token: clean, match: stemMatch(clean) });
    }

    // Context-adaptive ASL syntax transforms (Time-Topic-Comment + Wh-final + Urgent focus)
    let orderedUnits = wordUnits.slice();
    const timeUnits = [];
    const whUnits = [];
    const bodyUnits = [];

    for (const u of orderedUnits) {
      const headWord = u.match || u.token;
      if (TIME_TOPICS.has(headWord)) {
        timeUnits.push(u);
      } else if (contextMode === 'question' && WH_WORDS.has(headWord)) {
        whUnits.push(u);
      } else {
        bodyUnits.push(u);
      }
    }

    if (timeUnits.length > 0 && bodyUnits.length > 0 && wordUnits.indexOf(timeUnits[0]) > 0) {
      orderedUnits = [...timeUnits, ...bodyUnits, ...whUnits];
      grammarNotes.push('Time-topic placed first');
    } else if (whUnits.length > 0 && bodyUnits.length > 0) {
      orderedUnits = [...timeUnits, ...bodyUnits, ...whUnits];
      grammarNotes.push(`Wh-word (${whUnits.map((w) => w.match || w.token).join(', ')}) placed at end`);
    } else if (contextMode === 'question' || isQuestionMark) {
      grammarNotes.push('Question non-manual lean active');
    }

    if (contextMode === 'urgent') {
      const urgentHeads = orderedUnits.filter((u) => URGENT_FOCUS.has(u.match || u.token));
      const rest = orderedUnits.filter((u) => !URGENT_FOCUS.has(u.match || u.token));
      if (urgentHeads.length > 0 && rest.length > 0 && orderedUnits.indexOf(urgentHeads[0]) > 0) {
        orderedUnits = [...urgentHeads, ...rest];
        grammarNotes.push('Urgent focus front-loaded');
      } else {
        grammarNotes.push('Urgent brisk cadence');
      }
    } else if (contextMode === 'teaching') {
      grammarNotes.push('Slow clear articulation');
    }

    const oov = [];
    for (const unit of orderedUnits) {
      if (unit.match) {
        resolved.push({ word: unit.match, label: unit.match, fs: false });
      } else {
        oov.push(unit.token);
      }
    }

    const glossWords = resolved.map((r) => r.word);

    return {
      resolved,
      dropped,
      oov,
      fingerspelled,
      grammarNotes,
      glossString: glossWords.join(' '),
    };
  }

  async loadSequence(resolvedItems, fadeSec = 0.28) {
    const myGen = ++this._loadGen;
    this.fadeSec = fadeSec;
    const items = resolvedItems
      .map((it) => (typeof it === 'string' ? { word: it.trim().toUpperCase(), label: it.trim().toUpperCase(), fs: false } : it))
      .filter((it) => it.word && this.manifest?.signs?.[it.word]);

    if (items.length === 0) {
      throw new Error('No signable tokens found in input');
    }

    this.onStatus(`Loading ${items.length} clips...`);
    const seedMeta = Object.values(this.manifest.signs).find((m) => m.type === 'glb') || this.manifest.signs[items[0].word];
    await this.ensureAvatar(seedMeta.word, seedMeta.file);
    if (myGen !== this._loadGen) return null;

    const valid = [];
    for (let b = 0; b < items.length; b += 4) {
      const slice = items.slice(b, b + 4);
      const batchRes = await Promise.all(slice.map(async (it) => {
        const entry = await this._getClipEntry(it.word);
        return entry ? { ...entry, item: it } : null;
      }));
      if (myGen !== this._loadGen) return null;
      valid.push(...batchRes.filter(Boolean));
    }

    this._restoreCleanUpperQuats();
    this._cleanUpperQuats = {};
    this._prosodySmooth = { spinePitch: 0, headPitch: 0, headRoll: 0, headYaw: 0 };
    if (this.mixer) {
      this.mixer.stopAllAction();
    }
    for (const seg of this.segments) {
      if (seg.action && this.mixer) {
        this.mixer.uncacheAction(seg.clip, this.avatarRoot);
        this.mixer.uncacheClip(seg.clip);
      }
    }

    this._hasWhQuestion = items.some((it) => /^(WHERE|WHAT|WHO|WHEN|WHY|HOW|WHICH)$/.test(it.word));
    this.segments = [];
    let cursor = 0;

    // Chain continuous quaternion hemispheres across every sequential boundary
    const prevEndQuats = {};
    for (const [bname, bq] of Object.entries(this._bindQuats)) {
      prevEndQuats[`${bname}.quaternion`] = bq.clone();
    }

    for (let i = 0; i < valid.length; i++) {
      const { key, meta, subclip, item } = valid[i];
      const dur = subclip.duration;

      let overlap = 0;
      let boundaryDeg = 45;
      let recallPad = 0;
      if (i > 0) {
        const prevSeg = this.segments[i - 1];
        boundaryDeg = _boundaryLimbDeltaDeg(prevSeg.clip, subclip);
        // In Early Learner mode, big unfamiliar hand-space transitions trigger a short natural recall beat
        if (this.learnerMode && boundaryDeg > 64 && i % 2 === 1) {
          recallPad = 0.28;
        }
        const travelScale = THREE.MathUtils.clamp(0.88 + 0.58 * ((boundaryDeg - 30) / 90), 0.88, 1.48);
        overlap = recallPad > 0 ? 0.16 : Math.min(this.fadeSec * travelScale, 0.42 * Math.min(prevSeg.dur, dur));
      }

      const start = Math.max(0, cursor - overlap + recallPad);
      const end = start + dur;
      cursor = end;

      const uniqueClip = subclip.clone();
      uniqueClip.name = `${key}#${i}`;

      for (const track of uniqueClip.tracks) {
        if (!(track instanceof THREE.QuaternionKeyframeTrack)) continue;
        const ref = prevEndQuats[track.name] || null;
        _enforceTrackHemisphere(track, ref);
        const v = track.values;
        if (v.length >= 4) {
          prevEndQuats[track.name] = new THREE.Quaternion(
            v[v.length - 4],
            v[v.length - 3],
            v[v.length - 2],
            v[v.length - 1]
          );
        }
      }

      const action = this.mixer.clipAction(uniqueClip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      action.setEffectiveWeight(0);
      action.enabled = false;

      this.segments.push({
        index: i,
        word: key,
        label: item.label || key,
        fs: !!item.fs,
        meta,
        clip: uniqueClip,
        action,
        start,
        end,
        dur,
        overlapIn: overlap,
        recallPad,
        boundaryDeg,
      });
    }

    this.totalDuration = this.segments.length > 0 ? this.segments[this.segments.length - 1].end : 0;
    this.globalTime = 0;
    this._evaluateAtTime(0, 0.016);
    this.onStatus('Ready');
    return {
      segments: this.segments,
      totalDuration: this.totalDuration,
    };
  }

  setFade(fadeSec) {
    this.fadeSec = fadeSec;
    if (this.segments.length === 0) return;
    let cursor = 0;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      let overlap = 0;
      let recallPad = 0;
      if (i > 0) {
        const prevSeg = this.segments[i - 1];
        const bDeg = seg.boundaryDeg ?? 45;
        if (this.learnerMode && bDeg > 64 && i % 2 === 1) {
          recallPad = 0.28;
        }
        const travelScale = THREE.MathUtils.clamp(0.88 + 0.58 * ((bDeg - 30) / 90), 0.88, 1.48);
        overlap = recallPad > 0 ? 0.16 : Math.min(this.fadeSec * travelScale, 0.42 * Math.min(prevSeg.dur, seg.dur));
      }
      seg.start = Math.max(0, cursor - overlap + recallPad);
      seg.end = seg.start + seg.dur;
      seg.overlapIn = overlap;
      seg.recallPad = recallPad;
      cursor = seg.end;
    }
    this.totalDuration = this.segments[this.segments.length - 1].end;
    this.globalTime = Math.min(this.globalTime, this.totalDuration);
    this._evaluateAtTime(this.globalTime, 0.016);
  }

  seek(tSec) {
    if (this.totalDuration <= 0) return;
    this.globalTime = Math.max(0, Math.min(this.totalDuration, tSec));
    this._evaluateAtTime(this.globalTime, 0.016);
  }

  step(dt) {
    if (!this.mixer || this.segments.length === 0 || this.totalDuration <= 0) {
      return { activeIndices: [], primaryIndex: -1, inCrossfade: false, t: 0 };
    }
    if (this.isPlaying) {
      this.globalTime += dt * this.speed;
      if (this.globalTime >= this.totalDuration) {
        this.globalTime = this.globalTime % Math.max(0.05, this.totalDuration);
      }
    }
    return this._evaluateAtTime(this.globalTime, dt);
  }

  _applyProsody(dt, t, primaryIndex) {
    const profile = EMOTION_PROFILES[this.emotionMode] || EMOTION_PROFILES.neutral;
    const progress = this.totalDuration > 0 ? THREE.MathUtils.clamp(t / this.totalDuration, 0, 1) : 0;

    // Intensify questioning posture smoothly toward the end of the clause
    const questionRamp = (this.contextMode === 'question' || this.emotionMode === 'questioning')
      ? THREE.MathUtils.smoothstep(progress, 0.45, 0.95)
      : 0.0;

    const now = performance.now() * 0.001;
    const breath = Math.sin(now * 1.9) * profile.breathAmp;
    const phraseWave = Math.sin(t * 3.4) * profile.nodAmp;
    const yawWave = Math.sin(t * 1.7 + 0.5) * profile.headYawAmp;

    const goalSpinePitch = profile.spinePitch + breath + (this.contextMode === 'question' ? 0.035 * questionRamp : 0);
    const goalHeadPitch = profile.headPitch + phraseWave + (this.contextMode === 'question' ? -0.025 * questionRamp : 0);
    const goalHeadRoll = profile.headRoll + (this.contextMode === 'question' ? 0.05 * questionRamp : 0);
    const goalHeadYaw = yawWave;

    const k = 1 - Math.exp(-9 * Math.max(0.005, dt || 0.016));
    this._prosodySmooth.spinePitch += (goalSpinePitch - this._prosodySmooth.spinePitch) * k;
    this._prosodySmooth.headPitch += (goalHeadPitch - this._prosodySmooth.headPitch) * k;
    this._prosodySmooth.headRoll += (goalHeadRoll - this._prosodySmooth.headRoll) * k;
    this._prosodySmooth.headYaw += (goalHeadYaw - this._prosodySmooth.headYaw) * k;

    const spine2 = this._bones.Spine2 || this._bones.Spine1;
    if (spine2) {
      this._tmpEuler.set(this._prosodySmooth.spinePitch, 0, 0, 'XYZ');
      this._tmpDeltaQ.setFromEuler(this._tmpEuler);
      spine2.quaternion.multiply(this._tmpDeltaQ);
    }

    const neck = this._bones.Neck;
    if (neck) {
      this._tmpEuler.set(this._prosodySmooth.headPitch * 0.45, this._prosodySmooth.headYaw * 0.45, this._prosodySmooth.headRoll * 0.45, 'XYZ');
      this._tmpDeltaQ.setFromEuler(this._tmpEuler);
      neck.quaternion.multiply(this._tmpDeltaQ);
    }

    const head = this._bones.Head;
    if (head) {
      this._tmpEuler.set(this._prosodySmooth.headPitch * 0.55, this._prosodySmooth.headYaw * 0.55, this._prosodySmooth.headRoll * 0.55, 'XYZ');
      this._tmpDeltaQ.setFromEuler(this._tmpEuler);
      head.quaternion.multiply(this._tmpDeltaQ);
    }
  }

  _evaluateAtTime(t, dt = 0.016) {
    if (!this.mixer || this.segments.length === 0) {
      return { activeIndices: [], primaryIndex: -1, inCrossfade: false, t: 0 };
    }

    const active = [];
    for (const seg of this.segments) {
      if (t >= seg.start - 1e-5 && t <= seg.end + 1e-5) {
        active.push(seg);
      } else {
        seg.action.enabled = false;
        seg.action.setEffectiveWeight(0);
      }
    }

    if (active.length === 0) {
      active.push(this.segments[this.segments.length - 1]);
    }

    let primaryIndex = active[0].index;
    let inCrossfade = false;

    if (active.length === 1) {
      const s = active[0];
      s.action.enabled = true;
      s.action.setEffectiveWeight(1.0);
      s.action.time = THREE.MathUtils.clamp(t - s.start, 0, s.dur);
      primaryIndex = s.index;
    } else {
      const prev = active[0];
      const next = active[1];
      const fadeLen = Math.max(1e-4, prev.end - next.start);
      const u = THREE.MathUtils.clamp((t - next.start) / fadeLen, 0, 1);
      // C2 quintic smootherstep gives zero velocity & zero acceleration jerk at seam endpoints
      const wNext = u * u * u * (u * (u * 6 - 15) + 10);
      const wPrev = 1.0 - wNext;

      prev.action.enabled = true;
      prev.action.setEffectiveWeight(wPrev);
      prev.action.time = THREE.MathUtils.clamp(t - prev.start, 0, prev.dur);

      next.action.enabled = true;
      next.action.setEffectiveWeight(wNext);
      next.action.time = THREE.MathUtils.clamp(t - next.start, 0, next.dur);

      for (let k = 2; k < active.length; k++) {
        active[k].action.enabled = false;
        active[k].action.setEffectiveWeight(0);
      }

      primaryIndex = wNext >= 0.5 ? next.index : prev.index;
      inCrossfade = true;
    }

    // Restore pre-prosody mixer quaternions so PropertyMixer's accu0==accu1 skip never compounds rotations
    this._restoreCleanUpperQuats();
    this.mixer.update(0);
    this._snapshotCleanUpperQuats();

    // Determine whether Sammy is currently in an early-learner recall beat between two segments
    let isRecalling = false;
    if (this.learnerMode && active.length === 1 && active[0].recallPad > 0 && t < active[0].start + 0.22) {
      isRecalling = true;
    } else if (this.learnerMode && active.length >= 2 && active[1].recallPad > 0) {
      isRecalling = true;
    }

    this._applyProsody(dt, t, primaryIndex);

    // Drive anatomical blendshape facial expressions (NMMs + blinks + breathing + hair inertia)
    if (this.faceDriver) {
      let nmm = 'neutral';
      if (isRecalling) {
        nmm = 'yn_question';
      } else if (this.emotionMode === 'happy') {
        nmm = 'positive_affect';
      } else if (this.emotionMode === 'questioning' || this.contextMode === 'question') {
        nmm = this._hasWhQuestion ? 'wh_question' : 'yn_question';
      } else if (this.emotionMode === 'urgent' || this.emotionMode === 'empathetic' || this.contextMode === 'urgent') {
        nmm = 'negative_affect';
      }
      this.faceDriver.setNMM(nmm);
      const rHand = this._bones.RightHand;
      let handPos = null;
      if (rHand) {
        handPos = new THREE.Vector3();
        rHand.getWorldPosition(handPos);
      }
      this.faceDriver.update(Math.max(0.005, dt || 0.016), handPos);
    }

    this.dress?.step(dt);

    return {
      activeIndices: active.slice(0, 2).map((s) => s.index),
      primaryIndex,
      inCrossfade,
      isRecalling,
      t,
    };
  }
}
