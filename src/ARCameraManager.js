export class ARCameraManager {
	constructor(video, onState = () => {}) { this.video = video; this.onState = onState; this.stream = null; this.facingMode = "user"; this.cameras = []; }
	get isMobile() { return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent); }
	get mirrored() { return this.facingMode === "user"; }
	async start(facingMode = this.isMobile ? "environment" : "user") {
		if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("Camera access requires HTTPS (or localhost) and a supported browser.");
		await this.stop(); this.facingMode = facingMode;
		this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: this.isMobile && facingMode === "environment" ? { ideal: "environment" } : { ideal: "user" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
		this.video.srcObject = this.stream; this.video.style.transform = this.mirrored ? "scaleX(-1)" : "scaleX(1)"; this.video.classList.add("is-visible"); await this.video.play();
		this.cameras = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "videoinput"); this.onState(this); return this;
	}
	async flip() { return this.start(this.facingMode === "environment" ? "user" : "environment"); }
	async stop() { this.stream?.getTracks().forEach((track) => track.stop()); this.stream = null; this.video.pause(); this.video.srcObject = null; this.video.classList.remove("is-visible"); this.onState(this); }
}
