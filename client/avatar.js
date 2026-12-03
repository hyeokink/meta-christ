import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fabricMat, scaleUV } from './fabric.js';
import { taperedTube, spikyHairSet, brimGeometry, bowGeometries } from './hairParts.js';

export const DEFAULT_CONFIG = {
  "headScale": 1,
  "headRoundness": 0.96,
  "headWidth": 0.66,
  "headHeight": 0.78,
  "headDepth": 0.7,
  "headTopWidth": 1.02,
  "headUpperMidWidth": 1.03,
  "headMidWidth": 0.96,
  "headLowerMidWidth": 1.02,
  "headBotWidth": 0.89,
  "hairStyle": "long",
  "bangStyle": "slit",
  "bangLength": 0.48,
  "bangSlits": 5,
  "bangGap": 15,
  "bangAsym": 0.1,
  "hairLength": 0.31,
  "hairThickness": 0.018,
  "hairStripeCount": 0,
  "hairStripeColor": "#261812",
  "hairColor": "#3b2820",
  "eyeStyle": "sparkle",
  "eyeSize": 1,
  "eyeScaleX": 0.92,
  "eyeScaleY": 1.22,
  "eyeSpacing": 0.36,
  "eyeY": 0.535,
  "eyeTilt": 0,
  "eyeOutlineSize": 1.15,
  "eyeOutlineThickness": 0.006,
  "eyeOutlineColor": "#1e120b",
  "eyeScleraColor": "#ffffff",
  "eyeIrisSize": 0.65,
  "eyeColor": "#3a2318",
  "eyeIrisRimColor": "#1e120b",
  "eyeIrisRimThickness": 0.004,
  "eyePupilSize": 0.35,
  "eyePupilColor": "#000000",
  "showBrows": true,
  "browThickness": 1,
  "browTilt": -0.02,
  "showCheeks": true,
  "cheekSize": 1,
  "cheekColor": "#fca5a5",
  "noseStyle": "button",
  "noseSize": 0.95,
  "noseScaleX": 1.2,
  "noseScaleY": 0.85,
  "noseY": 0.57,
  "noseZ": 0.015,
  "noseColor": "#f3b394", // 피부색보다 살짝 진한 살구색 (예전 #f97316 은 너무 빨갰음)
  "mouthStyle": "smile",
  "mouthSize": 1,
  "mouthScaleY": 1,
  "mouthY": 0.64,
  "mouthColor": "#3a2318",
  "earStyle": "round",
  "earSize": 0.84,
  "earY": -0.035,
  "earXOffset": 0,
  "torsoRoundness": 0.95,
  "torsoWidth": 0.39,
  "torsoHeight": 0.34,
  "torsoDepth": 0.35,
  "torsoTopWidth": 0.95,
  "torsoUpperMidWidth": 0.98,
  "torsoMidWidth": 1,
  "torsoLowerMidWidth": 1.03,
  "torsoBotWidth": 1.05,
  "pelvisRoundness": 0.27,
  "pelvisWidth": 0.38,
  "pelvisHeight": 0.12,
  "pelvisDepth": 0.33,
  "pelvisTopWidth": 0.94,
  "pelvisMidWidth": 0.92,
  "pelvisBotWidth": 0.84,
  "pelvisColor": "#1e1d20",
  "torsoPelvisGap": -0.025,
  "pelvisLegGap": -0.01,
  "armLength": 0.25,
  "armThickness": 0.06,
  "handSize": 0.068,
  "handShape": "sphere",
  "legLength": 0.32,
  "legThickness": 0.063,
  "legSpacing": 0.095,
  "footSize": 0.075,
  "footShape": "sneaker",
  "topWidth": 1.02,
  "topLength": 1,
  "sleeveLength": 0.92,
  "sleeveWidth": 1.02,
  "collarStyle": "round",
  "scarfSize": 1.34,
  "showPocket": false,
  "topColor": "#1e1d20",
  "collarColor": "#f8fafc",
  "bottomType": "pants",
  "pantLength": 0.95,
  "pantTopWidth": 1.05,
  "pantBotWidth": 0.95,
  "pantCuff": false,
  "skirtLength": 0.28,
  "skirtTopWidth": 0.21,
  "skirtMidWidth": 0.26,
  "skirtBotWidth": 0.32,
  "skirtPleats": 0.3,
  "bottomColor": "#1e1d20",
  "skinColor": "#ffd9be",
  "shoeColor": "#3b281c",
  "waistTie": "none",
  "waistTieColor": "#4d7c0f",
  "backpack": false,
  "backpackColor": "#1d4ed8",
  "glasses": "none",
  "hat": "none",
  "hatColor": "#ef4444"
};

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

function eval5PointScale(t, sTop, sUpMid, sMid, sLowMid, sBot) {
  const pts = [sBot, sLowMid, sMid, sUpMid, sTop];
  const u = Math.max(0, Math.min(4, (t + 1) * 2));
  const idx = Math.min(3, Math.floor(u));
  const localT = u - idx;
  return Math.max(0.15, catmullRom(pts[Math.max(0, idx - 1)], pts[idx], pts[Math.min(4, idx + 1)], pts[Math.min(4, idx + 2)], localT));
}

export function evalLoftedPoint(theta, phi, params, offset = 0) {
  const { w, h, d, roundness, topS, upMidS, midS, lowMidS, botS } = params;
  const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
  const sx = sinPhi * Math.sin(theta), sy = cosPhi, sz = sinPhi * Math.cos(theta);
  const maxAbs = Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz), 1e-6);
  const r = Math.max(0, Math.min(1, roundness));
  const x0 = (sx / maxAbs) * (1 - r) + sx * r;
  const y0 = (sy / maxAbs) * (1 - r) + sy * r;
  const z0 = (sz / maxAbs) * (1 - r) + sz * r;
  const xzScale = eval5PointScale(y0, topS, upMidS, midS, lowMidS, botS);
  const px = x0 * (w * 0.5) * xzScale, py = y0 * (h * 0.5), pz = z0 * (d * 0.5) * xzScale;
  if (offset === 0) return new THREE.Vector3(px, py, pz);
  const len = Math.hypot(px, py, pz) || 1;
  return new THREE.Vector3(px + (px / len) * offset, py + (py / len) * offset, pz + (pz / len) * offset);
}

