/**
 * SAMMY Facial Expression Skeleton Rig (Non-Manual Markers / NMMs)
 *
 * Attaches directly to the `Head` bone of SammyCanonicalSkeleton and renders:
 *  - Articulated Eyebrows (raise, furrow/knit, sad-angle)
 *  - Eyes with live gaze tracking, blinking, squint, wide, droop
 *  - Multi-node Lip Loop + Hinged Jaw (smile, frown, "OO" pucker, "CHA" open)
 *  - Puffable Cheek Nodes + Head Gesture Driver (headshake negation, nod affirmation, Wh/YN tilt)
 */

import * as THREE from 'three';

export const NMM_PROFILES = {
  neutral: {
    label: 'Neutral Conversational',
    browLift: 0.0, browFurrow: 0.0, browSad: 0.0,
    eyeSquint: 0.0, eyeWide: 0.0, eyeDroop: 0.0,
    mouthSmile: 0.14, jawOpen: 0.02, mouthPucker: 0.0, cheekPuff: 0.0,
    noseScrunch: 0.0, lipStretch: 0.0, chinRaise: 0.0, smirkR: 0.12,
    headPitch: 0.0, headRoll: 0.0, headShake: 0.0, headNod: 0.0,
  },
  wh_question: {
    label: 'WH-Question (Furrowed Brows + Head Tilt)',
    browLift: -0.15, browFurrow: 0.90, browSad: 0.0,
    eyeSquint: 0.42, eyeWide: 0.0, eyeDroop: 0.0,
    mouthSmile: -0.15, jawOpen: 0.14, mouthPucker: 0.15, cheekPuff: 0.0,
    noseScrunch: 0.25, lipStretch: 0.15, chinRaise: 0.22, smirkR: 0.0,
    headPitch: 0.14, headRoll: 0.09, headShake: 0.0, headNod: 0.0,
  },
  yn_question: {
    label: 'Yes/No Inquiry (Raised Brows + Wide Eyes + Tilt)',
    browLift: 0.92, browFurrow: 0.0, browSad: 0.0,
    eyeSquint: 0.0, eyeWide: 0.68, eyeDroop: 0.0,
    mouthSmile: 0.08, jawOpen: 0.12, mouthPucker: 0.0, cheekPuff: 0.0,
    noseScrunch: 0.0, lipStretch: 0.0, chinRaise: 0.10, smirkR: 0.0,
    headPitch: 0.18, headRoll: 0.04, headShake: 0.0, headNod: 0.0,
  },
  negation: {
    label: 'Negation (Headshake + Knitted Brow + Frown + Chin Raise)',
    browLift: -0.10, browFurrow: 0.65, browSad: 0.0,
    eyeSquint: 0.25, eyeWide: 0.0, eyeDroop: 0.0,
    mouthSmile: -0.70, jawOpen: 0.0, mouthPucker: 0.10, cheekPuff: 0.0,
    noseScrunch: 0.28, lipStretch: 0.35, chinRaise: 0.45, smirkR: 0.0,
    headPitch: 0.04, headRoll: 0.0, headShake: 0.24, headNod: 0.0,
  },
  affirmation: {
    label: 'Affirmation (Head Nod + Warm Brow + Gentle Smile)',
    browLift: 0.30, browFurrow: 0.0, browSad: 0.0,
    eyeSquint: 0.08, eyeWide: 0.18, eyeDroop: 0.0,
    mouthSmile: 0.50, jawOpen: 0.04, mouthPucker: 0.0, cheekPuff: 0.0,
    noseScrunch: 0.0, lipStretch: 0.0, chinRaise: 0.0, smirkR: 0.16,
    headPitch: 0.0, headRoll: 0.0, headShake: 0.0, headNod: 0.20,
  },
  positive_affect: {
    label: 'Positive Affect (Genuine Smile + Raised Brows)',
    browLift: 0.38, browFurrow: 0.0, browSad: 0.0,
    eyeSquint: 0.18, eyeWide: 0.15, eyeDroop: 0.0,
    mouthSmile: 0.92, jawOpen: 0.14, mouthPucker: 0.0, cheekPuff: 0.15,
    noseScrunch: 0.0, lipStretch: 0.0, chinRaise: 0.0, smirkR: 0.20,
    headPitch: -0.04, headRoll: -0.05, headShake: 0.0, headNod: 0.08,
  },
  negative_affect: {
    label: 'Empathy / Distress (Sad Brow + Nose Scrunch + Lip Stretch)',
    browLift: 0.0, browFurrow: 0.22, browSad: 0.88,
    eyeSquint: 0.18, eyeWide: 0.0, eyeDroop: 0.45,
    mouthSmile: -0.78, jawOpen: 0.08, mouthPucker: 0.0, cheekPuff: 0.0,
    noseScrunch: 0.52, lipStretch: 0.42, chinRaise: 0.35, smirkR: 0.0,
    headPitch: 0.15, headRoll: 0.07, headShake: 0.0, headNod: 0.0,
  },
  intensity_large: {
    label: 'Intensity "CHA" (Puffed Cheeks + Wide Eyes + Open Jaw)',
    browLift: 0.45, browFurrow: 0.35, browSad: 0.0,
    eyeSquint: 0.0, eyeWide: 0.72, eyeDroop: 0.0,
    mouthSmile: 0.0, jawOpen: 0.50, mouthPucker: 0.0, cheekPuff: 0.95,
    noseScrunch: 0.18, lipStretch: 0.0, chinRaise: 0.0, smirkR: 0.0,
    headPitch: -0.05, headRoll: 0.0, headShake: 0.0, headNod: 0.10,
  },
  diminutive_small: {
    label: 'Diminutive "OO" (Pursed Lips + Squint)',
    browLift: 0.10, browFurrow: 0.25, browSad: 0.0,
    eyeSquint: 0.65, eyeWide: 0.0, eyeDroop: 0.0,
    mouthSmile: -0.10, jawOpen: 0.12, mouthPucker: 0.90, cheekPuff: 0.0,
    noseScrunch: 0.12, lipStretch: 0.0, chinRaise: 0.24, smirkR: 0.0,
    headPitch: 0.08, headRoll: 0.05, headShake: 0.0, headNod: 0.0,
  },
};

