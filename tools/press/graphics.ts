import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { z } from "zod";

// ImageGen paints environment plates. This compositor preserves admitted title/character pixels.
const sourceId = z.enum([
	"logo",
	"knights",
	"icon",
	"landscape",
	"portrait",
	"hero",
]);
const rect = z.tuple([
	z.number(),
	z.number(),
	z.number().positive(),
	z.number().positive(),
]);
const manifestPath = "project/serakki-press/production/steam-mini.json";
const manifestBytes = await readFile(manifestPath);
const manifest = z
	.object({
		id: z.literal("mini-v04"),
		selectedConcept: z.string(),
		sources: z.record(
			sourceId,
			z
				.object({
					path: z.string(),
					sha256: z.string().regex(/^[a-f0-9]{64}$/),
				})
				.strict(),
		),
		heroSafeArea: rect,
		assets: z
			.array(
				z
					.object({
						file: z.string().regex(/^[a-z-]+\.(?:png|jpg|ico|icns|zip)$/),
						width: z.int().positive(),
						height: z.int().positive(),
						fill: z.enum([
							"plum",
							"transparent",
						]),
						note: z.string(),
						layers: z
							.array(
								z
									.object({
										source: sourceId,
										rect,
										fit: z.enum([
											"contain",
											"cover",
										]),
										opacity: z.number().min(0).max(1),
										rotate: z.number().min(-180).max(180),
										flipX: z.boolean().optional(),
									})
									.strict(),
							)
							.min(1),
					})
					.strict(),
			)
			.min(1),
	})
	.strict()
	.parse(JSON.parse(manifestBytes.toString()));
