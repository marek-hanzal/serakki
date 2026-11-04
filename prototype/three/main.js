import * as THREE from "three/webgpu";
import {
	pass,
	mrt,
	output,
	normalView,
	diffuseColor,
	emissive,
	vec3,
	vec4,
	packNormalToRGB,
	unpackRGBToNormal,
	sample,
	uniform,
	mix,
} from "three/tsl";
import { ssgi } from "three/addons/tsl/display/SSGINode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createOpeningBoard, createOutdoorEnvironment } from "./outdoors.js";

const params = new URLSearchParams(location.search);
const isMini = params.get("scene") !== "lab";
const isOrtho = params.get("projection") === "orthographic";
const viewport = document.querySelector("#viewport");
const loading = document.querySelector("#loading");
const state = {
	hour: Number(params.get("time") ?? 12),
	cycle: false,
	animate: !isMini,
	angle: 220,
	height: isMini ? 2 : 2.5,
	power: isMini ? 0 : 35,
	color: "#FFB56B",
	ambient: 1,
	exposure: 1,
	softness: 5,
	shadows: true,
	ao: true,
	aoStrength: 0.55,
	gi: !isOrtho,
	giStrength: 1,
	ibl: true,
	pbr: true,
	emission: true,
	walls: true,
	contact: true,
	planes: "camera",
	inspect: "beauty",
	tone: "neutral",
};