export class SammyFaceRig {
  constructor(headBone) {
    this.headBone = headBone;
    // Hide the bare skeleton head joint sphere so it never shows inside the open mouth
    this.headBone.children.forEach(c => { if (c.isMesh) c.visible = false; });
    this.group = new THREE.Group();
    this.group.position.set(0, 0.05, 0);
    this.headBone.add(this.group);

    this.state = { ...NMM_PROFILES.neutral };
    this.targetProfile = { ...NMM_PROFILES.neutral };
    this.blinkTimer = 0;
    this.nextBlink = 2.8;
    this.elapsed = 0;

    this._buildHeadAnatomy();
  }

  _buildHeadAnatomy() {
    // 1. Sleek Anatomical Skull Cage + Facial Contour Lines
    const skullMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.095, 20, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e202b, roughness: 0.7, transparent: true, opacity: 0.72 })
    );
    skullMesh.scale.set(0.88, 1.08, 0.96);
    this.group.add(skullMesh);

    const skullWire = new THREE.Mesh(
      new THREE.SphereGeometry(0.096, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x4c4f66, wireframe: true, transparent: true, opacity: 0.28 })
    );
    skullWire.scale.set(0.88, 1.08, 0.96);
    this.group.add(skullWire);

    // Subtle Nose Bridge Triangle
    const nosePts = [
      new THREE.Vector3(0, 0.025, 0.088),
      new THREE.Vector3(0, -0.012, 0.104),
      new THREE.Vector3(-0.011, -0.016, 0.088),
      new THREE.Vector3(0.011, -0.016, 0.088),
      new THREE.Vector3(0, -0.012, 0.104),
    ];
    this.group.add(new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(nosePts),
      new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.65 })
    ));

    // 2. Articulated Eyebrows (Left = +X, Right = -X)
    const browMat = new THREE.MeshStandardMaterial({ color: 0x8b5cf6, emissive: 0x8b5cf6, emissiveIntensity: 0.6, roughness: 0.3 });
    this.brows = {};
    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const pivot = new THREE.Group();
      pivot.position.set(sign * 0.030, 0.036, 0.088);
      const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.0045, 0.026, 6, 8), browMat);
      bar.rotation.z = Math.PI / 2;
      pivot.add(bar);
      this.group.add(pivot);
      this.brows[side] = { pivot, basePos: pivot.position.clone(), sign };
    }

    // 3. Eyes, Pupils & Articulated Eyelids
    this.eyes = {};
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.7 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x2a2d3d, roughness: 0.6 });

    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const socket = new THREE.Group();
      socket.position.set(sign * 0.030, 0.014, 0.082);

      const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 14, 14), scleraMat);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 12, 12), pupilMat);
      pupil.position.set(0, 0, 0.0095);
      eyeBall.add(pupil);
      socket.add(eyeBall);

      // Upper & Lower Eyelid Hemispheres
      const upperLid = new THREE.Mesh(new THREE.SphereGeometry(0.0138, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), lidMat);
      upperLid.rotation.x = -0.7;
      socket.add(upperLid);

      const lowerLid = new THREE.Mesh(new THREE.SphereGeometry(0.0138, 12, 10, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), lidMat);
      lowerLid.rotation.x = 0.7;
      socket.add(lowerLid);

      this.group.add(socket);
      this.eyes[side] = { socket, eyeBall, upperLid, lowerLid };
    }

    // 4. Cheek Puff Nodes
    this.cheeks = {};
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0x475569, transparent: true, opacity: 0.45, roughness: 0.6 });
    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const cm = new THREE.Mesh(new THREE.SphereGeometry(0.020, 12, 12), cheekMat);
      cm.position.set(sign * 0.044, -0.025, 0.068);
      this.group.add(cm);
      this.cheeks[side] = { mesh: cm, basePos: cm.position.clone(), sign };
    }

    // 5. Hinged Lower Jaw Contour & Dynamic 8-Point Mouth Lip Loop
    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, -0.012, 0.020);
    const chinCurve = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.048, -0.018, 0.020),
        new THREE.Vector3(-0.032, -0.062, 0.056),
        new THREE.Vector3( 0.000, -0.074, 0.068),
        new THREE.Vector3( 0.032, -0.062, 0.056),
        new THREE.Vector3( 0.048, -0.018, 0.020),
      ]),
      new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.65 })
    );
    this.jawPivot.add(chinCurve);
    this.group.add(this.jawPivot);

    // 8-point Mouth Lip Loop (LeftCorner -> TopLeft -> TopMid -> TopRight -> RightCorner -> BotRight -> BotMid -> BotLeft -> Close)
    this.mouthPositions = new Float32Array(9 * 3);
    const mouthGeo = new THREE.BufferGeometry();
    mouthGeo.setAttribute('position', new THREE.BufferAttribute(this.mouthPositions, 3));
    this.mouthLine = new THREE.Line(mouthGeo, new THREE.LineBasicMaterial({ color: 0xf472b6, linewidth: 2 }));
    this.group.add(this.mouthLine);

    // Corner spheres for clear smile/frown readability
    const cornerGeo = new THREE.SphereGeometry(0.0038, 8, 8);
    const cornerMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xf472b6, emissiveIntensity: 0.6 });
    this.leftMouthCorner = new THREE.Mesh(cornerGeo, cornerMat);
    this.rightMouthCorner = new THREE.Mesh(cornerGeo, cornerMat);
    this.group.add(this.leftMouthCorner, this.rightMouthCorner);
  }

  setNMM(nmmKey) {
    this.targetProfile = { ...(NMM_PROFILES[nmmKey] || NMM_PROFILES.neutral) };
  }

  update(dt, handTargetWorld = null) {
    this.elapsed += dt;
    const alpha = 1.0 - Math.exp(-12.0 * dt);

    for (const k of Object.keys(this.state)) {
      if (typeof this.state[k] === 'number') {
        this.state[k] += (this.targetProfile[k] - this.state[k]) * alpha;
      }
    }

    // Automatic natural blink
    this.blinkTimer += dt;
    let blinkClose = 0;
    if (this.blinkTimer >= this.nextBlink) {
      const bPhase = (this.blinkTimer - this.nextBlink) / 0.16;
      if (bPhase < 1.0) {
        blinkClose = Math.sin(bPhase * Math.PI);
      } else {
        this.blinkTimer = 0;
        this.nextBlink = 2.6 + Math.random() * 2.2;
      }
    }

    // 1. Update Eyebrows
    for (const side of ['Left', 'Right']) {
      const { pivot, basePos, sign } = this.brows[side];
      const yOff = this.state.browLift * 0.015 - this.state.browFurrow * 0.009 + this.state.browSad * 0.004;
      const xOff = -sign * this.state.browFurrow * 0.006;
      // Z rotation: positive tilts inner corner UP on Left (+X), so furrow tilts inner corner DOWN (-sign)
      const tilt = sign * (this.state.browSad * 0.42 - this.state.browFurrow * 0.35);
      pivot.position.set(basePos.x + xOff, basePos.y + yOff, basePos.z);
      pivot.rotation.z = tilt;
    }

    // 2. Update Eyes & Eyelids
    for (const side of ['Left', 'Right']) {
      const { eyeBall, upperLid, lowerLid } = this.eyes[side];
      if (handTargetWorld) {
        const localLook = this.group.worldToLocal(handTargetWorld.clone());
        const yaw = THREE.MathUtils.clamp(localLook.x * 0.35, -0.28, 0.28);
        const pitch = THREE.MathUtils.clamp(-localLook.y * 0.30, -0.22, 0.22);
        eyeBall.rotation.set(pitch, yaw, 0);
      }
      const upperAngle = -0.85 - this.state.eyeWide * 0.35 + this.state.eyeDroop * 0.45 + this.state.eyeSquint * 0.28 + blinkClose * 0.85;
      const lowerAngle = 0.85 + this.state.eyeWide * 0.25 - this.state.eyeSquint * 0.38 - blinkClose * 0.65;
      upperLid.rotation.x = upperAngle;
      lowerLid.rotation.x = lowerAngle;
    }

    // 3. Update Cheeks
    for (const side of ['Left', 'Right']) {
      const { mesh, basePos, sign } = this.cheeks[side];
      const puff = this.state.cheekPuff;
      mesh.scale.set(1 + puff * 0.55, 1 + puff * 0.35, 1 + puff * 0.75);
      mesh.position.set(basePos.x + sign * puff * 0.009, basePos.y, basePos.z + puff * 0.012);
    }

    // 4. Update Hinged Jaw & Dynamic Lip Loop
    const jawDrop = this.state.jawOpen;
    this.jawPivot.rotation.x = jawDrop * 0.42;

    const w = 0.025 * (1.0 - this.state.mouthPucker * 0.48) + this.state.mouthSmile * 0.006;
    const cornerY = -0.044 + this.state.mouthSmile * 0.011;
    const topY = -0.040 + this.state.mouthPucker * 0.004 + jawDrop * 0.003;
    const botY = -0.048 - jawDrop * 0.020 - this.state.mouthPucker * 0.004;
    const zMouth = 0.088 + this.state.mouthPucker * 0.010;

    const pts = [
      [ w,        cornerY, zMouth - 0.004], // 0 Left corner
      [ w * 0.5,  topY,    zMouth],         // 1 Top left
      [ 0,        topY + 0.002, zMouth + 0.002], // 2 Top mid
      [-w * 0.5,  topY,    zMouth],         // 3 Top right
      [-w,        cornerY, zMouth - 0.004], // 4 Right corner
      [-w * 0.5,  botY,    zMouth],         // 5 Bot right
      [ 0,        botY - 0.002, zMouth + 0.002], // 6 Bot mid
      [ w * 0.5,  botY,    zMouth],         // 7 Bot left
      [ w,        cornerY, zMouth - 0.004], // 8 Close loop
    ];
    for (let i = 0; i < pts.length; i++) {
      this.mouthPositions[i * 3] = pts[i][0];
      this.mouthPositions[i * 3 + 1] = pts[i][1];
      this.mouthPositions[i * 3 + 2] = pts[i][2];
    }
    this.mouthLine.geometry.attributes.position.needsUpdate = true;
    this.leftMouthCorner.position.set(pts[0][0], pts[0][1], pts[0][2]);
    this.rightMouthCorner.position.set(pts[4][0], pts[4][1], pts[4][2]);

    // 5. Return dynamic Head Gesture Euler offsets (shake, nod, tilt) for SammyCanonicalSkeleton
    const shakeYaw = this.state.headShake * Math.sin(this.elapsed * 9.5);
    const nodPitch = this.state.headNod * Math.sin(this.elapsed * 7.5);
    return {
      pitch: this.state.headPitch + nodPitch,
      yaw: shakeYaw,
      roll: this.state.headRoll,
    };
  }
}

