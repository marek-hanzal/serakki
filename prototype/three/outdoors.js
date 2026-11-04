import * as THREE from "three/webgpu";
import { SkyMesh } from "three/addons/objects/SkyMesh.js";

const smooth = (x) => {
	const p = Math.max(0, Math.min(1, x));
	return p * p * (3 - 2 * p);
};

// A visual sample of the authored cycle at Board center. No engine time advances.
// The circular timing/phase windows follow readAtmospherePhaseBlendFn; this
// isolated study does not reproduce its spatial sweep or gameplay evaluation.
function phases(lighting, hours) {
	const keys = [
		"midnight",
		"dawn",
		"noon",
		"dusk",
	];
	const minute = (((hours * 60) % 1440) + 1440) % 1440;
	let time = 0;
	for (let i = 0; i < 4; i++) {
		const phase = lighting.timing[keys[i]],
			next = lighting.timing[keys[(i + 1) % 4]];
		const elapsed = (minute - phase.time + 1440) % 1440,
			span = (next.time - phase.time + 1440) % 1440;
		if (elapsed >= span) continue;
		time =
			i * 360 +
			(elapsed < phase.duration
				? (elapsed / phase.duration) * 90
				: 90 + ((elapsed - phase.duration) / (span - phase.duration)) * 270);
		break;
	}
	const index = Math.floor(time / 360),
		elapsed = time - index * 360;
	const day = time >= 450 && time < 1080;
	if (elapsed >= 90)
		return {
			time,
			daylight: day ? 1 : 0,
			frames: [
				{
					key: day ? "day" : "night",
					weight: 1,
				},
			],
		};
	const key = keys[index],
		width = lighting.timing[key].width;
	const progress =
		lighting.sweep.angle === null
			? elapsed / 90
			: Math.max(0, Math.min(1, ((elapsed / 90) * (1 + 2 * width) - 0.5) / (2 * width)));
	const from = index === 0 || index === 1 ? "night" : "day",
		to = index === 0 || index === 3 ? "night" : "day";
	let frames = [
		{
			key,
			weight: 1,
		},
	];
	if (progress < 0.25) {
		const w = smooth(progress * 4);
		frames = [
			{
				key: from,
				weight: 1 - w,
			},
			{
				key,
				weight: w,
			},
		];
	} else if (progress > 0.75) {
		const w = smooth(progress * 4 - 3);
		frames = [
			{
				key,
				weight: 1 - w,
			},
			{
				key: to,
				weight: w,
			},
		];
	}
	const daylight = [
		0,
		smooth(progress),
		1,
		1 - smooth(progress),
	][index];
	return {
		time,
		daylight,
		frames,
	};
}