export function createLoftedPatchGeometry(thetaCenter, thetaSpan, phiStart, phiLength, params, offset = 0, thetaSegs = 36, phiSegs = 24) {
  const positions = [], uvs = [], indices = [];
  for (let iy = 0; iy <= phiSegs; iy++) {
    const v = iy / phiSegs, phi = phiStart + v * phiLength;
    for (let ix = 0; ix <= thetaSegs; ix++) {
      const u = ix / thetaSegs, theta = thetaCenter - thetaSpan / 2 + u * thetaSpan;
      const pt = evalLoftedPoint(theta, phi, params, offset);
      positions.push(pt.x, pt.y, pt.z);
      uvs.push(u, 1 - v);
    }
  }
  const rowStride = thetaSegs + 1;
  for (let iy = 0; iy < phiSegs; iy++) {
    for (let ix = 0; ix < thetaSegs; ix++) {
      const a = iy * rowStride + ix, b = a + 1, c = (iy + 1) * rowStride + ix, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createThickLoftedPatchGeometry(thetaCenter, thetaSpan, phiStart, phiLength, params, innerOffset, thickness, thetaSegs = 32, phiSegs = 14, single = false) {
  const outerOffset = innerOffset + Math.max(0.002, thickness);
  const positions = [], uvs = [], indices = [];
  const rowStride = thetaSegs + 1, gridCount = rowStride * (phiSegs + 1);
  for (let pass = 0; pass < 2; pass++) {
    const off = pass === 0 ? outerOffset : innerOffset;
    for (let iy = 0; iy <= phiSegs; iy++) {
      const v = iy / phiSegs, phi = phiStart + v * phiLength;
      for (let ix = 0; ix <= thetaSegs; ix++) {
        const u = ix / thetaSegs, theta = thetaCenter - thetaSpan / 2 + u * thetaSpan;
        const pt = evalLoftedPoint(theta, phi, params, off);
        positions.push(pt.x, pt.y, pt.z);
        uvs.push(u, 1 - v);
      }
    }
  }
  for (let iy = 0; iy < phiSegs; iy++) {
    for (let ix = 0; ix < thetaSegs; ix++) {
      const a = iy * rowStride + ix, b = a + 1, c = (iy + 1) * rowStride + ix, d = c + 1;
      indices.push(a, c, b, b, c, d);
      if (single) continue;
      const ia = gridCount + a, ib = gridCount + b, ic = gridCount + c, id = gridCount + d;
      indices.push(ia, ib, ic, ib, id, ic);
    }
  }
  const botRow = phiSegs * rowStride;
  for (let ix = 0; ix < thetaSegs && !single; ix++) {
    const o1 = botRow + ix, o2 = o1 + 1, i1 = gridCount + o1, i2 = gridCount + o2;
    indices.push(o1, i1, o2, o2, i1, i2);
    const to1 = ix, to2 = ix + 1, ti1 = gridCount + to1, ti2 = gridCount + to2;
    indices.push(to1, to2, ti1, to2, ti2, ti1);
  }
  for (let iy = 0; iy < phiSegs && !single; iy++) {
    const lo1 = iy * rowStride, lo2 = (iy + 1) * rowStride, li1 = gridCount + lo1, li2 = gridCount + lo2;
    indices.push(lo1, li1, lo2, lo2, li1, li2);
    const ro1 = iy * rowStride + thetaSegs, ro2 = (iy + 1) * rowStride + thetaSegs, ri1 = gridCount + ro1, ri2 = gridCount + ro2;
    indices.push(ro1, ro2, ri1, ro2, ri2, ri1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createThickFrontBangGeometry(params, innerOffset, thickness, bangStyle, bangLength, bangSlits, bangGap, bangAsym, q = 1, single = false) {
  const N = Math.max(1, Math.min(20, Math.round(bangSlits)));
  const thetaSegs = Math.max(q < 1 ? 48 : 120, Math.round(Math.max(120, N * 16) * q)), phiSegs = Math.max(6, Math.round(14 * q));
  const thetaSpan = Math.PI * 0.86, phiStart = Math.PI * 0.14, phiTop = Math.PI * 0.20, phiBottom = Math.PI * Math.max(0.22, bangLength);
  const gapRatio = Math.max(0, Math.min(1, bangGap / 100));
  const outerOffset = innerOffset + Math.max(0.002, thickness);
  const positions = [], uvs = [], indices = [];
  const rowStride = thetaSegs + 1, gridCount = rowStride * (phiSegs + 1);

  const getPhiEnd = (u) => {
    if (bangStyle === 'slit') {
      const shifted = (u - bangAsym) * N;
      const frac = shifted - Math.floor(shifted);
      const distFromCenter = Math.abs(frac - 0.5) * 2;
      const cut = gapRatio <= 0.001 ? 0 : Math.max(0, 1 - distFromCenter / gapRatio);
      return phiBottom - cut * (phiBottom - phiTop);
    } else if (bangStyle === 'parted') {
      const uPart = Math.max(0.1, Math.min(0.9, 0.5 + bangAsym * 0.4));
      const dist = u <= uPart ? (uPart - u) / uPart : (u - uPart) / (1 - uPart);
      return phiTop + Math.pow(Math.min(1, dist), 0.78) * (phiBottom - phiTop);
    }
    return phiBottom;
  };

  for (let pass = 0; pass < 2; pass++) {
    const off = pass === 0 ? outerOffset : innerOffset;
    for (let iy = 0; iy <= phiSegs; iy++) {
      const v = iy / phiSegs;
      for (let ix = 0; ix <= thetaSegs; ix++) {
        const u = ix / thetaSegs, theta = -thetaSpan / 2 + u * thetaSpan;
        const phi = phiStart + v * Math.max(0.02, getPhiEnd(u) - phiStart);
        const pt = evalLoftedPoint(theta, phi, params, off);
        positions.push(pt.x, pt.y, pt.z);
        uvs.push(u, 1 - v);
      }
    }
  }
  for (let iy = 0; iy < phiSegs; iy++) {
    for (let ix = 0; ix < thetaSegs; ix++) {
      const a = iy * rowStride + ix, b = a + 1, c = (iy + 1) * rowStride + ix, d = c + 1;
      indices.push(a, c, b, b, c, d);
      if (single) continue;
      const ia = gridCount + a, ib = gridCount + b, ic = gridCount + c, id = gridCount + d;
      indices.push(ia, ib, ic, ib, id, ic);
    }
  }
  const botRow = phiSegs * rowStride;
  for (let ix = 0; ix < thetaSegs && !single; ix++) {
    const o1 = botRow + ix, o2 = o1 + 1, i1 = gridCount + o1, i2 = gridCount + o2;
    indices.push(o1, i1, o2, o2, i1, i2);
  }
  for (let iy = 0; iy < phiSegs && !single; iy++) {
    const lo1 = iy * rowStride, lo2 = (iy + 1) * rowStride, li1 = gridCount + lo1, li2 = gridCount + lo2;
    indices.push(lo1, li1, lo2, lo2, li1, li2);
    const ro1 = iy * rowStride + thetaSegs, ro2 = (iy + 1) * rowStride + thetaSegs, ri1 = gridCount + ro1, ri2 = gridCount + ro2;
    indices.push(ro1, ro2, ri1, ro2, ri2, ri1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createHairStripeTexture(baseColor, stripeColor, stripeCount) {
  if (!stripeCount || stripeCount <= 0 || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = stripeColor;
  const step = canvas.width / stripeCount;
  const lineW = Math.max(1.5, Math.min(6, step * 0.16));
  for (let i = 0; i < stripeCount; i++) ctx.fillRect(i * step + step * 0.5 - lineW * 0.5, 0, lineW, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createSkirtGeometry(length, topW, midW, botW, pleats, roundness, depthRatio = 0.85, radialSegs = 36, heightSegs = 14) {
  const positions = [], uvs = [], indices = [];
  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs, t = 1 - 2 * v;
    const rBase = Math.max(0.08, 0.5 * t * (t - 1) * botW + (1 - t * t) * midW + 0.5 * t * (t + 1) * topW);
    const y = -v * length;
    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs, theta = u * Math.PI * 2;
      const sx = Math.sin(theta), sz = Math.cos(theta), maxAbs = Math.max(Math.abs(sx), Math.abs(sz), 1e-6);
      const r = Math.max(0, Math.min(1, roundness));
      const rx = (sx / maxAbs) * (1 - r) + sx * r, rz = (sz / maxAbs) * (1 - r) + sz * r;
      const pleat = pleats > 0 ? Math.sin(theta * 14) * 0.015 * pleats * v : 0;
      positions.push(rx * (rBase + pleat), y, rz * (rBase * depthRatio + pleat));
      uvs.push(u, 1 - v);
    }
  }
  const rowStride = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * rowStride + ix, b = a + 1, c = (iy + 1) * rowStride + ix, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}


export function createShirtGeometry(torsoParams, shirtWidthScale, shirtLengthScale, radialSegs = 28, heightSegs = 18) {
  const { w, h, d, roundness, topS, upMidS, midS, lowMidS, botS } = torsoParams;
  const shirtH = h * Math.max(0.05, shirtLengthScale);
  const topY = h * 0.5 + 0.008;
  const clearance = 0.012;
  const positions = [], uvs = [], indices = [];

  for (let iy = 0; iy <= heightSegs; iy++) {
    const v = iy / heightSegs;
    const y = topY - v * shirtH;
    const tTorso = Math.max(-1, Math.min(1, y / (h * 0.5)));
    const xzScale = eval5PointScale(tTorso, topS, upMidS, midS, lowMidS, botS);
    const neckCap = v === 0 ? 0.55 : 1.0;

    for (let ix = 0; ix <= radialSegs; ix++) {
      const u = ix / radialSegs;
      const theta = u * Math.PI * 2;
      const sx = Math.sin(theta), sz = Math.cos(theta);
      const maxAbs = Math.max(Math.abs(sx), Math.abs(sz), 1e-6);
      const r = Math.max(0, Math.min(1, roundness));
      const rx = (sx / maxAbs) * (1 - r) + sx * r;
      const rz = (sz / maxAbs) * (1 - r) + sz * r;

      const px = rx * ((w * 0.5) * xzScale * shirtWidthScale + clearance) * neckCap;
      const pz = rz * ((d * 0.5) * xzScale * shirtWidthScale + clearance) * neckCap;
      positions.push(px, y, pz);
      uvs.push(u, 1 - v);
    }
  }

  const rowStride = radialSegs + 1;
  for (let iy = 0; iy < heightSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * rowStride + ix, b = a + 1, c = (iy + 1) * rowStride + ix, dIdx = c + 1;
      indices.push(a, c, b, b, c, dIdx);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createRoundedSleeveGeometry(rTop, rBot, length, radialSegs = 16) {
  const pts = [];
  const capH = Math.min(length * 0.45, rTop * 0.85), shaftTopY = -capH;
  pts.push(new THREE.Vector2(0, -length), new THREE.Vector2(rBot, -length), new THREE.Vector2(rTop, shaftTopY));
  for (let i = 1; i <= 7; i++) {
    const a = (i / 7) * (Math.PI / 2);
    pts.push(new THREE.Vector2(rTop * Math.cos(a), shaftTopY + capH * Math.sin(a)));
  }
  return new THREE.LatheGeometry(pts, radialSegs);
}

function createHemiEarGeometry(radius) {
  const pts = [], bevel = radius * 0.22;
  pts.push(new THREE.Vector2(0, 0), new THREE.Vector2(radius - bevel, 0));
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    pts.push(new THREE.Vector2((radius - bevel) + bevel * Math.sin(a), -bevel * (1 - Math.cos(a))));
  }
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    pts.push(new THREE.Vector2(radius * Math.cos(a), -bevel - (radius * 0.65) * Math.sin(a)));
  }
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createRoundedBarMesh(length, radius, mat) {
  const g = new THREE.Group();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, Math.max(0.005, length), 12), mat);
  cyl.rotation.z = Math.PI / 2;
  g.add(cyl);
  [-1, 1].forEach((s) => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 10), mat);
    cap.position.x = s * length * 0.5;
    g.add(cap);
  });
  return g;
}

export function createAvatar(overrides = {}) {
  const cfg = { ...DEFAULT_CONFIG, ...overrides };
  const avatar = new THREE.Group();
  const legTopY = cfg.legLength + 0.05 + 0.0265; // +0.0265: 발바닥이 정확히 바닥(y=0)에 닿게 보정
  const pelvisCenterY = legTopY + cfg.pelvisLegGap + cfg.pelvisHeight * 0.5;
  const HIP = pelvisCenterY + cfg.pelvisHeight * 0.5 + cfg.torsoPelvisGap;

  const upper = new THREE.Group();
  upper.position.set(0, HIP, 0);
  avatar.add(upper);

  const eyes = [], eyeShines = [];
  const hairTex = createHairStripeTexture(cfg.hairColor, cfg.hairStripeColor, cfg.hairStripeCount);
  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skinColor, roughness: 0.62 });
  // 머리카락: 줄무늬를 따로 지정하지 않으면 가닥이 보이는 결 무늬 + 윤기 (예전엔 단색이었음)
  const hairMat = hairTex
    ? new THREE.MeshStandardMaterial({ color: '#ffffff', map: hairTex, roughness: 0.68, side: THREE.DoubleSide })
    : fabricMat(cfg.hairColor, 'hair', { side: THREE.DoubleSide });
  const topMat = fabricMat(cfg.topColor, 'knit', { side: THREE.DoubleSide }); // 상의: 니트 질감
  const collarMat = new THREE.MeshStandardMaterial({ color: cfg.collarColor, roughness: 0.62 });
  const pelvisMat = fabricMat(cfg.pelvisColor, 'denim');
  const bottomMat = fabricMat(cfg.bottomColor, cfg.bottomType === 'pants' ? 'denim' : 'wool', { side: THREE.DoubleSide }); // 바지: 데님 / 치마: 울
  const shoeMat = new THREE.MeshStandardMaterial({ color: cfg.shoeColor, roughness: 0.58 });
  const shoeSoleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.7 });
  const cheekMat = new THREE.MeshBasicMaterial({ color: cfg.cheekColor });
  const eyeOutlineMat = new THREE.MeshBasicMaterial({ color: cfg.eyeOutlineColor });
  const eyeScleraMat = new THREE.MeshBasicMaterial({ color: cfg.eyeScleraColor });
  const eyeIrisRimMat = new THREE.MeshBasicMaterial({ color: cfg.eyeIrisRimColor });
  const eyeDarkMat = new THREE.MeshBasicMaterial({ color: cfg.eyeColor });
  const eyePupilMat = new THREE.MeshBasicMaterial({ color: cfg.eyePupilColor });
  const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const noseMat = new THREE.MeshStandardMaterial({ color: cfg.noseColor, roughness: 0.5 });
  const mouthMat = new THREE.MeshBasicMaterial({ color: cfg.mouthColor });
  const waistTieMat = new THREE.MeshStandardMaterial({ color: cfg.waistTieColor, roughness: 0.72, side: THREE.DoubleSide });
  const backpackMat = fabricMat(cfg.backpackColor, 'weave'); // 가방 천: 촘촘한 격자 무늬
  const backpackTrimMat = fabricMat(new THREE.Color(cfg.backpackColor).multiplyScalar(0.72), 'weave'); // 덮개·앞주머니는 한 톤 어둡게
  const strapMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.65 });
  const hatMat = cfg.hat === 'beanie' ? fabricMat(cfg.hatColor, 'rib', { side: THREE.DoubleSide })
    : cfg.hat === 'cap' ? fabricMat(cfg.hatColor, 'denim', { side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ color: cfg.hatColor, roughness: 0.38, side: THREE.DoubleSide }); // 리본·머리끈은 매끈한 새틴

  const pelvisParams = {
    w: cfg.pelvisWidth, h: cfg.pelvisHeight, d: cfg.pelvisDepth, roundness: cfg.pelvisRoundness,
    topS: cfg.pelvisTopWidth, upMidS: (cfg.pelvisTopWidth + cfg.pelvisMidWidth) * 0.5, midS: cfg.pelvisMidWidth,
    lowMidS: (cfg.pelvisMidWidth + cfg.pelvisBotWidth) * 0.5, botS: cfg.pelvisBotWidth
  };
  const pelvisMesh = new THREE.Mesh(scaleUV(createLoftedPatchGeometry(0, Math.PI * 2, 0, Math.PI, pelvisParams, 0, 26, 14), 3.5, 0.6), pelvisMat);
  pelvisMesh.position.set(0, pelvisCenterY, 0);
  avatar.add(pelvisMesh);

  const torsoParams = {
    w: cfg.torsoWidth, h: cfg.torsoHeight, d: cfg.torsoDepth,
    roundness: cfg.torsoRoundness, topS: cfg.torsoTopWidth, upMidS: cfg.torsoUpperMidWidth,
    midS: cfg.torsoMidWidth, lowMidS: cfg.torsoLowerMidWidth, botS: cfg.torsoBotWidth
  };
  const torsoCenterY = HIP + torsoParams.h * 0.5;
  const bodyGroup = new THREE.Group();
  const torsoMesh = new THREE.Mesh(createLoftedPatchGeometry(0, Math.PI * 2, 0, Math.PI, torsoParams, 0, 28, 22), skinMat);
  torsoMesh.position.set(0, torsoCenterY, 0);
  bodyGroup.add(torsoMesh);
  if (cfg.topLength > 0.05) {
    const shirtMesh = new THREE.Mesh(scaleUV(createShirtGeometry(torsoParams, cfg.topWidth, cfg.topLength, 28, 18), 3.7, 1.1), topMat);
    shirtMesh.position.set(0, torsoCenterY, 0);
    bodyGroup.add(shirtMesh);
  }

  const shXOffset = (torsoParams.w * 0.5 * cfg.torsoTopWidth) + cfg.armThickness * 0.2;
  const neckY = HIP + torsoParams.h + 0.01;
  if (cfg.collarStyle === 'scarf') {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(torsoParams.w * 0.44 * cfg.torsoTopWidth * cfg.scarfSize, 0.048 * cfg.scarfSize, 14, 26), collarMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.set(0, neckY, 0.01);
    bodyGroup.add(scarf);
  } else if (cfg.collarStyle === 'round') {
    const neckRing = new THREE.Mesh(new THREE.TorusGeometry(torsoParams.w * 0.26 * cfg.torsoTopWidth * cfg.scarfSize, 0.022 * cfg.scarfSize, 10, 22), collarMat);
    neckRing.rotation.x = Math.PI / 2;
    neckRing.position.set(0, neckY - 0.01, 0.01);
    bodyGroup.add(neckRing);
  } else if (cfg.collarStyle === 'turtleneck') {
    const turtle = new THREE.Mesh(new THREE.CylinderGeometry(0.085 * cfg.scarfSize, 0.095 * cfg.scarfSize, 0.075 * cfg.scarfSize, 18), collarMat);
    turtle.position.set(0, neckY + 0.02, 0);
    bodyGroup.add(turtle);
  } else if (cfg.collarStyle === 'collar') {
    [-1, 1].forEach((side) => {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.08 * cfg.scarfSize, 0.04 * cfg.scarfSize, 0.02), collarMat);
      flap.position.set(side * 0.06 * cfg.scarfSize, neckY - 0.015, torsoParams.d * 0.42 * cfg.torsoTopWidth);
      flap.rotation.z = side * -0.35;
      bodyGroup.add(flap);
    });
  }
  if (cfg.showPocket) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.072, 0.016), collarMat);
    pocket.position.set(-torsoParams.w * 0.24, torsoCenterY + torsoParams.h * 0.14, torsoParams.d * 0.5 * cfg.torsoMidWidth * cfg.topWidth + 0.014);
    bodyGroup.add(pocket);
  }
  if (cfg.waistTie === 'shirt') {
    const tiedShirt = new THREE.Mesh(createSkirtGeometry(0.12, torsoParams.w * 0.48 * cfg.torsoBotWidth, torsoParams.w * 0.52 * cfg.torsoBotWidth, torsoParams.w * 0.56 * cfg.torsoBotWidth, 0.7, cfg.torsoRoundness, 0.86, 28, 6), waistTieMat);
    tiedShirt.position.set(0, HIP + 0.04, 0);
    bodyGroup.add(tiedShirt);
    [-0.08, 0.08].forEach((kx) => {
      const knot = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.045, 0.04), waistTieMat);
      knot.position.set(kx, HIP + 0.01, torsoParams.d * 0.52 * cfg.torsoBotWidth);
      knot.rotation.z = kx < 0 ? 0.25 : -0.25;
      bodyGroup.add(knot);
    });
  } else if (cfg.waistTie === 'belt') {
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(torsoParams.w * 0.53 * cfg.torsoBotWidth, torsoParams.w * 0.53 * cfg.torsoBotWidth, 0.045, 24), waistTieMat);
    belt.scale.z = (torsoParams.d / torsoParams.w);
    belt.position.set(0, HIP + 0.025, 0);
    bodyGroup.add(belt);
  }
  if (cfg.backpack) {
    // 가방: 천 질감 몸통 + 한 톤 어두운 덮개·앞주머니 + 지퍼 + 손잡이 + 어깨끈
    const packZ = -(torsoParams.d * 0.5 * cfg.torsoMidWidth + 0.055);
    const packW = torsoParams.w * 0.72, packH = torsoParams.h * 0.72;
    const packY = torsoCenterY + 0.01;
    const pack = new THREE.Mesh(new THREE.BoxGeometry(packW, packH, 0.12), backpackMat);
    pack.position.set(0, packY, packZ);
    bodyGroup.add(pack);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(packW * 1.02, packH * 0.24, 0.14), backpackTrimMat); // 위 덮개
    flap.position.set(0, packY + packH * 0.5 - packH * 0.12, packZ - 0.004);
    bodyGroup.add(flap);
    const pocketY = packY - packH * 0.16;
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(packW * 0.68, packH * 0.38, 0.05), backpackTrimMat); // 앞주머니
    pocket.position.set(0, pocketY, packZ - 0.085);
    bodyGroup.add(pocket);
    const zip = new THREE.Mesh(new THREE.BoxGeometry(packW * 0.68, 0.012, 0.012), strapMat); // 주머니 지퍼
    zip.position.set(0, pocketY + packH * 0.19, packZ - 0.114);
    bodyGroup.add(zip);
    const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.03, 0.01), strapMat);
    zipPull.position.set(packW * 0.2, pocketY + packH * 0.19 - 0.014, packZ - 0.12);
    bodyGroup.add(zipPull);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 12, Math.PI), strapMat); // 손잡이
    handle.position.set(0, packY + packH * 0.5 + 0.006, packZ - 0.004);
    bodyGroup.add(handle);
    [-1, 1].forEach((side) => {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(torsoParams.d * 0.54, 0.014, 8, 18, Math.PI * 1.1), strapMat);
      strap.rotation.y = Math.PI / 2;
      strap.position.set(side * torsoParams.w * 0.34, torsoCenterY + 0.04, 0);
      bodyGroup.add(strap);
    });
  }
  bodyGroup.position.y = -HIP;
  upper.add(bodyGroup);

  const headParams = {
    w: cfg.headWidth * cfg.headScale, h: cfg.headHeight * cfg.headScale, d: cfg.headDepth * cfg.headScale, roundness: cfg.headRoundness,
    topS: cfg.headTopWidth, upMidS: cfg.headUpperMidWidth, midS: cfg.headMidWidth, lowMidS: cfg.headLowerMidWidth, botS: cfg.headBotWidth
  };
  const headGroup = new THREE.Group();
  const headY = (HIP + torsoParams.h) + headParams.h * 0.48 + 0.015;
  headGroup.add(new THREE.Mesh(createLoftedPatchGeometry(0, Math.PI * 2, 0, Math.PI, headParams, 0, 40, 32), skinMat));

  if (cfg.hairStyle !== 'bald') {
    const baseOff = 0.004, hThick = cfg.hairThickness;
    // 머리카락 결 무늬: 둘레 방향으로 몇 번 반복할지(kx)는 덮는 각도에 비례
    headGroup.add(new THREE.Mesh(scaleUV(createThickLoftedPatchGeometry(0, Math.PI * 2, 0, Math.PI * 0.35, headParams, baseOff, hThick, 36, 12), 3, 1), hairMat));
    const backSpan = cfg.hairStyle === 'bob' || cfg.hairStyle === 'long' ? 0.52 + cfg.hairLength * 0.35 : 0.36 + cfg.hairLength * 0.25;
    headGroup.add(new THREE.Mesh(scaleUV(createThickLoftedPatchGeometry(Math.PI, Math.PI * 1.18, Math.PI * 0.18, Math.PI * backSpan, headParams, baseOff + 0.002, hThick, 28, 14), 2, 1), hairMat));
    [-1, 1].forEach((side) => {
      const sidePhiLen = cfg.hairStyle === 'long' ? 0.55 : cfg.hairStyle === 'bob' ? 0.45 : 0.30;
      headGroup.add(new THREE.Mesh(createThickLoftedPatchGeometry(side * Math.PI * 0.52, Math.PI * 0.40, Math.PI * 0.26, Math.PI * sidePhiLen, headParams, baseOff + 0.002, hThick, 18, 10), hairMat));
    });
    const headPt = (th, ph, off) => evalLoftedPoint(th, ph, headParams, off);
    if (cfg.hairStyle === 'ponytail') {
      // 머리를 정수리 뒤쪽에서 묶어 올려 뒤로 흘러내리는 말총머리: 머리끈 + 아래로 갈수록 가늘어지는 꼬리
      const P0 = headPt(Math.PI, Math.PI * 0.30, 0.03);
      const k = 0.85 + cfg.hairLength * 0.5;
      const pts = [[0, 0, 0], [0, 0.035, -0.075], [0, -0.03, -0.15], [0, -0.15 * k, -0.185], [0.01, -0.27 * k, -0.15], [0.02, -0.33 * k, -0.12]]
        .map(([x, y, z]) => new THREE.Vector3(P0.x + x, P0.y + y, P0.z + z));
      headGroup.add(new THREE.Mesh(scaleUV(taperedTube(pts, (t) => 0.04 + 0.058 * Math.sin(Math.PI * Math.min(1, t * 1.12)), 12, 28), 2, 1), hairMat));
      const gather = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 10), hairMat);
      gather.position.set(P0.x, P0.y + 0.012, P0.z - 0.018); gather.scale.set(1, 1, 0.9);
      headGroup.add(gather);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.017, 8, 18), hatMat);
      tie.position.set(P0.x, P0.y + 0.012, P0.z - 0.055);
      tie.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.35, -0.75).normalize());
      headGroup.add(tie);
    } else if (cfg.hairStyle === 'spiky' && cfg.hat !== 'cap' && cfg.hat !== 'beanie') { // 모자를 쓰면 가닥이 모자를 뚫지 않게 생략
      // 뾰족 머리: 정수리·옆·뒤에 끝이 살짝 휜 가닥을 겹겹이, 앞머리는 앞으로 쓸어 올림
      headGroup.add(new THREE.Mesh(spikyHairSet(headPt, mergeGeometries), hairMat));
    }
    if (cfg.bangStyle !== 'none' && cfg.hairStyle !== 'spiky') {
      headGroup.add(new THREE.Mesh(scaleUV(createThickFrontBangGeometry(headParams, baseOff + 0.003, hThick, cfg.bangStyle, cfg.bangLength, cfg.bangSlits, cfg.bangGap, cfg.bangAsym), 1.5, 1), hairMat));
    }
  }

  [-cfg.eyeSpacing, cfg.eyeSpacing].forEach((eyeTheta) => {
    const side = eyeTheta < 0 ? -1 : 1;
    if (cfg.showBrows) {
      const browPt = evalLoftedPoint(eyeTheta, Math.PI * (cfg.eyeY - 0.075), headParams, 0.008);
      const brow = createRoundedBarMesh(0.056 * cfg.eyeSize, 0.0085 * cfg.browThickness, eyeDarkMat);
      brow.position.copy(browPt);
      brow.lookAt(0, browPt.y, 0);
      brow.rotateY(Math.PI);
      brow.rotateZ(side * cfg.browTilt);
      headGroup.add(brow);
    }
    const eyePt = evalLoftedPoint(eyeTheta, Math.PI * cfg.eyeY, headParams, 0.006);
    const eyePivot = new THREE.Group();
    eyePivot.position.copy(eyePt);
    eyePivot.lookAt(0, eyePt.y, 0);
    eyePivot.rotateY(Math.PI);
    eyePivot.rotateZ(side * cfg.eyeTilt);

    if (cfg.eyeStyle === 'acnh') {
      const rBase = 0.048 * cfg.eyeSize, outR = rBase * cfg.eyeOutlineSize;
      const outline = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.005, outR - cfg.eyeOutlineThickness), outR, 28), eyeOutlineMat);
      outline.scale.set(cfg.eyeScaleX, cfg.eyeScaleY, 1); outline.position.z = 0.003; eyePivot.add(outline);
      const sclera = new THREE.Mesh(new THREE.CircleGeometry(outR - cfg.eyeOutlineThickness * 0.8, 28), eyeScleraMat);
      sclera.scale.set(cfg.eyeScaleX, cfg.eyeScaleY, 1); sclera.position.z = 0.002; eyePivot.add(sclera); eyes.push(sclera);
      const irisR = rBase * cfg.eyeIrisSize, irisX = -side * 0.008 * cfg.eyeSize;
      const irisRim = new THREE.Mesh(new THREE.CircleGeometry(irisR + cfg.eyeIrisRimThickness, 24), eyeIrisRimMat);
      irisRim.scale.set(cfg.eyeScaleX, cfg.eyeScaleY * 0.94, 1); irisRim.position.set(irisX, -0.002, 0.004); eyePivot.add(irisRim);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(irisR, 24), eyeDarkMat);
      iris.scale.set(cfg.eyeScaleX, cfg.eyeScaleY * 0.94, 1); iris.position.set(irisX, -0.002, 0.005); eyePivot.add(iris);
      const pupil = new THREE.Mesh(new THREE.CircleGeometry(rBase * cfg.eyePupilSize, 20), eyePupilMat);
      pupil.scale.set(cfg.eyeScaleX, cfg.eyeScaleY * 0.94, 1); pupil.position.set(irisX, -0.002, 0.006); eyePivot.add(pupil);
      const shine = new THREE.Mesh(new THREE.CircleGeometry(0.008 * cfg.eyeSize, 12), eyeWhiteMat);
      shine.position.set(irisX + 0.012 * cfg.eyeSize, 0.014 * cfg.eyeSize, 0.007); eyePivot.add(shine); eyeShines.push(shine);
    } else if (cfg.eyeStyle === 'dot' || cfg.eyeStyle === 'sparkle' || cfg.eyeStyle === 'cat') {
      const eyeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.045 * cfg.eyeSize, 18, 18), eyeDarkMat);
      eyeMesh.scale.set(cfg.eyeScaleX, cfg.eyeStyle === 'cat' ? cfg.eyeScaleY * 0.85 : cfg.eyeScaleY, 0.38);
      eyePivot.add(eyeMesh); eyes.push(eyeMesh);
      const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.014 * cfg.eyeSize, 10, 10), eyeWhiteMat);
      s1.position.set(side * 0.012 * cfg.eyeSize, 0.015 * cfg.eyeSize, 0.014); eyePivot.add(s1); eyeShines.push(s1);
      if (cfg.eyeStyle === 'sparkle') {
        const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.008 * cfg.eyeSize, 8, 8), eyeWhiteMat);
        s2.position.set(-side * 0.012 * cfg.eyeSize, -0.012 * cfg.eyeSize, 0.014); eyePivot.add(s2); eyeShines.push(s2);
      }
    } else if (cfg.eyeStyle === 'happy') {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.036 * cfg.eyeSize, 0.009 * cfg.eyeSize, 8, 18, Math.PI), eyeDarkMat);
      arc.scale.set(cfg.eyeScaleX, cfg.eyeScaleY * 0.8, 1); eyePivot.add(arc);
      [-1, 1].forEach((s) => {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.009 * cfg.eyeSize, 8, 8), eyeDarkMat);
        cap.position.set(s * 0.036 * cfg.eyeSize * cfg.eyeScaleX, 0, 0); eyePivot.add(cap);
      });
      eyes.push(arc);
    } else if (cfg.eyeStyle === 'chill') {
      const lid = createRoundedBarMesh(0.068 * cfg.eyeSize * cfg.eyeScaleX, 0.0085 * cfg.eyeSize * cfg.eyeScaleY, eyeDarkMat);
      eyePivot.add(lid); eyes.push(lid);
    }
    headGroup.add(eyePivot);
    if (cfg.showCheeks) {
      const cheekPt = evalLoftedPoint(eyeTheta + side * 0.22, Math.PI * (cfg.eyeY + 0.075), headParams, 0.004);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.038 * cfg.cheekSize, 12, 12), cheekMat);
      cheek.scale.set(1.25, 0.68, 0.28); cheek.position.copy(cheekPt); cheek.lookAt(0, cheekPt.y, 0); headGroup.add(cheek);
    }
  });

  if (cfg.earStyle !== 'none') {
    [-1, 1].forEach((side) => {
      const earPt = evalLoftedPoint(side * Math.PI * 0.5, Math.PI * 0.52, headParams, 0.005);
      if (cfg.earStyle === 'hemi') {
        const ear = new THREE.Mesh(createHemiEarGeometry(0.062 * cfg.earSize), skinMat);
        ear.position.set(earPt.x + side * cfg.earXOffset, cfg.earY, earPt.z); headGroup.add(ear);
      } else if (cfg.earStyle === 'round') {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.06 * cfg.earSize, 14, 12), skinMat);
        ear.scale.set(0.55, 1.15, 0.85); ear.position.set(earPt.x + side * cfg.earXOffset, cfg.earY, earPt.z); headGroup.add(ear);
      } else if (cfg.earStyle === 'elf') {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045 * cfg.earSize, 0.14 * cfg.earSize, 12), skinMat);
        ear.position.set(earPt.x + side * (0.02 + cfg.earXOffset), cfg.earY + 0.02, earPt.z); ear.rotation.z = -side * 1.15; headGroup.add(ear);
      } else if (cfg.earStyle === 'cat') {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07 * cfg.earSize, 0.14 * cfg.earSize, 12), hairMat);
        const topPt = evalLoftedPoint(side * Math.PI * 0.32, Math.PI * 0.15, headParams, 0.02);
        ear.position.copy(topPt).add(new THREE.Vector3(side * cfg.earXOffset * 0.5, 0.03, 0)); ear.rotation.z = -side * 0.4; headGroup.add(ear);
      }
    });
  }

  if (cfg.noseStyle !== 'none') {
    const nosePt = evalLoftedPoint(0, Math.PI * cfg.noseY, headParams, cfg.noseZ);
    let nose;
    if (cfg.noseStyle === 'button') {
      nose = new THREE.Mesh(new THREE.SphereGeometry(0.032 * cfg.noseSize, 12, 12), noseMat);
      nose.scale.set(cfg.noseScaleX, cfg.noseScaleY, 0.85);
    } else if (cfg.noseStyle === 'triangle') {
      nose = new THREE.Mesh(new THREE.ConeGeometry(0.028 * cfg.noseSize, 0.045 * cfg.noseSize, 4), noseMat);
      nose.scale.set(cfg.noseScaleX, cfg.noseScaleY, 0.8);
    } else {
      nose = new THREE.Mesh(new THREE.BoxGeometry(0.042 * cfg.noseSize * cfg.noseScaleX, 0.022 * cfg.noseSize * cfg.noseScaleY, 0.025), noseMat);
    }
    nose.position.copy(nosePt); headGroup.add(nose);
  }

  const mouthPt = evalLoftedPoint(0, Math.PI * cfg.mouthY, headParams, 0.008);
  const mouthPivot = new THREE.Group();
  mouthPivot.position.copy(mouthPt); mouthPivot.lookAt(0, mouthPt.y, 0); mouthPivot.rotateY(Math.PI);
  if (cfg.mouthStyle === 'smile' || cfg.mouthStyle === 'grin') {
    const mr = 0.048 * cfg.mouthSize, mt = 0.011 * cfg.mouthSize;
    const smile = new THREE.Mesh(new THREE.TorusGeometry(mr, mt, 8, 18, Math.PI), mouthMat);
    smile.rotateZ(Math.PI); smile.scale.y = cfg.mouthScaleY; mouthPivot.add(smile);
    [-1, 1].forEach((s) => { const c = new THREE.Mesh(new THREE.SphereGeometry(mt, 8, 8), mouthMat); c.position.set(s * mr, 0, 0); mouthPivot.add(c); });
    if (cfg.mouthStyle === 'grin') {
      const inner = new THREE.Mesh(new THREE.CircleGeometry(0.046 * cfg.mouthSize, 16, Math.PI, Math.PI), mouthMat);
      inner.scale.y = cfg.mouthScaleY; mouthPivot.add(inner);
    }
  } else if (cfg.mouthStyle === 'line') {
    mouthPivot.add(createRoundedBarMesh(0.065 * cfg.mouthSize, 0.008 * cfg.mouthScaleY, mouthMat));
  } else if (cfg.mouthStyle === 'open') {
    const openM = new THREE.Mesh(new THREE.SphereGeometry(0.028 * cfg.mouthSize, 12, 12), mouthMat);
    openM.scale.set(1.0, 1.2 * cfg.mouthScaleY, 0.4); mouthPivot.add(openM);
  } else if (cfg.mouthStyle === 'cat') {
    const wr = 0.024 * cfg.mouthSize, wt = 0.008 * cfg.mouthSize;
    [-1, 1].forEach((side) => {
      const wArc = new THREE.Mesh(new THREE.TorusGeometry(wr, wt, 8, 12, Math.PI), mouthMat);
      wArc.position.set(side * wr, 0, 0); wArc.rotateZ(Math.PI); wArc.scale.y = cfg.mouthScaleY; mouthPivot.add(wArc);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(wt, 8, 8), mouthMat); cap.position.set(side * wr * 2, 0, 0); mouthPivot.add(cap);
    });
    mouthPivot.add(new THREE.Mesh(new THREE.SphereGeometry(wt, 8, 8), mouthMat));
  } else if (cfg.mouthStyle === 'pout') {
    const pr = 0.036 * cfg.mouthSize, pt = 0.01 * cfg.mouthSize;
    const pout = new THREE.Mesh(new THREE.TorusGeometry(pr, pt, 8, 16, Math.PI), mouthMat);
    pout.position.set(0, -0.02, 0); pout.scale.y = cfg.mouthScaleY; mouthPivot.add(pout);
    [-1, 1].forEach((s) => { const c = new THREE.Mesh(new THREE.SphereGeometry(pt, 8, 8), mouthMat); c.position.set(s * pr, -0.02, 0); mouthPivot.add(c); });
  }
  headGroup.add(mouthPivot);

  if (cfg.glasses !== 'none') {
    const glassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.4 });
    [-cfg.eyeSpacing, cfg.eyeSpacing].forEach((th) => {
      const gp = evalLoftedPoint(th, Math.PI * cfg.eyeY, headParams, 0.03);
      const frame = cfg.glasses === 'round'
        ? new THREE.Mesh(new THREE.TorusGeometry(0.062 * cfg.eyeSize, 0.008, 8, 20), glassMat)
        : new THREE.Mesh(new THREE.TorusGeometry(0.062 * cfg.eyeSize, 0.008, 4, 4), glassMat);
      if (cfg.glasses === 'square') frame.rotateZ(Math.PI / 4);
      frame.position.copy(gp); frame.lookAt(0, gp.y, 0); headGroup.add(frame);
    });
    const bridgePt = evalLoftedPoint(0, Math.PI * cfg.eyeY, headParams, 0.032);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.01, 0.01), glassMat); bridge.position.copy(bridgePt); headGroup.add(bridge);
  }
  const hPt = (th, ph, off) => evalLoftedPoint(th, ph, headParams, off);
  if (cfg.hat === 'cap') {
    // 야구모자: 둥근 크라운 + 6조각 봉제선 + 꼭지 단추 + 휘어진 챙 + 안쪽 땀받이 띠
    headGroup.add(new THREE.Mesh(scaleUV(createLoftedPatchGeometry(0, Math.PI * 2, 0, Math.PI * 0.405, headParams, 0.032, 40, 16), 3, 2), hatMat));
    headGroup.add(new THREE.Mesh(brimGeometry(hPt), hatMat));
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.024, 12, 10), hatMat);
    button.position.copy(hPt(0, 0, 0.034)); button.scale.y = 0.8;
    headGroup.add(button);
    const seamMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.9, transparent: true, opacity: 0.32 });
    for (let k = 0; k < 6; k++) {
      const th = (k / 6) * Math.PI * 2;
      const pts = [];
      for (let q = 0; q <= 8; q++) pts.push(hPt(th, Math.PI * (0.015 + (0.39 * q) / 8), 0.0345));
      headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.0042, 5), seamMat));
    }
    const rimPts = [];
    for (let q = 0; q < 40; q++) rimPts.push(hPt((q / 40) * Math.PI * 2, Math.PI * 0.402, 0.035));
    headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 60, 0.0095, 6, true), hatMat));
  } else if (cfg.hat === 'beanie') {
    // 비니: 골지 니트 돔 + 접어 올린 단(커프) + 복슬복슬한 방울
    headGroup.add(new THREE.Mesh(scaleUV(createLoftedPatchGeometry(0, Math.PI * 2, 0, Math.PI * 0.47, headParams, 0.04, 40, 16), 2.5, 1), hatMat));
    headGroup.add(new THREE.Mesh(scaleUV(createThickLoftedPatchGeometry(0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.15, headParams, 0.036, 0.034, 44, 8), 2.5, 0.3), hatMat));
    const pg = new THREE.IcosahedronGeometry(0.072, 2);
    const pp = pg.attributes.position;
    for (let q = 0; q < pp.count; q++) { const f = 1 + (Math.sin(q * 12.9898) * 43758.5453 % 1) * 0.12; pp.setXYZ(q, pp.getX(q) * f, pp.getY(q) * f, pp.getZ(q) * f); }
    pg.computeVertexNormals();
    const pom = new THREE.Mesh(pg, hatMat);
    pom.position.set(0, headParams.h * 0.5 + 0.1, 0);
    headGroup.add(pom);
  } else if (cfg.hat === 'ribbon') {
    // 리본: 두 고리 + 매듭 + 두 갈래 끝을 머리 옆 윗쪽에 달고, 머리 끈처럼 가는 띠로 고정
    const bow = new THREE.Mesh(bowGeometries(mergeGeometries), hatMat);
    const P = hPt(0.85, Math.PI * 0.27, 0.034);
    bow.position.copy(P);
    bow.lookAt(P.clone().multiplyScalar(2));
    bow.scale.setScalar(1.15);
    headGroup.add(bow);
    const bandPts = [];
    for (let q = 0; q <= 12; q++) bandPts.push(hPt(0.85 - (q / 12) * 1.7, Math.PI * (0.27 + Math.sin((q / 12) * Math.PI) * -0.17), 0.03));
    headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bandPts), 24, 0.01, 6), hatMat));
  }

  headGroup.position.set(0, headY - HIP, 0.01);
  upper.add(headGroup);

  const makeHand = () => {
    if (cfg.handShape === 'sphere') return new THREE.Mesh(new THREE.SphereGeometry(cfg.handSize, 14, 14), skinMat);
    if (cfg.handShape === 'mitten') { const h = new THREE.Mesh(new THREE.SphereGeometry(cfg.handSize, 14, 14), skinMat); h.scale.set(0.95, 1.15, 0.78); return h; }
    if (cfg.handShape === 'block') return new THREE.Mesh(new THREE.BoxGeometry(cfg.handSize * 1.5, cfg.handSize * 1.6, cfg.handSize * 1.4), skinMat);
    const h = new THREE.Mesh(new THREE.SphereGeometry(cfg.handSize, 14, 14), skinMat); h.scale.set(0.85, 1.25, 0.52); return h;
  };
  const armY = (HIP + torsoParams.h - 0.06) - HIP, armX = shXOffset + cfg.armThickness * 0.3;
  // 팔 = 어깨 피벗 → 위팔 → 팔꿈치 피벗 → 아래팔 + 손 (팔꿈치를 구부릴 수 있게 둘로 나눔. 모양은 원래와 같음)
  const createArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * armX, armY, 0);
    pivot.rotation.z = side * 0.16;
    const half = cfg.armLength * 0.5;
    const sleeveLen = cfg.armLength * cfg.sleeveLength;
    const sleeveR = cfg.armThickness * cfg.sleeveWidth;
    const upperSleeve = Math.min(sleeveLen, half);
    if (upperSleeve > 0.02) pivot.add(new THREE.Mesh(scaleUV(createRoundedSleeveGeometry(sleeveR * 0.94, sleeveR, upperSleeve, 16), 1.2, 0.8), topMat));
    if (sleeveLen < half - 0.01) {
      const bare = new THREE.Mesh(new THREE.CylinderGeometry(cfg.armThickness * 0.9, cfg.armThickness * 0.88, half - sleeveLen + 0.02, 12), skinMat);
      bare.position.set(0, -sleeveLen - (half - sleeveLen) * 0.5, 0); pivot.add(bare);
    }
    const elbow = new THREE.Group();
    elbow.position.set(0, -half, 0);
    const foreSleeve = Math.max(0, sleeveLen - half);
    const joint = new THREE.Mesh(new THREE.SphereGeometry(cfg.armThickness * (foreSleeve > 0 || sleeveLen >= half ? cfg.sleeveWidth : 0.9), 12, 12), sleeveLen >= half ? topMat : skinMat);
    elbow.add(joint);
    if (foreSleeve > 0.01) {
      const fs = new THREE.Mesh(scaleUV(new THREE.CylinderGeometry(sleeveR, sleeveR, foreSleeve, 14), 1.2, 0.5), topMat);
      fs.position.set(0, -foreSleeve * 0.5, 0); elbow.add(fs);
    }
    const foreBare = (cfg.armLength - half) - foreSleeve;
    if (foreBare > 0.01) {
      const fb = new THREE.Mesh(new THREE.CylinderGeometry(cfg.armThickness * 0.9, cfg.armThickness * 0.85, foreBare + 0.02, 12), skinMat);
      fb.position.set(0, -foreSleeve - foreBare * 0.5, 0); elbow.add(fb);
    }
    const hand = makeHand(); hand.position.set(0, -(cfg.armLength - half) - cfg.handSize * 0.45, 0); elbow.add(hand);
    pivot.add(elbow);
    upper.add(pivot);
    return { pivot, elbow };
  };
  const { pivot: leftArmPivot, elbow: leftElbow } = createArm(-1);
  const { pivot: rightArmPivot, elbow: rightElbow } = createArm(1);

  if (cfg.bottomType === 'skirt' || cfg.bottomType === 'skirt_leggings') {
    const skirt = new THREE.Mesh(scaleUV(createSkirtGeometry(cfg.skirtLength, cfg.skirtTopWidth, cfg.skirtMidWidth, cfg.skirtBotWidth, cfg.skirtPleats, cfg.torsoRoundness, 0.86, 36, 14), 5, 0.9), bottomMat);
    skirt.position.set(0, 0.04, 0); upper.add(skirt);
  }
  const makeFoot = () => {
    const group = new THREE.Group();
    if (cfg.footShape === 'sneaker') {
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(cfg.footSize, 14, 12), shoeMat); shoe.scale.set(0.95, 0.72, 1.38);
      const sole = new THREE.Mesh(new THREE.CylinderGeometry(cfg.footSize * 0.95, cfg.footSize * 0.98, 0.022, 16), shoeSoleMat); sole.scale.set(0.96, 1, 1.38); sole.position.y = -cfg.footSize * 0.45;
      group.add(shoe, sole);
    } else if (cfg.footShape === 'boot') {
      const boot = new THREE.Mesh(new THREE.CylinderGeometry(cfg.footSize * 0.85, cfg.footSize * 0.92, cfg.footSize * 1.4, 14), shoeMat); boot.position.y = cfg.footSize * 0.25;
      const toe = new THREE.Mesh(new THREE.SphereGeometry(cfg.footSize * 0.92, 12, 12), shoeMat); toe.scale.set(0.95, 0.75, 1.35); toe.position.set(0, -cfg.footSize * 0.15, cfg.footSize * 0.35);
      group.add(boot, toe);
    } else if (cfg.footShape === 'block') {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(cfg.footSize * 1.6, cfg.footSize * 1.0, cfg.footSize * 2.2), shoeMat));
    } else {
      const bare = new THREE.Mesh(new THREE.SphereGeometry(cfg.footSize * 0.85, 12, 12), skinMat); bare.scale.set(0.9, 0.65, 1.3); group.add(bare);
    }
    return group;
  };
  const createLeg = (side) => {
    const pivot = new THREE.Group(); pivot.position.set(side * cfg.legSpacing, legTopY, 0);
    const isPants = cfg.bottomType === 'pants', isLeggings = cfg.bottomType === 'skirt_leggings';
    const legCoverRatio = isPants ? cfg.pantLength : (isLeggings ? 0.92 : 0.0);
    if (legCoverRatio > 0.02) {
      const pLen = cfg.legLength * legCoverRatio, pMat = isPants ? bottomMat : fabricMat('#1e293b', 'jersey');
      const topR = cfg.legThickness * (isPants ? cfg.pantTopWidth : 1.02), botR = cfg.legThickness * (isPants ? cfg.pantBotWidth : 0.95);
      const pantLeg = new THREE.Mesh(scaleUV(new THREE.CylinderGeometry(topR, botR, pLen, 16), 1.25, 1), pMat); pantLeg.position.set(0, -pLen * 0.5, 0); pivot.add(pantLeg);
      if (isPants && cfg.pantCuff) {
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(botR * 0.96, 0.012, 8, 18), pMat); cuff.rotation.x = Math.PI / 2; cuff.position.set(0, -pLen + 0.01, 0); pivot.add(cuff);
      }
    }
    const bareLen = cfg.legLength * (1 - legCoverRatio);
    if (bareLen > 0.01) {
      const bareLeg = new THREE.Mesh(new THREE.CylinderGeometry(cfg.legThickness * 0.88, cfg.legThickness * 0.82, bareLen + 0.02, 14), skinMat);
      bareLeg.position.set(0, -cfg.legLength * legCoverRatio - bareLen * 0.5, 0); pivot.add(bareLeg);
    }
    const foot = makeFoot(); foot.position.set(0, -cfg.legLength - cfg.footSize * 0.3, 0.025); pivot.add(foot);
    avatar.add(pivot); return pivot;
  };
  const leftLegPivot = createLeg(-1), rightLegPivot = createLeg(1);

  eyes.forEach((e) => { e.userData.openY = e.scale.y; }); // 기도할 때 눈을 감았다 뜨기 위한 기본 크기

  return {
    group: avatar,
    parts: {
      upper, headGroup, leftArmPivot, rightArmPivot, leftElbow, rightElbow, leftLegPivot, rightLegPivot, eyes, eyeShines,
      headBase: headGroup.position.clone(), // 고개를 숙일 때 목을 축으로 돌리기 위한 기준 (pose.js): 고개를 든 머리 위치와 목 관절 높이
      neckY: torsoParams.h - 0.01,
    },
    materials: { scarf: collarMat, hair: hairMat, skin: skinMat, top: topMat, bottom: bottomMat, pelvis: pelvisMat, shoe: shoeMat, hat: hatMat, backpack: backpackMat },
  };
}

// 아바타를 다시 만들 때 이전 것의 GPU 메모리(지오메트리·재질·텍스처)를 돌려줌. 안 하면 바꿀 때마다 메모리가 쌓임.
export function disposeAvatar(av) {
  const mats = new Set();
  av.group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
  });
  mats.forEach((m) => { if (m.map && !m.map.userData.shared) m.map.dispose(); if (m.bumpMap && !m.bumpMap.userData.shared) m.bumpMap.dispose(); m.dispose(); });
}