/**
 * Attaches high-contrast animated facial expression features (Eyebrows, Eye Irises + Eyelids,
 * Mouth Lip Curve & Corners, Cheek Puffs) directly onto the 3D Human avatar's Head surface
 * so NMM emotions & grammar read unmistakably on the main 3D character!
 */
export class HumanFaceExpressionOverlay {
  constructor(headBone, leftEyeBone = null, rightEyeBone = null) {
    this.headBone = headBone;
    this.group = new THREE.Group();
    this.headBone.add(this.group);

    this.state = { ...NMM_PROFILES.neutral };
    this.targetProfile = { ...NMM_PROFILES.neutral };
    this.blinkTimer = 0;
    this.nextBlink = 2.6;

    // Calibrate eye coordinates directly in targetHead local space
    this.headBone.updateMatrixWorld(true);
    let eyeX = 0.030, eyeY = 0.088, eyeZ = 0.083;
    if (leftEyeBone && rightEyeBone) {
      const pL = new THREE.Vector3(), pR = new THREE.Vector3();
      leftEyeBone.getWorldPosition(pL);
      rightEyeBone.getWorldPosition(pR);
      this.headBone.worldToLocal(pL);
      this.headBone.worldToLocal(pR);
      eyeX = Math.max(0.022, Math.abs(pL.x - pR.x) * 0.5);
      eyeY = (pL.y + pR.y) * 0.5;
      eyeZ = (pL.z + pR.z) * 0.5;
    }
    this.eyeX = eyeX;
    this.eyeY = eyeY;
    this.eyeZ = eyeZ;

    // 1. Sculpted Dark Slate Two-Segment Arched Eyebrows sitting cleanly atop brow ridge surface
    const browMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42 });
    this.brows = {};
    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const pivot = new THREE.Group();
      pivot.position.set(sign * eyeX, eyeY + 0.020, eyeZ + 0.031);
      const innerSeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.0036, 0.015, 6, 8), browMat);
      innerSeg.rotation.z = Math.PI / 2;
      innerSeg.position.set(-sign * 0.007, 0.001, 0.001);
      const outerSeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.0032, 0.014, 6, 8), browMat);
      outerSeg.rotation.z = Math.PI / 2 - sign * 0.22;
      outerSeg.rotation.y = sign * 0.28;
      outerSeg.position.set(sign * 0.008, -0.001, -0.004);
      pivot.add(innerSeg, outerSeg);
      this.group.add(pivot);
      this.brows[side] = { pivot, basePos: pivot.position.clone(), sign };
    }

    // 2. Animated Eye Irises + Upper/Lower Eyelids seated flush on sculpted eye surface
    this.eyes = {};
    const irisMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0xb8c2d1, roughness: 0.52 });
    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const socket = new THREE.Group();
      socket.position.set(sign * eyeX, eyeY + 0.001, eyeZ + 0.021);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 12, 12), irisMat);
      iris.scale.set(1, 1, 0.45);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0020, 8, 8), glintMat);
      glint.position.set(0.0018, 0.0018, 0.0030);
      iris.add(glint);
      socket.add(iris);

      const upperLid = new THREE.Mesh(new THREE.CapsuleGeometry(0.0032, 0.018, 4, 8), lidMat);
      upperLid.rotation.z = Math.PI / 2;
      upperLid.position.set(0, 0.0075, 0.002);
      socket.add(upperLid);

      this.group.add(socket);
      this.eyes[side] = { socket, iris, upperLid };
    }

    // 3. Sculpted Expressive Mouth Lip Contour (smooth upper + lower lip arcs sitting cleanly over sculpted lips)
    const lipMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.42 });
    this.lipDots = [];
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(i === 0 || i === 4 ? 0.0028 : 0.0024, 8, 8), lipMat);
      this.group.add(m);
      this.lipDots.push(m);
    }
    this.mouthPositions = new Float32Array(9 * 3);
    const mouthGeo = new THREE.BufferGeometry();
    mouthGeo.setAttribute('position', new THREE.BufferAttribute(this.mouthPositions, 3));
    this.mouthLine = new THREE.Line(mouthGeo, new THREE.LineBasicMaterial({ color: 0xbe123c, linewidth: 2 }));
    this.group.add(this.mouthLine);

    // 4. Subtle Cheek Puff Highlights ("CHA")
    this.cheeks = {};
    const cheekMat = new THREE.MeshStandardMaterial({ color: 0xf472b6, transparent: true, opacity: 0.0, roughness: 0.7 });
    for (const side of ['Left', 'Right']) {
      const sign = side === 'Left' ? 1 : -1;
      const cm = new THREE.Mesh(new THREE.SphereGeometry(0.015, 10, 10), cheekMat.clone());
      cm.position.set(sign * (eyeX + 0.012), eyeY - 0.044, eyeZ + 0.016);
      this.group.add(cm);
      this.cheeks[side] = { mesh: cm, basePos: cm.position.clone(), sign };
    }
  }

  setNMM(nmmKey) {
    this.targetProfile = { ...(NMM_PROFILES[nmmKey] || NMM_PROFILES.neutral) };
  }

  detach() {
    if (this.group.parent) this.group.parent.remove(this.group);
  }

  update(dt, handTargetWorld = null) {
    const alpha = 1.0 - Math.exp(-12.0 * dt);
    for (const k of Object.keys(this.state)) {
      if (typeof this.state[k] === 'number') {
        this.state[k] += (this.targetProfile[k] - this.state[k]) * alpha;
      }
    }

    this.blinkTimer += dt;
    let blinkClose = 0;
    if (this.blinkTimer >= this.nextBlink) {
      const bPhase = (this.blinkTimer - this.nextBlink) / 0.16;
      if (bPhase < 1.0) blinkClose = Math.sin(bPhase * Math.PI);
      else { this.blinkTimer = 0; this.nextBlink = 2.6 + Math.random() * 2.0; }
    }

    for (const side of ['Left', 'Right']) {
      const { pivot, basePos, sign } = this.brows[side];
      const yOff = this.state.browLift * 0.012 - this.state.browFurrow * 0.008 + this.state.browSad * 0.004;
      const xOff = -sign * this.state.browFurrow * 0.005;
      pivot.position.set(basePos.x + xOff, basePos.y + yOff, basePos.z);
      pivot.rotation.z = sign * (this.state.browSad * 0.42 - this.state.browFurrow * 0.35);

      const { iris, upperLid } = this.eyes[side];
      if (handTargetWorld) {
        const localLook = this.group.worldToLocal(handTargetWorld.clone());
        iris.position.x = THREE.MathUtils.clamp(localLook.x * 0.012, -0.004, 0.004);
        iris.position.y = THREE.MathUtils.clamp((localLook.y - this.eyeY) * 0.010, -0.003, 0.003);
      }
      const squint = Math.max(blinkClose, this.state.eyeSquint * 0.55 + this.state.eyeDroop * 0.45);
      upperLid.position.y = 0.0075 - squint * 0.0075 + this.state.eyeWide * 0.0025;

      const { mesh, basePos: cBase, sign: cSign } = this.cheeks[side];
      const puff = this.state.cheekPuff;
      mesh.material.opacity = puff * 0.22;
      mesh.scale.set(1 + puff * 0.5, 1 + puff * 0.35, 1 + puff * 0.7);
      mesh.position.set(cBase.x + cSign * puff * 0.008, cBase.y, cBase.z + puff * 0.012);
    }

    const mY = this.eyeY - 0.068;
    const mZ = this.eyeZ + 0.036 + this.state.mouthPucker * 0.008;
    const w = 0.020 * (1.0 - this.state.mouthPucker * 0.45) + this.state.mouthSmile * 0.005;
    const cornerY = mY + this.state.mouthSmile * 0.009;
    const topY = mY + 0.003 + this.state.mouthPucker * 0.003;
    const botY = mY - 0.003 - this.state.jawOpen * 0.016 - this.state.mouthPucker * 0.003;

    const pts = [
      [ w, cornerY, mZ - 0.006],
      [ w * 0.5, topY, mZ - 0.001],
      [ 0, topY + 0.002, mZ + 0.002],
      [-w * 0.5, topY, mZ - 0.001],
      [-w, cornerY, mZ - 0.006],
      [-w * 0.5, botY, mZ - 0.001],
      [ 0, botY - 0.002, mZ + 0.002],
      [ w * 0.5, botY, mZ - 0.001],
      [ w, cornerY, mZ - 0.006],
    ];
    for (let i = 0; i < 9; i++) {
      this.lipDots[i].position.set(pts[i][0], pts[i][1], pts[i][2]);
      this.mouthPositions[i * 3] = pts[i][0];
      this.mouthPositions[i * 3 + 1] = pts[i][1];
      this.mouthPositions[i * 3 + 2] = pts[i][2];
    }
    this.mouthLine.geometry.attributes.position.needsUpdate = true;
  }
}

