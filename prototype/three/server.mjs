import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const root = resolve(directory, "../..");
const threeRoot = resolve(root, ".out/three-prototype/node_modules/three");
const projectRoot = resolve(root, "game/serakki-mini");
const projectBytes = await readFile(resolve(projectRoot, "project.json"));
const project = JSON.parse(projectBytes);
const three = JSON.parse(await readFile(resolve(threeRoot, "package.json"), "utf8"));
if (three.version !== "0.187.0")
	throw new Error("Run argc build-three-prototype for Three 0.187.0.");

// Capture only this experiment's real materials and exact media bytes. Concurrent
// Studio edits cannot mix old definitions with newer textures in a running demo.
const placements = [
	[
		"Green Reading Armchair",
		-3.0,
		-1.5,
		1.65,
	],
	[
		"Rolling Ladder",
		-0.55,
		-2.0,
		1.95,
	],
	[
		"Burning Oven",
		2.35,
		-2.1,
		1.85,
	],
	[
		"Clay Vase With Flowers",
		-2.65,
		1.3,
		1.6,
	],
	[
		"Locked Chest",
		0.0,
		1.3,
		1.5,
	],
	[
		"Empty Cauldron",
		2.6,
		1.3,
		1.7,
	],
	[
		"Empty Crate",
		3.9,
		-0.2,
		1.2,
	],
];
const materialByTitle = (title) => {
	const material = project.config.materials.find((entry) => entry.title === title);
	if (!material) throw new Error(`Missing prototype material: ${title}`);
	return material;
};
const items = placements.map(([title, x, z, size]) => {
	const material = materialByTitle(title);
	const item = Object.values(project.config.items).find(
		(entry) => entry.artwork.materialUid === material.uid,
	);
	if (!item) throw new Error(`No real Item uses ${title}`);
	return {
		material,
		item: {
			uid: item.uid,
			title: item.title,
			description: item.description,
		},
		x,
		z,
		size,
	};
});
const floor = materialByTitle("Regular Limestone Paving");
const openingSpace = project.config.spaces.find(
	(space) => space.uid === project.config.start.currentSpaceUid,
);
if (!openingSpace) throw new Error("Mini opening Space missing");
const materials = new Map(
	project.config.materials.map((material) => [
		material.uid,
		material,
	]),
);
const opening = {
	space: {
		uid: openingSpace.uid,
		title: openingSpace.title,
		width: openingSpace.width,
		height: openingSpace.height,
		mask: openingSpace.mask,
	},
	time: project.config.start.time,
	atmosphere: project.config.atmospheres.find(
		(entry) => entry.uid === openingSpace.atmosphereUid,
	),
	backgrounds: Object.fromEntries(
		[
			"background-cloud-veils",
			"background-midnight-sparks",
			"background-dawn-veils",
			"background-dusk-veils",
		].map((uid) => [
			uid,
			materials.get(uid),
		]),
	),
	items: openingSpace.board.map((cell) => {
		const item = project.config.items[cell.itemUid];
		const material = materials.get(item.artwork.materialUid);
		if (!material) throw new Error(`Opening Material missing for ${item.uid}`);
		return {
			material,
			item: {
				uid: item.uid,
				title: item.title,
				description: item.description,
			},
			lighting: item.lighting,
			x: cell.x - (openingSpace.width - 1) / 2,
			z: cell.y - (openingSpace.height - 1) / 2,
			cell: {
				x: cell.x,
				y: cell.y,
			},
			size: item.artwork.scale,
		};
	}),
};
const wall = project.resources.find((entry) => entry.title === "Blue-Grey Flagstones");
if (!wall) throw new Error("Missing wall artwork");
const media = new Set([
	wall.uid,
]);
for (const material of [
	...items.map((entry) => entry.material),
	...opening.items.map((entry) => entry.material),
	...Object.values(opening.backgrounds),
	floor,
]) {
	media.add(material.artworkUid);
	for (const channel of [
		"normal",
		"roughness",
		"metallic",
		"specular",
		"emissive",
		"glow",
	]) {
		if (material[channel]?.artworkUid) media.add(material[channel].artworkUid);
	}
}
const assets = new Map(
	await Promise.all(
		[
			...media,
		].map(async (uid) => {
			const bytes = await readFile(resolve(projectRoot, "artwork", `${uid}.pack.avif`));
			return [
				uid,
				bytes,
			];
		}),
	),
);
const manifest = {
	projectId: project.config.meta.id,
	projectHash: createHash("sha256").update(projectBytes).digest("hex"),
	mediaHashes: Object.fromEntries(
		[
			...assets,
		].map(([uid, bytes]) => [
			uid,
			createHash("sha256").update(bytes).digest("hex"),
		]),
	),
	threeVersion: three.version,
	items,
	opening,
	floor,
	wall,
};
const contentTypes = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
};
const port = Number(process.argv[2] ?? 4187);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid port");
const server = createServer(async (request, response) => {
	try {
		if (request.method !== "GET" && request.method !== "HEAD") {
			response.writeHead(405).end();
			return;
		}
		const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
		let bytes;
		let type;
		if (path === "/manifest.json") {
			bytes = JSON.stringify(manifest);
			type = "application/json";
		} else if (/^\/assets\/[a-zA-Z0-9-]+\.avif$/.test(path)) {
			bytes = assets.get(path.slice(8, -5));
			type = "image/avif";
		} else if (path.startsWith("/three/")) {
			const file = resolve(threeRoot, path.slice(7));
			if (!file.startsWith(threeRoot + sep) || !file.endsWith(".js")) {
				response.writeHead(404).end();
				return;
			}
			bytes = await readFile(file);
			type = "text/javascript";
		} else {
			const name = path === "/" ? "index.html" : path.slice(1);
			if (
				![
					"index.html",
					"main.js",
					"outdoors.js",
					"style.css",
				].includes(name)
			) {
				response.writeHead(404).end();
				return;
			}
			bytes = await readFile(resolve(directory, name));
			type = contentTypes[name.slice(name.lastIndexOf("."))];
		}
		if (!bytes) {
			response.writeHead(404).end();
			return;
		}
		response.writeHead(200, {
			"Content-Type": type,
			"Cache-Control": "no-store",
		});
		response.end(request.method === "HEAD" ? undefined : bytes);
	} catch (error) {
		console.error(error);
		response.writeHead(500).end("Prototype request failed; see terminal.");
	}
});
server.listen(port, "127.0.0.1", () => {
	console.log(`Three.js ${three.version}: http://127.0.0.1:${port}`);
	console.log(`Frozen Mini project ${manifest.projectHash}; ${assets.size} artwork bodies.`);
});
