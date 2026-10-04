import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const artwork = Buffer.from([
	0,
	255,
	137,
	80,
	78,
	71,
	13,
	10,
]);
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
	await runFn("Identify game source", path);
	return (await readFile(join(root, "action-output"), "utf8")).trim();
};
const metadataCheckoutFn = async () => {
	await gitFn("sparse-checkout", "set", "--no-cone", "/*", "!/game/", "!/website/");
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-game-source-"));
	await gitFn("init", "--quiet");
	await gitFn("config", "user.email", "fixture@example.com");
	await gitFn("config", "user.name", "Game source fixture");
	for (const directory of [
		"game/main/artwork",
		"game/mini",
		"website",
		"src",
	]) {
		await mkdir(join(root, directory), {
			recursive: true,
		});
	}
	await writeFile(join(root, "game/main/project.json"), '{"version":"0.5.2"}');
	await writeFile(join(root, "game/main/artwork/one.avif"), artwork);
	await writeFile(join(root, "game/main/.project-setting"), "hidden authored source");
	await writeFile(join(root, "game/mini/project.json"), '{"version":"0.5.2"}');
	await writeFile(join(root, "website/index.html"), "website bytes");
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

describe("raw game source Git tree cache", () => {
	it("preserves caller-selected website sources when a cache miss adds the selected game", async () => {
		await gitFn("sparse-checkout", "add", "/website/");
		await runFn("Check out game source on cache miss");
		expect(await readFile(join(root, "website/index.html"), "utf8")).toBe("website bytes");
		expect(await readFile(join(root, project, "artwork/one.avif"))).toEqual(artwork);
		await expect(readFile(join(root, "game/mini/project.json"))).rejects.toThrow();
	});

	it("derives the project tree from metadata and ignores engine commits while invalidating authored changes", async () => {
		await expect(readFile(join(root, project, "project.json"))).rejects.toThrow();
		const original = await keyFn();
		const tree = (await gitFn("rev-parse", `HEAD:${project}`)).stdout.trim();
		expect(original).toBe(`key=game-${tree}`);
		const mini = await keyFn("game/mini");
		await writeFile(join(root, "src/engine.ts"), "export const engine = 2;");
		await gitFn("add", "src/engine.ts");
		await gitFn("commit", "--quiet", "-m", "Engine-only change");
		expect(await keyFn()).toBe(original);
		await runFn("Check out game source on cache miss");
		await writeFile(join(root, project, "artwork/one.avif"), "new authored image");
		await gitFn("add", `${project}/artwork/one.avif`);
		await gitFn("commit", "--quiet", "-m", "Authored project change");
		await metadataCheckoutFn();
		expect(await keyFn()).not.toBe(original);
		expect(await keyFn("game/mini")).toBe(mini);
		await expect(readFile(join(root, project, "project.json"))).rejects.toThrow();
	});

	it("materializes only the selected project on a miss and fails closed when Git cannot resolve or check it out", async () => {
		await runFn("Check out game source on cache miss");
		expect(await readFile(join(root, project, "artwork/one.avif"))).toEqual(artwork);
		expect(await readFile(join(root, "src/engine.ts"), "utf8")).toContain("engine = 1");
		await expect(readFile(join(root, "game/mini/project.json"))).rejects.toThrow();
		await expect(readFile(join(root, "website/index.html"))).rejects.toThrow();
		await expect(keyFn("game/missing")).rejects.toThrow();
		expect(await readFile(join(root, "action-output"), "utf8")).toBe("");
		await rm(join(root, ".git"), {
			recursive: true,
		});
		await expect(runFn("Check out game source on cache miss")).rejects.toThrow();
	});

	it("reuses the original raw snapshot byte-for-byte after an engine-only commit without materializing other content", async () => {
		const original = await keyFn();
		await runFn("Check out game source on cache miss");
		const snapshot = join(root, "snapshot");
		await cp(join(root, project), snapshot, {
			recursive: true,
		});
		await metadataCheckoutFn();
		await writeFile(join(root, "src/engine.ts"), "export const engine = 2;");
		await gitFn("add", "src/engine.ts");
		await gitFn("commit", "--quiet", "-m", "Engine-only change after snapshot");
		expect(await keyFn()).toBe(original);
		await cp(snapshot, join(root, project), {
			recursive: true,
		});
		for (const file of [
			"project.json",
			"artwork/one.avif",
			".project-setting",
		]) {
			expect(await readFile(join(root, project, file))).toEqual(
				await readFile(join(snapshot, file)),
			);
		}
		await expect(readFile(join(root, "game/mini/project.json"))).rejects.toThrow();
		await expect(readFile(join(root, "website/index.html"))).rejects.toThrow();
	});
});