/**
 * Vertex Shape-Key Facial Expression Driver for GLB avatars with morph targets
 * (e.g., assets/sammy_human_morph.glb). Maps ASL NMM_PROFILES smoothly into
 * anatomical brow, eye, mouth, jaw, and cheek blendshapes with natural blinking.
 */
export class MorphTargetFaceDriver {
  constructor(morphMeshes = [], leftEyeBone = null, rightEyeBone = null) {
    this.morphMeshes = morphMeshes.filter(m => m?.morphTargetDictionary && m?.morphTargetInfluences);
    this.leftEyeBone = leftEyeBone;
    this.rightEyeBone = rightEyeBone;
    this.state = { ...NMM_PROFILES.neutral };
    this.target = { ...NMM_PROFILES.neutral };
    this.blinkTimer = 0;
    this.nextBlink = 2.8;
    this.microTime = 0.4;
    this.leftEyeRest = leftEyeBone ? leftEyeBone.quaternion.clone() : null;
    this.rightEyeRest = rightEyeBone ? rightEyeBone.quaternion.clone() : null;

    // 2nd-order Damped Spring-Pendulum Hair Physics state driven by Head velocity & bounce
    this.hairPhys = {
      pos: new THREE.Vector3(0, 0, 0),
      vel: new THREE.Vector3(0, 0, 0),
      prevHeadPos: null,
      prevHeadQuat: null,
    };
  }

