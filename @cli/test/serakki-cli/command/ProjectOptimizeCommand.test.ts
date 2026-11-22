import { createProjectTestHarness, U } from "./fixture";
import { execFile } from "node:child_process";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { ImageProcessing } from "~studio/image-processing/service/ImageProcessing";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";

const execFileAsync = promisify(execFile);
const oversized = 7;

const processImageFn = (request: ImageProcessing.Request) =>
	Effect.runPromise(
		Effect.gen(function* () {
			return yield* (yield* ImageProcessing).processFx(request);
		}).pipe(withNodeImageProcessingFx),
	);

it("replaces only an oversized Artwork pack and changes nothing on a second run", async () => {
	const harness = await createProjectTestHarness("serakki-cli-optimize-");
	try {
		const root = await harness.createExternalProject("cli-optimize");
		const { bytes: large } = await processImageFn({
			bytes: new Uint8Array(600 * 600 * 4).fill(200),
			format: "rgba",
			inputWidth: 600,
			inputHeight: 600,
			output: "avif",
		});
		const original = join(root, "artwork", `${oversized}.avif`);
		const pack = join(root, "artwork", `${oversized}.pack.avif`);
		await writeFile(original, large);
		await copyFile(original, pack);
		const manifest = join(root, "project.json");
		const project = ProjectSchema.parse(JSON.parse(await readFile(manifest, "utf8")));
		project.resources.push({
			uid: oversized,
			type: "artwork",
			title: "Oversized",
		});
		await writeFile(manifest, JSON.stringify(project));
		const untouched = [
			join(root, "artwork", `${U.waterArtwork}.pack.avif`),
			join(root, "image", `${U.hero}.pack.avif`),
		];
		const packs = await Promise.all(untouched.map((file) => readFile(file)));
		const runFn = () =>
			execFileAsync(process.execPath, [
				".out/build/serakki.mjs",
				"project",
				"optimize",
				"--project",
				root,
			]);
		expect((await runFn()).stdout).toContain("checked 3; replaced 1;");
		expect(await readFile(original)).toEqual(Buffer.from(large));
		const optimized = await readFile(pack);
		expect(optimized).not.toEqual(Buffer.from(large));
		expect(await Promise.all(untouched.map((file) => readFile(file)))).toEqual(packs);
		const optimizedManifest = await readFile(manifest, "utf8");
		expect(ProjectSchema.parse(JSON.parse(optimizedManifest)).revision).toBeGreaterThan(
			project.revision,
		);
		expect((await runFn()).stdout).toContain("checked 3; replaced 0;");
		expect(await readFile(manifest, "utf8")).toBe(optimizedManifest);
		expect(await readFile(pack)).toEqual(optimized);
	} finally {
		await harness.close();
	}
}, 60_000);