async function start() {
	const response = await fetch("/manifest.json");
	if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`);
	const manifest = await response.json();
	const entries = isMini ? manifest.opening.items : manifest.items;
	const scene = new THREE.Scene();
	const renderer = new THREE.WebGPURenderer({
		antialias: false,
	});
	await renderer.init();
	if (!renderer.backend.isWebGPUBackend) {
		renderer.dispose();
		throw new Error("This experiment requires WebGPU; enable a supported GPU backend.");
	}
	let gpuFailure;
	renderer.backend.device?.addEventListener("uncapturederror", (event) => {
		gpuFailure = event.error.message;
		renderer.setAnimationLoop(null);
		loading.hidden = false;
		loading.textContent = `GPU validation failed: ${gpuFailure}`;
	});
	renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	renderer.toneMapping = THREE.NeutralToneMapping;
	viewport.append(renderer.domElement);
	const camera = isOrtho
		? new THREE.OrthographicCamera(-8, 8, 6, -6, 0.1, 400)
		: new THREE.PerspectiveCamera(5, 1, 1, 400);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true;
	controls.minPolarAngle = Math.PI / 8;
	controls.maxPolarAngle = Math.PI / 2.3;
	controls.minZoom = 0.5;
	controls.maxZoom = 3;
	controls.minDistance = 35;
	controls.maxDistance = 230;
	let halfHeight = 5;
	function resetCamera() {
		const direction = new THREE.Vector3(1, Math.sqrt(2 / 3), 1).normalize();
		const distance = isOrtho ? 30 : halfHeight / Math.tan(THREE.MathUtils.degToRad(2.5));
		camera.position.copy(direction.multiplyScalar(distance));
		camera.zoom = 1;
		controls.target.set(0, 0, 0);
		camera.updateProjectionMatrix();
		controls.update();
	}
	document.querySelector("#reset").onclick = resetCamera;
	const images = new Map(),
		disposal = new Set();
	const loader = new THREE.TextureLoader();
	async function artwork(uid) {
		if (!images.has(uid)) images.set(uid, loader.loadAsync(`/assets/${uid}.avif`));
		const texture = await images.get(uid);
		texture.generateMipmaps = false;
		texture.minFilter = THREE.LinearFilter;
		disposal.add(texture);
		return texture;
	}
	function canvasOf(image) {
		const canvas = document.createElement("canvas");
		canvas.width = image.width;
		canvas.height = image.height;
		const context = canvas.getContext("2d", {
			willReadFrequently: true,
		});
		context.drawImage(image, 0, 0);
		return {
			canvas,
			context,
		};
	}
	async function scalarMap(slot, neutral, specular = false) {
		if (!slot?.artworkUid) return null;
		const source = await artwork(slot.artworkUid),
			{ canvas, context } = canvasOf(source.image);
		const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
		for (let i = 0; i < pixels.data.length; i += 4) {
			const alpha = pixels.data[i + 3] / 255,
				value = Math.round(pixels.data[i] * alpha + neutral * 255 * (1 - alpha));
			pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
			pixels.data[i + 3] = specular ? value : 255;
		}
		context.putImageData(pixels, 0, 0);
		const texture = new THREE.CanvasTexture(canvas);
		texture.generateMipmaps = false;
		texture.minFilter = THREE.LinearFilter;
		disposal.add(texture);
		return texture;
	}
	const materialCache = new Map();
	async function materialFor(definition) {
		if (materialCache.has(definition.uid)) return materialCache.get(definition.uid);
		const pending = (async () => {
			const [map, normalMap, roughnessMap, metalnessMap, specularIntensityMap] =
				await Promise.all([
					artwork(definition.artworkUid),
					definition.normal ? artwork(definition.normal.artworkUid) : null,
					scalarMap(definition.roughness, 0.65),
					scalarMap(definition.metallic, 0),
					scalarMap(definition.specular, 1, true),
				]);
			map.colorSpace = THREE.SRGBColorSpace;
			const material = new THREE.MeshPhysicalMaterial({
				map,
				normalMap,
				roughnessMap,
				metalnessMap,
				specularIntensityMap,
				roughness: definition.roughness?.factor ?? 1,
				metalness: definition.metallic?.factor ?? 0,
				specularIntensity: definition.specular?.factor ?? 0,
				normalScale: new THREE.Vector2(
					(definition.normal?.strength ?? 0) * (definition.normal?.influence ?? 0),
					(definition.normal?.strength ?? 0) * (definition.normal?.influence ?? 0),
				),
				alphaTest: 0.12,
				side: THREE.DoubleSide,
				shadowSide: THREE.DoubleSide,
			});
			if (definition.emissive) {
				material.emissive.set(definition.emissive.color);
				material.emissiveIntensity = definition.emissive.intensity;
				if (definition.emissive.artworkUid) {
					const { canvas, context } = canvasOf(
						(await artwork(definition.emissive.artworkUid)).image,
					);
					const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
					// Adapt emission alpha into RGB; the rest is Three's native emissive path.
					for (let i = 0; i < pixels.data.length; i += 4) {
						const alpha = pixels.data[i + 3] / 255;
						for (let c = 0; c < 3; c++)
							pixels.data[i + c] = Math.round(
								pixels.data[i + c] * alpha ** (1 / 2.2),
							);
						pixels.data[i + 3] = 255;
					}
					context.putImageData(pixels, 0, 0);
					material.emissiveMap = new THREE.CanvasTexture(canvas);
					material.emissiveMap.generateMipmaps = false;
					material.emissiveMap.minFilter = THREE.LinearFilter;
					material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
					disposal.add(material.emissiveMap);
				}
			}
			disposal.add(material);
			return {
				material,
				maps: {
					normalMap,
					roughnessMap,
					metalnessMap,
					specularIntensityMap,
				},
			};
		})();
		materialCache.set(definition.uid, pending);
		return pending;
	}
	const backWalls = new THREE.Group(),
		interiorWalls = new THREE.Group();
	scene.add(backWalls, interiorWalls);
	if (isMini) createOpeningBoard(scene, manifest.opening.space);
	else {
		const source = await artwork(manifest.wall.uid);
		source.colorSpace = THREE.SRGBColorSpace;
		const wallMaterial = new THREE.MeshStandardMaterial({
			map: source,
			roughness: 1,
		});
		const geometry = new RoundedBoxGeometry(0.94, 0.44, 0.48, 2, 0.045);
		function row(group, x, z, count, alongZ = false, courses = 3) {
			for (let y = 0; y < courses; y++)
				for (let i = 0; i < count; i++) {
					const block = new THREE.Mesh(geometry, wallMaterial),
						offset = i * 0.96 + (y % 2) * 0.12;
					block.position.set(
						x + (alongZ ? 0 : offset),
						y * 0.45 + 0.22,
						z + (alongZ ? offset : 0),
					);
					if (alongZ) block.rotation.y = Math.PI / 2;
					block.castShadow = block.receiveShadow = true;
					group.add(block);
				}
		}
		row(backWalls, -4.55, -3.7, 10, false, 4);
		row(backWalls, -4.8, -2.9, 7, true, 4);
		row(backWalls, 4.8, -2.9, 3, true, 4);
		row(interiorWalls, -1.3, -0.45, 3);
		row(interiorWalls, 1.55, -0.45, 2, true);
		const floor = (await materialFor(manifest.floor)).material;
		for (let x = -5; x < 5; x++)
			for (let z = -4; z < 4; z++) {
				const tile = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), floor);
				tile.rotation.x = -Math.PI / 2;
				tile.position.set(x + 0.5, 0, z + 0.5);
				tile.receiveShadow = true;
				scene.add(tile);
			}
	}
	const actors = await Promise.all(
		entries.map(async (entry) => {
			const { material, maps } = await materialFor(entry.material),
				image = material.map.image;
			const { context } = canvasOf(image),
				pixels = context.getImageData(0, 0, image.width, image.height).data;
			let bottom = 0;
			for (let y = 0; y < image.height; y++)
				for (let x = 0; x < image.width; x++)
					if (pixels[(y * image.width + x) * 4 + 3] >= 31) bottom = y;
			const pivot = new THREE.Group();
			pivot.position.set(entry.x, 0.015, entry.z);
			const size = entry.size * (isMini ? Math.SQRT1_2 : 1);
			const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
			mesh.position.y = ((bottom + 1) / image.height - 0.5) * size;
			mesh.castShadow = entry.lighting?.shadow !== false;
			mesh.receiveShadow = true;
			pivot.add(mesh);
			scene.add(pivot);
			const canvas = document.createElement("canvas");
			canvas.width = canvas.height = 256;
			const ctx = canvas.getContext("2d");
			ctx.filter = "blur(8px)";
			ctx.drawImage(image, 25, 20, 206, 216);
			ctx.filter = "none";
			ctx.globalCompositeOperation = "source-in";
			ctx.fillStyle = "#17111c";
			ctx.fillRect(0, 0, 256, 256);
			const contactTexture = new THREE.CanvasTexture(canvas);
			contactTexture.generateMipmaps = false;
			contactTexture.minFilter = THREE.LinearFilter;
			disposal.add(contactTexture);
			const contact = new THREE.Mesh(
				new THREE.PlaneGeometry(size * 0.85, size * 0.48),
				new THREE.MeshBasicMaterial({
					map: contactTexture,
					transparent: true,
					opacity: 0.18,
					depthWrite: false,
				}),
			);
			contact.rotation.x = -Math.PI / 2;
			contact.position.set(entry.x, 0.006, entry.z);
			scene.add(contact);
			return {
				entry,
				pivot,
				mesh,
				material,
				maps,
				contact,
				pixels,
				width: image.width,
				height: image.height,
			};
		}),
	);
	const environment = await createOutdoorEnvironment(renderer, scene, manifest.opening, artwork);
	const authoredLights = [];
	for (const entry of entries) {
		const source = entry.lighting?.source;
		if (!source) continue;
		const light = new THREE.PointLight(source.color, source.intensity * 2, source.radius, 2);
		light.position.set(entry.x, 1.1, entry.z + 0.2);
		light.castShadow = true;
		light.shadow.mapSize.set(512, 512);
		light.shadow.normalBias = 0.01;
		scene.add(light);
		authoredLights.push(light);
	}
	const lamp = new THREE.PointLight(state.color, state.power, 15, 2);
	lamp.castShadow = true;
	lamp.shadow.mapSize.set(512, 512);
	lamp.shadow.normalBias = 0.01;
	scene.add(lamp);
	const marker = new THREE.Mesh(
		new THREE.SphereGeometry(0.07, 12, 8),
		new THREE.MeshBasicMaterial({
			color: "#fff0c9",
		}),
	);
	scene.add(marker);

	// Native node composition only: alpha testing also feeds the MRT depth/normal buffers.
	const pipeline = new THREE.RenderPipeline(renderer);
	const scenePass = pass(scene, camera);
	scenePass.setMRT(
		mrt({
			output,
			diffuseColor,
			normal: packNormalToRGB(normalView),
		}),
	);
	for (const name of [
		"diffuseColor",
		"normal",
	])
		scenePass.getTexture(name).type = THREE.UnsignedByteType;
	const colorNode = scenePass.getTextureNode("output"),
		depthNode = scenePass.getTextureNode("depth");
	const normalNode = sample((uv) =>
		unpackRGBToNormal(scenePass.getTextureNode("normal").sample(uv)),
	);
	const giPass = isOrtho ? null : ssgi(colorNode, depthNode, normalNode, camera);
	if (giPass) {
		giPass.useTemporalFiltering = false;
		giPass.sliceCount.value = 2;
		giPass.stepCount.value = 8;
		giPass.radius.value = 2;
		giPass.giIntensity.value = state.giStrength;
		giPass.thickness.value = 0.25;
	}
	const aoPass = isOrtho ? ao(depthNode, normalNode, camera) : null;
	if (aoPass) aoPass.radius.value = 0.25;
	const aoAmount = uniform(state.aoStrength),
		giAmount = uniform(1),
		bloomAmount = uniform(1);
	const aoNode = giPass ? giPass.getAONode() : aoPass;
	const giNode = giPass ? giPass.getGINode() : vec3(0);
	const combined = vec4(
		colorNode.rgb
			.mul(mix(1, aoNode, aoAmount))
			.add(scenePass.getTextureNode("diffuseColor").rgb.mul(giNode.rgb).mul(giAmount)),
		colorNode.a,
	);
	// Three beauty attachments; no velocity buffer or temporal image history.
	// A native emission-only pass avoids making lit white surfaces bloom.
	const emissionPass = pass(scene, camera);
	const emissionMRT = mrt({
		output: emissive,
	});
	emissionPass.setMRT(emissionMRT);
	// Background materials bypass physical MRT outputs. Keep the painted sky
	// out of the native emission pass so it cannot become a bloom source.
	const visibleBackground = scene.background;
	scene.onBeforeRender = (activeRenderer) => {
		scene.background = activeRenderer.getMRT() === emissionMRT ? null : visibleBackground;
	};
	scene.onAfterRender = () => {
		scene.background = visibleBackground;
	};
	const halo = bloom(emissionPass.getTextureNode("output"), 0.3, 0.25, 0.05);
	const withBloom = vec4(combined.rgb.add(halo.rgb.mul(bloomAmount)), combined.a);
	function setOutput() {
		pipeline.outputNode = {
			beauty: withBloom,
			ao: vec4(vec3(aoNode), 1),
			gi: vec4(giNode, 1),
			depth: vec4(vec3(scenePass.getLinearDepthNode()), 1),
		}[state.inspect];
		pipeline.needsUpdate = true;
	}
	function syncControls() {
		for (const [name, value] of Object.entries(state)) {
			const element = document.getElementById(name);
			if (!element) continue;
			if (typeof value === "boolean") element.checked = value;
			else element.value = String(value);
			const label = document.getElementById(`${name}-value`);
			if (label) label.value = Number(value).toFixed(name === "angle" ? 0 : 2);
		}
	}
	function settings() {
		renderer.toneMapping = {
			neutral: THREE.NeutralToneMapping,
			aces: THREE.ACESFilmicToneMapping,
			agx: THREE.AgXToneMapping,
			none: THREE.NoToneMapping,
		}[state.tone];
		renderer.toneMappingExposure = state.exposure;
		lamp.intensity = state.power;
		lamp.color.set(state.color);
		lamp.shadow.radius = state.softness;
		for (const light of authoredLights) light.shadow.radius = state.softness;
		marker.visible = state.power > 0;
		interiorWalls.visible = state.walls;
		aoAmount.value = state.ao ? state.aoStrength : 0;
		giAmount.value = state.gi ? 1 : 0;
		bloomAmount.value = state.emission ? 1 : 0;
		if (giPass) giPass.giIntensity.value = state.giStrength;
		for (const actor of actors) {
			actor.mesh.castShadow = state.shadows && actor.entry.lighting?.shadow !== false;
			actor.contact.visible = state.contact;
			for (const [channel, map] of Object.entries(actor.maps))
				actor.material[channel] = state.pbr ? map : null;
			actor.material.roughness = state.pbr
				? (actor.entry.material.roughness?.factor ?? 1)
				: 1;
			actor.material.metalness = state.pbr ? (actor.entry.material.metallic?.factor ?? 0) : 0;
			actor.material.specularIntensity = state.pbr
				? (actor.entry.material.specular?.factor ?? 0)
				: 0;
			actor.material.emissiveIntensity = state.emission
				? (actor.entry.material.emissive?.intensity ?? 0)
				: 0;
			actor.material.needsUpdate = true;
		}
		environment.update(state.hour, state.ambient, state.softness, state.ibl);
		setOutput();
		syncControls();
	}
	for (const [name, value] of Object.entries(state))
		document.getElementById(name)?.addEventListener("input", (event) => {
			if (typeof value === "boolean") state[name] = event.target.checked;
			else if (typeof value === "number") state[name] = Number(event.target.value);
			else state[name] = event.target.value;
			if (name === "angle") state.animate = false;
			if (name === "hour") state.cycle = false;
			settings();
		});
	document.querySelector("#gi").disabled = isOrtho;
	for (const button of document.querySelectorAll("[data-preset]"))
		button.onclick = () => {
			Object.assign(
				state,
				{
					reference: {
						hour: 12,
						cycle: false,
						animate: false,
						power: 0,
						ambient: 1,
						exposure: 1,
					},
					sunset: {
						hour: 18.7,
						cycle: false,
						power: 0,
						ambient: 1,
						exposure: 1,
					},
					night: {
						hour: 0.5,
						cycle: false,
						power: 35,
						color: "#FF9C62",
						animate: true,
						ambient: 1,
						exposure: 1.2,
					},
				}[button.dataset.preset],
			);
			settings();
		};
	for (const name of [
		"scene",
		"projection",
	]) {
		const input = document.getElementById(name);
		if (name === "scene") input.value = isMini ? "mini" : "lab";
		else if (name === "projection") input.value = isOrtho ? "orthographic" : "perspective";
		input.onchange = () => {
			params.set(name, input.value);
			location.search = params.toString();
		};
	}
	document.querySelector("#toggle-controls").onclick = () => {
		document.body.dataset.controls =
			document.body.dataset.controls === "hidden" ? "visible" : "hidden";
		resize();
	};
	function resize() {
		const width = viewport.clientWidth,
			height = viewport.clientHeight,
			aspect = width / height;
		halfHeight = Math.max(isMini ? 4.7 : 5.7, (isMini ? 7.7 : 7.6) / aspect);
		if (isOrtho) {
			camera.left = -halfHeight * aspect;
			camera.right = halfHeight * aspect;
			camera.top = halfHeight;
			camera.bottom = -halfHeight;
		} else camera.aspect = aspect;
		camera.updateProjectionMatrix();
		renderer.setSize(width, height);
		environment.resize(width, height);
		resetCamera();
	}
	window.addEventListener("resize", resize);
	resize();
	settings();
	const raycaster = new THREE.Raycaster(),
		pointer = new THREE.Vector2();
	let down;
	renderer.domElement.addEventListener("pointerdown", (event) => {
		down = [
			event.clientX,
			event.clientY,
		];
	});
	renderer.domElement.addEventListener("pointerup", (event) => {
		if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return;
		const rect = renderer.domElement.getBoundingClientRect();
		pointer.set(
			((event.clientX - rect.left) / rect.width) * 2 - 1,
			(-(event.clientY - rect.top) / rect.height) * 2 + 1,
		);
		raycaster.setFromCamera(pointer, camera);
		for (const hit of raycaster.intersectObjects(
			[
				backWalls,
				interiorWalls,
				...actors.map((actor) => actor.mesh),
			],
			true,
		)) {
			if (!hit.object.visible || !hit.object.parent.visible) continue;
			const actor = actors.find((actor) => actor.mesh === hit.object);
			if (!actor) return;
			const x = Math.min(actor.width - 1, Math.max(0, Math.floor(hit.uv.x * actor.width))),
				y = Math.min(
					actor.height - 1,
					Math.max(0, Math.floor((1 - hit.uv.y) * actor.height)),
				);
			if (actor.pixels[(y * actor.width + x) * 4 + 3] < 31) continue;
			document.querySelector("#detail-title").textContent = actor.entry.item.title;
			document.querySelector("#detail-description").textContent =
				actor.entry.item.description;
			document.querySelector("#detail-artwork").src =
				`/assets/${actor.entry.material.artworkUid}.avif`;
			document.querySelector("#detail-identity").textContent =
				`Item ${actor.entry.item.uid} · Material ${actor.entry.material.uid}`;
			document.querySelector("#detail").showModal();
			return;
		}
	});
	document.querySelector("#close").onclick = () => document.querySelector("#detail").close();
	document.querySelector("#version").textContent =
		`${manifest.threeVersion} / ${renderer.backend.isWebGPUBackend ? "WEBGPU" : "WEBGL BACKEND"}`;
	let previous = performance.now(),
		report = previous,
		frames = 0,
		rendered = 0;
	renderer.setAnimationLoop((now) => {
		const delta = Math.min((now - previous) / 1000, 0.1);
		previous = now;
		if (state.animate) state.angle = (state.angle + delta * 14) % 360;
		if (state.cycle) {
			state.hour = (state.hour + delta * 0.15) % 24;
			environment.update(state.hour, state.ambient, state.softness, state.ibl);
			syncControls();
		}
		const angle = THREE.MathUtils.degToRad(state.angle);
		lamp.position.set(Math.cos(angle) * 3.3, state.height, Math.sin(angle) * 2.6);
		marker.position.copy(lamp.position);
		controls.update();
		for (const actor of actors) {
			if (state.planes === "camera") actor.pivot.quaternion.copy(camera.quaternion);
			else
				actor.pivot.rotation.set(
					0,
					Math.atan2(
						camera.position.x - controls.target.x,
						camera.position.z - controls.target.z,
					),
					0,
				);
		}
		pipeline.render();
		rendered++;
		if (rendered === 2) loading.hidden = true;
		frames++;
		if (now - report > 1000) {
			document.querySelector("#stats").textContent =
				`${Math.round((frames * 1000) / (now - report))} fps · ${actors.length} authored Items · ${authoredLights.length + 1} point lights\nNative PBR · ${isOrtho ? "orthographic / GTAO" : "near-iso / SSGI"}`;
			frames = 0;
			report = now;
		}
	});
	window.prototypeEvidence = () => ({
		ready: rendered > 1 && !gpuFailure,
		gpuFailure,
		renderer: renderer.backend.isWebGPUBackend ? "WebGPU" : "WebGL",
		projection: isOrtho ? "orthographic" : "perspective-5deg",
		scene: isMini ? "mini" : "lab",
		projectHash: manifest.projectHash,
		items: actors.map((actor) => ({
			title: actor.entry.item.title,
			itemUid: actor.entry.item.uid,
			cell: actor.entry.cell,
			screen: actor.mesh.getWorldPosition(new THREE.Vector3()).project(camera).toArray(),
		})),
		state: {
			...state,
		},
	});
	window.addEventListener(
		"pagehide",
		() => {
			renderer.setAnimationLoop(null);
			controls.dispose();
			window.removeEventListener("resize", resize);
			const geometries = new Set(),
				materials = new Set();
			scene.traverse((object) => {
				if (object.geometry) geometries.add(object.geometry);
				if (object.material) materials.add(object.material);
			});
			for (const geometry of geometries) geometry.dispose();
			for (const material of materials) {
				if (material.map) disposal.add(material.map);
				material.dispose();
			}
			for (const resource of disposal) resource.dispose();
			for (const light of [
				...authoredLights,
				lamp,
			])
				light.shadow.dispose();
			giPass?.dispose();
			aoPass?.dispose();
			halo.dispose();
			scenePass.dispose();
			emissionPass.dispose();
			pipeline.dispose();
			environment.dispose();
			renderer.dispose();
		},
		{
			once: true,
		},
	);
}
start().catch((error) => {
	console.error(error);
	loading.textContent = `Prototype failed: ${error.message}`;
});