  setNMM(profileName) {
    const p = typeof profileName === 'string'
      ? (NMM_PROFILES[profileName] || NMM_PROFILES.neutral)
      : (profileName || NMM_PROFILES.neutral);
    this.target = { ...NMM_PROFILES.neutral, ...p };
  }

  update(dt, handTargetWorld = null, biomech = null, faceOverride = null) {
    this.microTime += dt;
    const lerpAmt = Math.min(1, dt * 11.0);
    for (const k of Object.keys(this.state)) {
      const ov = faceOverride && faceOverride[k] !== undefined ? faceOverride[k] : this.target[k];
      this.state[k] += ((ov ?? 0) - this.state[k]) * lerpAmt;
    }

    this.blinkTimer += dt;
    let blinkClose = 0;
    if (this.blinkTimer >= this.nextBlink) {
      const bElapsed = this.blinkTimer - this.nextBlink;
      if (bElapsed < 0.16) {
        blinkClose = Math.sin((bElapsed / 0.16) * Math.PI);
      } else {
        this.blinkTimer = 0;
        this.nextBlink = 2.4 + Math.random() * 2.5;
      }
    }

    // Step Secondary Hair Spring-Pendulum Physics from live Head linear + angular inertia + subtle breeze
    const headBone = this.leftEyeBone?.parent || this.morphMeshes[0]?.skeleton?.bones?.find(b => /head/i.test(b.name)) || null;
    const hDt = Math.min(0.035, Math.max(0.004, dt));
    let headForceX = Math.sin(this.microTime * 1.15) * 0.45;
    let headForceY = 0;
    let headForceZ = Math.cos(this.microTime * 0.85) * 0.35;
    if (headBone) {
      const pCur = new THREE.Vector3();
      const qCur = new THREE.Quaternion();
      headBone.getWorldPosition(pCur);
      headBone.getWorldQuaternion(qCur);
      if (this.hairPhys.prevHeadPos && this.hairPhys.prevHeadQuat) {
        const dp = pCur.clone().sub(this.hairPhys.prevHeadPos).divideScalar(hDt);
        const qDelta = qCur.clone().multiply(this.hairPhys.prevHeadQuat.clone().invert());
        if (qDelta.w < 0) qDelta.set(-qDelta.x, -qDelta.y, -qDelta.z, -qDelta.w);
        headForceX += THREE.MathUtils.clamp(-dp.x * 16.0 - qDelta.z * 22.0 / hDt * 0.08, -14, 14);
        headForceY += THREE.MathUtils.clamp(Math.abs(dp.y) * 14.0 + Math.abs(qDelta.x) * 28.0, 0, 14);
        headForceZ += THREE.MathUtils.clamp(-dp.z * 16.0 + qDelta.x * 26.0 / hDt * 0.08, -14, 14);
      }
      if (!this.hairPhys.prevHeadPos) this.hairPhys.prevHeadPos = new THREE.Vector3();
      if (!this.hairPhys.prevHeadQuat) this.hairPhys.prevHeadQuat = new THREE.Quaternion();
      this.hairPhys.prevHeadPos.copy(pCur);
      this.hairPhys.prevHeadQuat.copy(qCur);
    }
    const kHair = 58.0, cHair = 8.2;
    const hp = this.hairPhys.pos, hv = this.hairPhys.vel;
    hv.x += (headForceX - kHair * hp.x - cHair * hv.x) * hDt;
    hv.y += (headForceY - kHair * hp.y - cHair * hv.y) * hDt;
    hv.z += (headForceZ - kHair * hp.z - cHair * hv.z) * hDt;
    hp.addScaledVector(hv, hDt).clampLength(0, 1.35);

    const breathVal = biomech?.breath ?? (0.5 + 0.5 * Math.sin(this.microTime * 1.65));
    const microBrow = 0.03 * Math.sin(this.microTime * 1.9);

    const bRaise = THREE.MathUtils.clamp(Math.max(0, (faceOverride?.browRaise ?? this.state.browLift) + microBrow), 0, 1);
    const bFurrow = THREE.MathUtils.clamp(Math.max(0, faceOverride?.browFurrow ?? this.state.browFurrow), 0, 1);
    const bSad = THREE.MathUtils.clamp(Math.max(0, faceOverride?.browSad ?? this.state.browSad), 0, 1);
    const eBlink = THREE.MathUtils.clamp(Math.max(blinkClose, faceOverride?.eyeBlink ?? 0), 0, 1);
    const eSquint = THREE.MathUtils.clamp((faceOverride?.eyeSquint ?? this.state.eyeSquint) + this.state.eyeDroop * 0.65 - this.state.eyeWide * 0.25, 0, 1);
    const eWide = THREE.MathUtils.clamp(faceOverride?.eyeWide ?? this.state.eyeWide, 0, 1);
    const mSmile = THREE.MathUtils.clamp(faceOverride?.mouthSmile ?? this.state.mouthSmile, 0, 1);
    const mFrown = THREE.MathUtils.clamp(-(faceOverride?.mouthSmile ?? this.state.mouthSmile), 0, 1);
    const jOpen = THREE.MathUtils.clamp((faceOverride?.jawOpen ?? this.state.jawOpen) + breathVal * 0.025, 0, 1);

    const weights = {
      browRaise: bRaise,
      browFurrow: bFurrow,
      browSad: bSad,
      eyeBlink: eBlink,
      eyeSquint: eSquint,
      eyeWide: eWide,
      mouthSmile: mSmile,
      mouthFrown: mFrown,
      jawOpen: jOpen,
      mouthPucker: THREE.MathUtils.clamp(this.state.mouthPucker, 0, 1),
      cheekPuff: THREE.MathUtils.clamp(this.state.cheekPuff, 0, 1),
      noseScrunch: THREE.MathUtils.clamp(this.state.noseScrunch, 0, 1),
      lipStretch: THREE.MathUtils.clamp(this.state.lipStretch, 0, 1),
      chinRaise: THREE.MathUtils.clamp(this.state.chinRaise, 0, 1),
      smirkR: THREE.MathUtils.clamp(this.state.smirkR, 0, 1),
      chestInhale: THREE.MathUtils.clamp(breathVal, 0, 1),
      shoulderFlexR: THREE.MathUtils.clamp(biomech?.reachR || 0, 0, 1),
      shoulderFlexL: THREE.MathUtils.clamp(biomech?.reachL || 0, 0, 1),
      elbowFlexR: THREE.MathUtils.clamp(biomech?.elbowFlexR || 0, 0, 1),
      elbowFlexL: THREE.MathUtils.clamp(biomech?.elbowFlexL || 0, 0, 1),
      shoulderUpR: THREE.MathUtils.clamp(biomech?.shoulderUpR || 0, 0, 1),
      shoulderUpL: THREE.MathUtils.clamp(biomech?.shoulderUpL || 0, 0, 1),
      hairSwayR: THREE.MathUtils.clamp(hp.x, 0, 1),
      hairSwayL: THREE.MathUtils.clamp(-hp.x, 0, 1),
      hairPitchF: THREE.MathUtils.clamp(hp.z, 0, 1),
      hairBounceY: THREE.MathUtils.clamp(Math.abs(hp.y) + breathVal * 0.08, 0, 1),
      // Standard Apple ARKit / ReadyPlayerMe aliases
      browDownLeft: bFurrow,
      browDownRight: bFurrow,
      browInnerUp: Math.min(1, bRaise * 0.85 + bSad * 0.9),
      browOuterUpLeft: bRaise,
      browOuterUpRight: bRaise,
      eyeBlinkLeft: eBlink,
      eyeBlinkRight: eBlink,
      eyeSquintLeft: eSquint,
      eyeSquintRight: eSquint,
      eyeWideLeft: eWide,
      eyeWideRight: eWide,
      mouthSmileLeft: mSmile * 0.85,
      mouthSmileRight: mSmile * 0.85,
      mouthFrownLeft: mFrown * 0.85,
      mouthFrownRight: mFrown * 0.85,
      noseSneerLeft: THREE.MathUtils.clamp(this.state.noseScrunch, 0, 1),
      noseSneerRight: THREE.MathUtils.clamp(this.state.noseScrunch, 0, 1),
      mouthStretchLeft: THREE.MathUtils.clamp(this.state.lipStretch, 0, 1),
      mouthStretchRight: THREE.MathUtils.clamp(this.state.lipStretch, 0, 1),
    };

    for (const mesh of this.morphMeshes) {
      const dict = mesh.morphTargetDictionary;
      const inf = mesh.morphTargetInfluences;
      for (const [key, val] of Object.entries(weights)) {
        const idx = dict[key];
        if (idx !== undefined) inf[idx] = val;
      }
    }

    if (handTargetWorld && this.leftEyeBone && this.rightEyeBone && this.leftEyeRest && this.rightEyeRest) {
      const head = this.leftEyeBone.parent;
      if (head) {
        // Saccadic conversational eye engagement: blends attention smoothly between addressee & active signing hand
        const glanceToHand = 0.45 + 0.35 * Math.sin(this.microTime * 1.3);
        const localLook = head.worldToLocal(handTargetWorld.clone());
        const yaw = THREE.MathUtils.clamp(localLook.x * 0.14 * glanceToHand, -0.09, 0.09);
        const pitch = THREE.MathUtils.clamp((0.06 - localLook.y) * 0.10 * glanceToHand, -0.07, 0.07);
        const lookQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        this.leftEyeBone.quaternion.copy(this.leftEyeRest).multiply(lookQ);
        this.rightEyeBone.quaternion.copy(this.rightEyeRest).multiply(lookQ);
      }
    }
  }

  detach() {
    for (const mesh of this.morphMeshes) {
      if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.fill(0);
    }
  }
}
