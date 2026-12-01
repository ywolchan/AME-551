import * as THREE from "three";

const LOCAL_WASM = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const LOCAL_MODEL = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;
const FALLBACK_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const FINGER_CHAINS = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];

export class HandTracker {
	constructor({ video, getMirrored, getIsMobile = () => false, onStatus = () => {} }) {
		this.video = video; this.getMirrored = getMirrored; this.getIsMobile = getIsMobile; this.onStatus = onStatus; this.landmarker = null; this.lastVideoTime = -1; this.previous = []; this.previousMidpoints = []; this.depths = []; this.baselines = []; this.ema = 0.62;
	}
	async initialize() {
		const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision"); const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM); const options = { baseOptions: { modelAssetPath: LOCAL_MODEL, delegate: "GPU" }, runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.55, minHandPresenceConfidence: 0.55, minTrackingConfidence: 0.5 };
		try { this.landmarker = await HandLandmarker.createFromOptions(vision, options); } catch (localError) { console.warn("Local MediaPipe model unavailable; using hosted fallback.", localError); this.landmarker = await HandLandmarker.createFromOptions(vision, { ...options, baseOptions: { modelAssetPath: FALLBACK_MODEL, delegate: "CPU" } }); }
	}
	detect(now, camera, viewport) {
		if (!this.landmarker || this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return null; this.lastVideoTime = this.video.currentTime; const rawHands = this.landmarker.detectForVideo(this.video, now).landmarks ?? [];
		if (!rawHands.length) { this.previous = []; this.previousMidpoints = []; this.onStatus("Show your hand to the camera."); return { hands: [], pinch: false, midpoint: null, delta: new THREE.Vector3() }; }
		const hands = rawHands.map((raw, index) => this._process(raw, index, camera, viewport)); const active = hands.find((hand) => hand.pinch) ?? hands[0]; this.onStatus(active.pinch ? "Pinching — move to pull the clay." : "Pinch thumb and index finger to sculpt."); return { hands, pinch: active.pinch, midpoint: active.midpoint, delta: active.delta, worldPoints: active.worldPoints };
	}
	_process(raw, handIndex, camera, viewport) {
		const mirrored = this.getMirrored(); const points = raw.map((point, index) => { const current = { x: mirrored ? 1 - point.x : point.x, y: point.y, z: point.z }; const old = this.previous[handIndex]?.[index]; return old ? { x: THREE.MathUtils.lerp(old.x, current.x, this.ema), y: THREE.MathUtils.lerp(old.y, current.y, this.ema), z: THREE.MathUtils.lerp(old.z, current.z, this.ema) } : current; }); this.previous[handIndex] = points;
		const palmIndices = [0, 5, 9, 13, 17]; const palmCenter = palmIndices.reduce((sum, index) => sum.add(new THREE.Vector3(points[index].x, points[index].y, 0)), new THREE.Vector3()).multiplyScalar(1 / palmIndices.length); const palmSpan = Math.hypot(points[0].x - points[9].x, points[0].y - points[9].y); const palmDepth = (points[0].z + points[9].z) * 0.5; const proximity = palmSpan - palmDepth * 0.35; this.depths[handIndex] = this.depths[handIndex] == null ? proximity : THREE.MathUtils.lerp(this.depths[handIndex], proximity, 0.18); if (this.baselines[handIndex] == null) this.baselines[handIndex] = this.depths[handIndex];
		const pinchDistance = Math.hypot(points[4].x - points[8].x, points[4].y - points[8].y); const pinch = pinchDistance < 0.075; const curl = FINGER_CHAINS.map((chain) => this._curl(points, chain)); curl.push(this._curl(points, [1, 2, 3, 4])); const roll = Math.atan2(points[17].y - points[5].y, points[17].x - points[5].x) - Math.PI;
		const desktop = !this.getIsMobile(); const palmZ = THREE.MathUtils.clamp(0.12 - (this.depths[handIndex] - this.baselines[handIndex]) * (desktop ? 4.5 : 0), -0.3, 0.34); const anchor = this._screenAtZ(palmCenter.x, palmCenter.y, palmZ, camera, viewport); const worldPoints = points.map((point) => this._mobilePoint(point, camera, viewport)); const desktopTips = desktop ? [4, 8].map((index) => this._screenAtZ(points[index].x, points[index].y, THREE.MathUtils.clamp(palmZ - (points[index].z - palmDepth) * 0.7, -0.45, 0.45), camera, viewport)) : null; const midpoint = desktop ? desktopTips[0].clone().add(desktopTips[1]).multiplyScalar(0.5) : worldPoints[4].clone().add(worldPoints[8]).multiplyScalar(0.5); const previousMidpoint = this.previousMidpoints[handIndex]; const delta = previousMidpoint ? midpoint.clone().sub(previousMidpoint) : new THREE.Vector3(); this.previousMidpoints[handIndex] = midpoint.clone(); return { points, anchor, roll, curl, pinch, pinchDistance, midpoint, delta, worldPoints, desktopTips };
	}
	_curl(points, [a, b, c, d]) { const v1 = new THREE.Vector2(points[b].x - points[a].x, points[b].y - points[a].y).normalize(); const v2 = new THREE.Vector2(points[d].x - points[c].x, points[d].y - points[c].y).normalize(); return THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(v1.dot(v2), -1, 1)) * 0.75, 0, 1.15); }
	_screenAtZ(x, y, z, camera, viewport) { const bounds = viewport.getBoundingClientRect(); const point = new THREE.Vector3(x * 2 - 1, -(y * 2 - 1), 0.5).unproject(camera); const direction = point.sub(camera.position).normalize(); return camera.position.clone().addScaledVector(direction, Math.max(0.1, (z - camera.position.z) / direction.z)); }
	_mobilePoint(point, camera, viewport) { const bounds = viewport.getBoundingClientRect(); const projected = new THREE.Vector3(xy(point.x, bounds.width), -xy(point.y, bounds.height), 0.5).unproject(camera); const direction = projected.sub(camera.position).normalize(); return camera.position.clone().addScaledVector(direction, THREE.MathUtils.clamp(0.95 + point.z * 1.2, 0.45, 1.4)); }
	close() { this.landmarker?.close(); this.landmarker = null; this.previous = []; this.previousMidpoints = []; this.depths = []; this.baselines = []; }
}
function xy(value) { return value * 2 - 1; }
