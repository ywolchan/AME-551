import * as THREE from "three";
export class SculptEngine {
	constructor(mesh, brushRadius = 0.035, strength = 0.012) { this.mesh = mesh; this.brushRadius = brushRadius; this.strength = strength; this.enabled = true; this.mode = "raise"; this.local = new THREE.Vector3(); this.vertex = new THREE.Vector3(); this.normal = new THREE.Vector3(); }
	apply(point, movement = new THREE.Vector3(), pinch = false) {
		if (!this.enabled || !this.mesh || !point) return { hit: false, changed: false }; this.mesh.updateWorldMatrix(true, false); this.local.copy(point); this.mesh.worldToLocal(this.local); const scale = this.mesh.getWorldScale(new THREE.Vector3()); const radius = this.brushRadius / Math.max(scale.x, scale.y, scale.z); const position = this.mesh.geometry.attributes.position; const normal = this.mesh.geometry.attributes.normal; let hit = false, changed = false;
		for (let i = 0; i < position.count; i += 1) { this.vertex.fromBufferAttribute(position, i); const distance = this.vertex.distanceTo(this.local); if (distance > radius) continue; hit = true; const falloff = (1 - distance / radius) ** 2; if (pinch && movement.lengthSq() > 0.0000001) this.vertex.addScaledVector(movement, THREE.MathUtils.clamp(this.strength * 5, 0, 1) * falloff); else { this.normal.fromBufferAttribute(normal, i).normalize(); this.vertex.addScaledVector(this.normal, this.strength * (this.mode === "lower" ? -1 : 1) * falloff); } position.setXYZ(i, this.vertex.x, this.vertex.y, this.vertex.z); changed = true; }
		if (changed) { position.needsUpdate = true; normal.needsUpdate = true; this.mesh.geometry.computeVertexNormals(); this.mesh.geometry.computeBoundingSphere(); this.mesh.geometry.computeBoundingBox(); } return { hit, changed };
	}
}