const hashFn = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");
const work = resolve(`.out/press/graphics/${manifest.id}`);
const assets = resolve(".steam/serakki-mini/assets");
await mkdir(work, {
	recursive: true,
});
const palette = await readFile("game/src/serakki-brand/style/palette.css", "utf8");
const plum = /--serakki-plum: (#[a-f0-9]{6});/.exec(palette)?.[1];
if (plum === undefined) throw new Error("Missing shared plum brand colour.");
const images = new Map<string, string>();
for (const [id, source] of Object.entries(manifest.sources)) {
	const bytes = await readFile(source.path);
	if (hashFn(bytes) !== source.sha256)
		throw new Error(`Changed art source: ${source.path}. Review before rebinding.`);
	let png = bytes;
	if (source.path.endsWith(".avif")) {
		const converted = `${work}/${id}.png`;
		execFileSync(
			"sips",
			[
				"-s",
				"format",
				"png",
				source.path,
				"--out",
				converted,
			],
			{
				stdio: "pipe",
			},
		);
		png = await readFile(converted);
	}
	images.set(id, `data:image/png;base64,${png.toString("base64")}`);
}
const require = createRequire(import.meta.url);
await initWasm(
	await readFile(resolve(dirname(require.resolve("@resvg/resvg-wasm")), "index_bg.wasm")),
);
const [safeX, safeY, safeWidth, safeHeight] = manifest.heroSafeArea;
const receipts = [];
for (const asset of manifest.assets) {
	if (asset.file === "library-hero.png" && asset.layers.some((layer) => layer.source === "logo"))
		throw new Error("Library hero must remain text-free.");
	if (
		asset.file === "library-logo.png" &&
		(asset.fill !== "transparent" || asset.layers.some((layer) => layer.source !== "logo"))
	)
		throw new Error("Library logo may contain only the canonical transparent title.");
	const layers = asset.layers
		.map((layer) => {
			const [x, y, width, height] = layer.rect;
			const transform = `rotate(${layer.rotate} ${x + width / 2} ${y + height / 2})${layer.flipX ? ` translate(${2 * x + width} 0) scale(-1 1)` : ""}`;
			return `<image href="${images.get(layer.source)}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid ${layer.fit === "cover" ? "slice" : "meet"}" opacity="${layer.opacity}" transform="${transform}"/>`;
		})
		.join("");
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${asset.width}" height="${asset.height}" viewBox="0 0 ${asset.width} ${asset.height}">${asset.fill === "plum" ? `<rect width="100%" height="100%" fill="${plum}"/>` : ""}${layers}</svg>`;
	const svgPath = `${work}/${asset.file}.svg`;
	await writeFile(svgPath, svg);
	const render = new Resvg(svg);
	const raster = render.render();
	const png = raster.asPng();
	raster.free();
	render.free();
	const temporary = `${work}/${asset.file}.png`;
	await writeFile(temporary, png);
	const destination = `${assets}/${asset.file}`;
	let inspectionPaths = [
		destination,
	];
	if (asset.file.endsWith(".jpg")) {
		execFileSync("magick", [
			temporary,
			"-background",
			plum,
			"-alpha",
			"remove",
			"-alpha",
			"off",
			"-sampling-factor",
			"4:4:4",
			"-quality",
			"95",
			destination,
		]);
	} else if (asset.file.endsWith(".ico")) {
		execFileSync("magick", [
			temporary,
			"-define",
			"icon:auto-resize=256,128,64,48,32,16",
			destination,
		]);
	} else if (asset.file.endsWith(".icns")) {
		const iconset = `${work}/Mini.iconset`;
		await mkdir(iconset, {
			recursive: true,
		});
		for (const size of [
			16,
			32,
			128,
			256,
			512,
		]) {
			for (const scale of [
				1,
				2,
			]) {
				const path = `${iconset}/icon_${size}x${size}${scale === 2 ? "@2x" : ""}.png`;
				execFileSync("magick", [
					temporary,
					"-resize",
					`${size * scale}x${size * scale}`,
					path,
				]);
			}
		}
		execFileSync("iconutil", [
			"-c",
			"icns",
			iconset,
			"-o",
			destination,
		]);
	} else if (asset.file.endsWith(".zip")) {
		const linuxIcons = `${work}/linux-icons`;
		await mkdir(linuxIcons, {
			recursive: true,
		});
		inspectionPaths = [];
		for (const size of [
			16,
			24,
			32,
			48,
			64,
			96,
			128,
			256,
			512,
		]) {
			const path = `${linuxIcons}/${size}x${size}.png`;
			execFileSync("magick", [
				temporary,
				"-resize",
				`${size}x${size}`,
				"-strip",
				path,
			]);
			// ZIP timestamps are fixed so the same admitted artwork exports identical bytes.
			await utimes(path, new Date("1980-01-01T00:00:00Z"), new Date("1980-01-01T00:00:00Z"));
			inspectionPaths.push(path);
		}
		await rm(destination, {
			force: true,
		});
		execFileSync(
			"zip",
			[
				"-X",
				"-j",
				destination,
				...inspectionPaths,
			],
			{
				stdio: "pipe",
				env: {
					...process.env,
					TZ: "UTC",
				},
			},
		);
	} else {
		await writeFile(destination, png);
	}
	const bytes = await readFile(destination);
	if (asset.file.endsWith(".icns")) {
		// ImageMagick cannot decode ICNS here; inspect the native container's decoded PNG members.
		const decoded = `${work}/Roundtrip.iconset`;
		await rm(decoded, {
			recursive: true,
			force: true,
		});
		execFileSync("iconutil", [
			"-c",
			"iconset",
			destination,
			"-o",
			decoded,
		]);
		inspectionPaths = (await readdir(decoded))
			.filter((file) => file.endsWith(".png"))
			.sort()
			.map((file) => `${decoded}/${file}`);
		if (inspectionPaths.length !== 10)
			throw new Error("ICNS must retain all ten native icon members.");
	}
	const dimensions = execFileSync(
		"magick",
		[
			"identify",
			"-format",
			"%w %h %[channels]\\n",
			...inspectionPaths,
		],
		{
			encoding: "utf8",
		},
	).trim();
	if (
		/\.(?:png|jpg)$/.test(asset.file) &&
		!dimensions.startsWith(`${asset.width} ${asset.height} `)
	)
		throw new Error(`Wrong output dimensions: ${asset.file}.`);
	// biome-ignore lint/plugin/review-if-heavy-block: The receipt depends on independent output checks. ICNS Retina membership adds a format-specific check after the shared dimension check.
	if (
		asset.file.endsWith(".icns") &&
		!dimensions.split("\n").some((line) => line.startsWith("1024 1024 "))
	)
		throw new Error("ICNS is missing its 1024-pixel Retina member.");
	receipts.push({
		...asset,
		sha256: hashFn(bytes),
		bytes: bytes.length,
		dimensions,
		svgHash: hashFn(svg),
	});
}
const small = `${assets}/small.png`;
for (const [width, height] of [
	[
		120,
		45,
	],
	[
		184,
		69,
	],
])
	execFileSync("magick", [
		small,
		"-resize",
		`${width}x${height}!`,
		`${work}/small-${width}x${height}.png`,
	]);
execFileSync("magick", [
	`${assets}/library-hero.png`,
	"-crop",
	`${safeWidth}x${safeHeight}+${safeX}+${safeY}`,
	"+repage",
	`${work}/hero-safe-area.png`,
]);
await writeFile(
	`${work}/evidence.json`,
	`${JSON.stringify(
		{
			id: manifest.id,
			manifestHash: hashFn(manifestBytes),
			scriptHash: hashFn(await readFile(import.meta.filename)),
			sources: manifest.sources,
			paletteHash: hashFn(palette),
			assets: receipts,
			heroSafeArea: manifest.heroSafeArea,
			status: "local complete set for owner review; not uploaded or published",
			tools: {
				resvg: "@resvg/resvg-wasm 2.6.2",
				magick: execFileSync(
					"magick",
					[
						"-version",
					],
					{
						encoding: "utf8",
					},
				).split("\n")[0],
			},
		},
		null,
		2,
	)}\n`,
);
const cards = manifest.assets
	.map(
		(asset) =>
			`<article><h2>${asset.file}</h2><p>${asset.width} × ${asset.height}${asset.file.endsWith(".ico") ? " source; multi-resolution ICO" : ""}</p>${/\.(?:png|jpg)$/.test(asset.file) ? `<a href="${asset.file}"><img src="${asset.file}" style="max-width:100%;max-height:460px;object-fit:contain"></a>` : `<a href="${asset.file}">Download</a>`}<p>${asset.note}</p></article>`,
	)
	.join("\n");
await writeFile(
	`${assets}/graphics.html`,
	`<!doctype html><html lang="en"><meta charset="utf-8"><title>Serakki Mini — World asset set</title><style>body{width:1232px;margin:36px auto 70px;background:${plum};color:#f7f0e4;font:18px/1.5 system-ui}h1{font-size:42px;margin:0}p{color:#c9b9c9}a{color:#f05bb8}main{display:grid;grid-template-columns:1fr 1fr;gap:28px}article{padding:22px;background:#28192e;border-radius:14px}h2{font-size:23px;margin:0}img{display:block}#hero{position:relative;width:1232px;height:398px;overflow:hidden;background:#090711}#hero>img{width:100%;height:100%}#hero>img+img{position:absolute;left:23%;top:7%;width:54%;height:auto}#small img{display:inline-block;margin:0 20px 0 0}</style><h1>Mini — garden, mine, observatory.</h1><p>${receipts.length} local Store, Library and icon exports · canonical .pr/brand wordmark and bouquet-knight artwork · generated environment illustration · local export gallery</p><p><a href="about-review.html">Revised three-part gameplay loops</a></p><h2>Library hero with separate logo layer</h2><div id="hero"><img src="library-hero.png"><img src="library-logo.png"></div><p>Logo placement shown here is a local composition preview. Steam's client uses its own cropping and parallax.</p><h2>Small capsule at Steam display sizes</h2><p id="small"><img src="small.png" width="120" height="45"><img src="small.png" width="184" height="69"><img src="small.png" width="462" height="174"></p><main>${cards}</main></html>`,
);
console.log(`Prepared ${receipts.length} local assets: ${assets}/graphics.html`);