export async function createOutdoorEnvironment(renderer, scene, opening, artwork) {
	const lighting = opening.atmosphere.lighting;
	const backgrounds = new Map();
	for (const [uid, material] of Object.entries(opening.backgrounds))
		backgrounds.set(uid, (await artwork(material.artworkUid)).image);
	const skyScene = new THREE.Scene();
	const sky = new SkyMesh();
	sky.scale.setScalar(1000);
	sky.showSunDisc.value = false;
	sky.cloudCoverage.value = 0;
	sky.turbidity.value = 4;
	sky.rayleigh.value = 1.5;
	skyScene.add(sky);
	const pmrem = new THREE.PMREMGenerator(renderer);
	let environment;
	let environmentBucket;
	const sun = new THREE.DirectionalLight("#fff2dc", 0.7);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	sun.shadow.camera.left = sun.shadow.camera.bottom = -10;
	sun.shadow.camera.right = sun.shadow.camera.top = 10;
	sun.shadow.camera.near = 1;
	sun.shadow.camera.far = 70;
	sun.shadow.bias = -0.00025;
	sun.shadow.normalBias = 0.008;
	sun.shadow.intensity = 0.8;
	scene.add(sun, sun.target);
	const hemisphere = new THREE.HemisphereLight("#fff4fa", "#697286", 1.3);
	scene.add(hemisphere);
	const backgroundCanvas = document.createElement("canvas");
	backgroundCanvas.width = backgroundCanvas.height = 1024;
	const context = backgroundCanvas.getContext("2d");
	const layer = document.createElement("canvas");
	layer.width = layer.height = 1024;
	const layerContext = layer.getContext("2d");
	const texture = new THREE.CanvasTexture(backgroundCanvas);
	texture.generateMipmaps = false;
	texture.minFilter = THREE.LinearFilter;
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
	scene.background = texture;
	let backgroundSignature;
	function update(hours, ambient, softness, ibl) {
		const phase = phases(lighting, hours);
		const tint = new THREE.Color(0, 0, 0);
		let intensity = 0;
		for (const { key, weight } of phase.frames) {
			const frame = lighting[key];
			tint.add(new THREE.Color(frame.items.color).multiplyScalar(weight));
			intensity += frame.items.intensity * weight;
		}
		hemisphere.color.copy(tint);
		hemisphere.groundColor.copy(tint).multiplyScalar(0.38);
		hemisphere.intensity = intensity * 2.0 * ambient;
		sun.color.set(phase.daylight > 0.5 ? "#fff1de" : "#a6b6ed");
		sun.intensity = (0.65 * phase.daylight + 0.035 * (1 - phase.daylight)) * ambient;
		const elapsed = (phase.time - (phase.daylight > 0.5 ? 360 : 1080) + 1440) % 1440;
		const progress =
			elapsed < 360 ? smooth(elapsed / 360) * 0.5 : 0.5 + smooth((elapsed - 450) / 360) * 0.5;
		const angle = THREE.MathUtils.degToRad(270 + (progress - 0.5) * 120);
		sun.position.set(-Math.cos(angle) * 8, 20, -Math.sin(angle) * 8);
		sun.shadow.radius = softness;
		const bucket = Math.round(hours * 4);
		if (environmentBucket !== bucket) {
			sky.sunPosition.value.copy(sun.position).normalize();
			const previous = environment;
			environment = pmrem.fromScene(skyScene, 0.05);
			scene.environment = environment.texture;
			previous?.dispose();
			environmentBucket = bucket;
		}
		scene.environmentIntensity = ibl ? (0.005 * phase.daylight + 0.0005) * ambient : 0;
		const signature = phase.frames
			.map((frame) => `${frame.key}:${frame.weight.toFixed(2)}`)
			.join(",");
		if (signature !== backgroundSignature) {
			context.clearRect(0, 0, 1024, 1024);
			for (const { key, weight } of phase.frames) {
				const background = lighting[key].background;
				layerContext.globalAlpha = 1;
				layerContext.fillStyle = background.color;
				layerContext.fillRect(0, 0, 1024, 1024);
				layerContext.globalAlpha = 0.64;
				layerContext.drawImage(backgrounds.get(background.materialUid), 0, 0, 1024, 1024);
				context.globalAlpha = weight;
				context.globalCompositeOperation = "lighter";
				context.drawImage(layer, 0, 0);
			}
			context.globalAlpha = 1;
			texture.needsUpdate = true;
			backgroundSignature = signature;
		}
		return {
			daylight: phase.daylight,
			phases: phase.frames,
		};
	}
	return {
		update,
		resize(width, height) {
			const period = height * 0.77;
			texture.repeat.set(width / period, height / period);
			texture.offset.set(-0.14, 0.15);
		},
		dispose() {
			environment?.dispose();
			pmrem.dispose();
			sky.geometry.dispose();
			sky.material.dispose();
			texture.dispose();
			sun.shadow.dispose();
		},
	};
}

export function createOpeningBoard(scene, space) {
	const masked = new Set(space.mask.map((cell) => `${cell.x},${cell.y}`));
	const geometry = new THREE.PlaneGeometry(1, 1);
	const materials = [
		1,
		0.9,
	].map(
		(value) =>
			new THREE.MeshStandardMaterial({
				color: new THREE.Color(value, value, value),
				roughness: 1,
			}),
	);
	for (let y = 0; y < space.height; y++)
		for (let x = 0; x < space.width; x++) {
			if (masked.has(`${x},${y}`)) continue;
			const tile = new THREE.Mesh(geometry, materials[(x + y) % 2]);
			tile.rotation.x = -Math.PI / 2;
			tile.position.set(x - (space.width - 1) / 2, 0, y - (space.height - 1) / 2);
			tile.receiveShadow = true;
			scene.add(tile);
		}
	// The real Board has a decorative alpha-baked rim outside its silhouette.
	// This source-only canvas reproduces that composition; it is not GI.
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1024;
	const context = canvas.getContext("2d");
	const padding = 32,
		cellX = (1024 - padding * 2) / space.width,
		cellY = (1024 - padding * 2) / space.height;
	context.filter = "blur(8px)";
	context.fillStyle = "#000";
	for (let y = 0; y < space.height; y++)
		for (let x = 0; x < space.width; x++) {
			if (!masked.has(`${x},${y}`))
				context.fillRect(
					padding + x * cellX,
					padding + y * cellY,
					cellX + 1,
					cellY + 1,
				);
		}
	const texture = new THREE.CanvasTexture(canvas);
	texture.generateMipmaps = false;
	texture.minFilter = THREE.LinearFilter;
	const edge = new THREE.Mesh(
		new THREE.PlaneGeometry((space.width * 1024) / 960, (space.height * 1024) / 960),
		new THREE.MeshBasicMaterial({
			map: texture,
			transparent: true,
			opacity: 0.42,
			depthWrite: false,
		}),
	);
	edge.rotation.x = -Math.PI / 2;
	edge.position.y = -0.04;
	scene.add(edge);
	return {
		geometry,
		materials,
		texture,
	};
}
