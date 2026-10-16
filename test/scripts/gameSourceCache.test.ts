import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { z } from "zod";

const execFileFn = promisify(execFile);
const action = z
	.object({
		runs: z.object({
			steps: z.array(
				z.object({
					name: z.string(),
					run: z.string().optional(),
				}),
			),
		}),
	})
	.parse(parse(await readFile(".github/actions/game-source/action.yml", "utf8")));
const stepFn = (name: string) => {
	const script = action.runs.steps.find((step) => step.name === name)?.run;
	if (!script) throw new Error(`Missing executable game source step: ${name}`);
	return script;
};
let root: string;
const project = "game/main";
const artwork = Buffer.from("\0\0\0\x18ftypavif\0\0\0\0avifmif1");
const music = Buffer.from("OggS\0synthetic original audio");
const gitFn = (...args: string[]) =>
	execFileFn("git", args, {
		cwd: root,
	});
const runFn = (name: string, path = project) =>
	execFileFn(
		"bash",
		[
			"-e",
			"-o",
			"pipefail",
			"-c",
			stepFn(name),
		],
		{
			cwd: root,
			env: {
				...process.env,
				PROJECT_PATH: path,
				GITHUB_OUTPUT: join(root, "action-output"),
			},
		},
	);
const keyFn = async (path = project) => {
	await writeFile(join(root, "action-output"), "");
	await runFn("Identify original media", path);
	const key = (await readFile(join(root, "action-output"), "utf8"))
		.split("\n")
		.find((line) => line.startsWith("key="));
	if (key === undefined) throw new Error("Original media identity was not produced.");
	return key;
};
const metadataCheckoutFn = async () => {
	await gitFn("sparse-checkout", "set", "--no-cone", "/*", "!/game/", "!/src/site-home/");
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-game-source-"));
	await gitFn("init", "--quiet");
	await gitFn("config", "user.email", "fixture@example.com");
	await gitFn("config", "user.name", "Game source fixture");
	for (const directory of [
		"game/main/artwork",
		"game/main/music",
		"game/mini",
		"src/site-home/ui",
		"src",
	]) {
		await mkdir(join(root, directory), {
			recursive: true,
		});
	}
	await writeFile(join(root, "game/main/project.json"), '{"version":"0.5.2"}');
	await writeFile(join(root, "game/main/artwork/one.avif"), artwork);
	await writeFile(join(root, "game/main/artwork/one.json"), '{"title":"Original title"}');
	await writeFile(join(root, "game/main/music/theme.ogg"), music);
	await writeFile(join(root, "game/main/.project-setting"), "hidden authored source");
	await writeFile(join(root, "game/mini/project.json"), '{"version":"0.5.2"}');
	await writeFile(join(root, "src/site-home/ui/Home.tsx"), "website bytes");
	await writeFile(join(root, "src/engine.ts"), "export const engine = 1;");
	await gitFn("add", ".");
	await gitFn("commit", "--quiet", "-m", "Synthetic project sources");
	await metadataCheckoutFn();
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("original game media cache", () => {
	it("preserves caller-selected website and sibling project sources during metadata and media checkout", async () => {
		await gitFn("sparse-checkout", "add", "/src/site-home/");
		await runFn("Check out current authored metadata");
		await expect(readFile(join(root, project, "artwork/one.avif"))).rejects.toThrow();
		await runFn("Check out original media on cache miss");
		expect(await readFile(join(root, "src/site-home/ui/Home.tsx"), "utf8")).toBe(
			"website bytes",
		);
		expect(await readFile(join(root, project, "artwork/one.avif"))).toEqual(artwork);
		expect(await readFile(join(root, project, "music/theme.ogg"))).toEqual(music);
		await expect(readFile(join(root, "game/mini/project.json"))).rejects.toThrow();
		await runFn("Check out current authored metadata", "game/mini");
		expect(await readFile(join(root, "game/mini/project.json"), "utf8")).toBe(
			'{"version":"0.5.2"}',
		);
		expect(await readFile(join(root, project, "artwork/one.avif"))).toEqual(artwork);
		expect(await readFile(join(root, "src/site-home/ui/Home.tsx"), "utf8")).toBe(
			"website bytes",
		);
	});

	it("identifies original media without downloading it and invalidates body changes independently of engine commits", async () => {
		await expect(readFile(join(root, project, "project.json"))).rejects.toThrow();
		const original = await keyFn();
		const mini = await keyFn("game/mini");
		await writeFile(join(root, "src/engine.ts"), "export const engine = 2;");
		await gitFn("add", "src/engine.ts");
		await gitFn("commit", "--quiet", "-m", "Engine-only change");
		expect(await keyFn()).toBe(original);
		await runFn("Check out current authored metadata");
		await expect(readFile(join(root, project, "artwork/one.avif"))).rejects.toThrow();
		await runFn("Check out original media on cache miss");
		await writeFile(join(root, project, "artwork/one.avif"), "changed original image");
		await gitFn("add", `${project}/artwork/one.avif`);
		await gitFn("commit", "--quiet", "-m", "Artwork bytes changed");
		const changedArtwork = await keyFn();
		expect(changedArtwork).not.toBe(original);
		await writeFile(join(root, project, "music/theme.ogg"), "changed original audio");
		await gitFn("add", `${project}/music/theme.ogg`);
		await gitFn("commit", "--quiet", "-m", "Audio bytes changed");
		expect(await keyFn()).not.toBe(changedArtwork);
		expect(await keyFn("game/mini")).toBe(mini);
	});

	it("materializes only the selected project and fails closed when Git cannot resolve or fetch its sources", async () => {
		await runFn("Check out current authored metadata");
		await runFn("Check out original media on cache miss");
		expect(await readFile(join(root, project, "artwork/one.avif"))).toEqual(artwork);
		expect(await readFile(join(root, "src/engine.ts"), "utf8")).toContain("engine = 1");
		await expect(readFile(join(root, "game/mini/project.json"))).rejects.toThrow();
		await expect(readFile(join(root, "src/site-home/ui/Home.tsx"))).rejects.toThrow();
		await expect(keyFn("game/missing")).rejects.toThrow();
		expect(await readFile(join(root, "action-output"), "utf8")).toBe("");
		await metadataCheckoutFn();
		await runFn("Check out current authored metadata");
		const blob = (await gitFn("rev-parse", `HEAD:${project}/artwork/one.avif`)).stdout.trim();
		await rm(join(root, ".git", "objects", blob.slice(0, 2), blob.slice(2)));
		await expect(runFn("Check out original media on cache miss")).rejects.toThrow();
		await rm(join(root, ".git"), {
			recursive: true,
		});
		await expect(runFn("Check out current authored metadata")).rejects.toThrow();
		await expect(runFn("Check out original media on cache miss")).rejects.toThrow();
	});

	it("restores original media byte-for-byte beside current JSON and sidecars after metadata-only commits", async () => {
		const original = await keyFn();
		await runFn("Check out current authored metadata");
		await runFn("Check out original media on cache miss");
		const snapshot = join(root, "snapshot");
		for (const file of [
			"artwork/one.avif",
			"music/theme.ogg",
		]) {
			await mkdir(dirname(join(snapshot, file)), {
				recursive: true,
			});
			await cp(join(root, project, file), join(snapshot, file));
		}
		await writeFile(join(root, project, "project.json"), '{"version":"0.5.3"}');
		await writeFile(join(root, project, "artwork/one.json"), '{"title":"Current title"}');
		await writeFile(join(root, project, ".project-setting"), "current authored setting");
		await gitFn("add", project);
		await gitFn("commit", "--quiet", "-m", "Metadata changed after media snapshot");
		await metadataCheckoutFn();
		expect(await keyFn()).toBe(original);
		await runFn("Check out current authored metadata");
		await expect(readFile(join(root, project, "artwork/one.avif"))).rejects.toThrow();
		await cp(snapshot, join(root, project), {
			recursive: true,
		});
		expect(await readFile(join(root, project, "artwork/one.avif"))).toEqual(artwork);
		expect(await readFile(join(root, project, "music/theme.ogg"))).toEqual(music);
		expect(await readFile(join(root, project, "project.json"), "utf8")).toBe(
			'{"version":"0.5.3"}',
		);
		expect(await readFile(join(root, project, "artwork/one.json"), "utf8")).toBe(
			'{"title":"Current title"}',
		);
		expect(await readFile(join(root, project, ".project-setting"), "utf8")).toBe(
			"current authored setting",
		);
		await expect(readFile(join(root, "game/mini/project.json"))).rejects.toThrow();
		await expect(readFile(join(root, "src/site-home/ui/Home.tsx"))).rejects.toThrow();
	});

	it("invalidates renames and deletions so an old media snapshot cannot materialize obsolete filenames", async () => {
		const original = await keyFn();
		await runFn("Check out current authored metadata");
		await runFn("Check out original media on cache miss");
		await gitFn("mv", `${project}/artwork/one.avif`, `${project}/artwork/renamed.avif`);
		await gitFn("commit", "--quiet", "-m", "Rename Artwork");
		const renamed = await keyFn();
		expect(renamed).not.toBe(original);
		await gitFn("rm", `${project}/music/theme.ogg`);
		await gitFn("commit", "--quiet", "-m", "Delete audio");
		expect(await keyFn()).not.toBe(renamed);
		await metadataCheckoutFn();
		await runFn("Check out current authored metadata");
		await runFn("Check out original media on cache miss");
		expect(await readFile(join(root, project, "artwork/renamed.avif"))).toEqual(artwork);
		await expect(readFile(join(root, project, "artwork/one.avif"))).rejects.toThrow();
		await expect(readFile(join(root, project, "music/theme.ogg"))).rejects.toThrow();
	});
});
