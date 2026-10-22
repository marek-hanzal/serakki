import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	changelog,
	createReleaseRequestHarnessFn,
	projectPaths,
	untouchedProjects,
} from "./releaseRequest.test/harness";

let harness: Awaited<ReturnType<typeof createReleaseRequestHarnessFn>>;
let root: string;
const gitFn = (...args: string[]) => harness.gitFn(...args);
const releaseFn = (version?: string, ...args: string[]) => harness.releaseFn(version, ...args);
const callsFn = (path?: string) => harness.callsFn(path);
const commitFn = () => harness.commitFn();

beforeEach(async () => {
	harness = await createReleaseRequestHarnessFn();
	root = harness.root;
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("local release preparation", () => {
	it("commits a new saved changelog together with the version before tagging and building", async () => {
		harness.releaseInput = "\n";
		await releaseFn("1.2.4");
		expect(await readFile(join(root, ".mock/editor-template.md"), "utf8")).toBe(
			"Template release notes\n",
		);
		const released = (await gitFn("rev-parse", "HEAD")).stdout.trim();
		expect(released).not.toBe(harness.headSha);
		expect((await gitFn("show", "HEAD:changelog/v1.2.4.md")).stdout).toBe(changelog);
		expect(
			(await gitFn("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD")).stdout,
		).toBe(
			`changelog/v1.2.4.md\n${projectPaths.join("\n")}\npackage-lock.json\npackage.json\n`,
		);
		expect(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version).toBe(
			"1.2.4",
		);
		expect((await gitFn("log", "-1", "--format=%B")).stdout.trimEnd()).toBe(
			changelog.trimEnd(),
		);
		expect((await gitFn("rev-parse", "v1.2.4^{commit}")).stdout.trim()).toBe(released);
		expect((await gitFn("ls-remote", "origin", "refs/heads/main")).stdout).toContain(
			harness.headSha,
		);
		expect(await callsFn()).toEqual([]);
		expect(await readdir(join(root, ".out/release"))).toHaveLength(10);
	});

	it.each([
		[
			"declined",
			"n\n",
		],
		[
			"unanswered",
			"",
		],
	])("keeps a %s draft without a commit, tag or build", async (_, input) => {
		harness.releaseInput = input;
		const before = await harness.filesFn();
		const result = releaseFn("1.2.4");
		if (input === "")
			await expect(result).rejects.toMatchObject({
				code: 1,
			});
		else await result;
		expect(await readFile(join(root, "changelog/v1.2.4.md"), "utf8")).toBe(changelog);
		expect(await harness.filesFn()).toEqual(before);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version).toBe(
			"0.5.0",
		);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect((await gitFn("ls-remote", "origin", "refs/heads/main")).stdout).toContain(
			harness.headSha,
		);
		expect(await callsFn()).toEqual([]);
	});

	it.each([
		[
			"editor failure",
			{
				editorExit: 7,
			},
			7,
		],
		[
			"unrelated editor changes",
			{
				editorChangesCheckout: true,
			},
			1,
		],
	])("stops on %s before committing or building", async (_, state, code) => {
		harness.releaseInput = "Y\n";
		await writeFile(join(root, ".mock/state.json"), JSON.stringify(state));
		await expect(releaseFn("1.2.4")).rejects.toMatchObject({
			code,
		});
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it("rejects a committed directory at the changelog path before tagging or building", async () => {
		const path = join(root, "changelog/v1.2.3.md");
		await rm(path);
		await mkdir(path);
		await writeFile(join(path, "notes.md"), changelog);
		await commitFn();
		expect((await gitFn("cat-file", "-t", "HEAD:changelog/v1.2.3.md")).stdout.trim()).toBe(
			"tree",
		);
		await expect(releaseFn("1.2.3")).rejects.toMatchObject({
			code: 1,
		});
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it.each([
		"v1.2.3",
		"v1.2.3-dev.1",
	])(
		"commits the existing notes and version for %s before local artifact production",
		async (tag) => {
			const projectsBefore = await harness.filesFn([
				...projectPaths,
				...untouchedProjects,
			]);
			const result = await releaseFn(tag.slice(1));
			const released = (await gitFn("rev-parse", "HEAD")).stdout.trim();
			expect(released).not.toBe(harness.headSha);
			expect((await gitFn("rev-parse", `${tag}^{commit}`)).stdout.trim()).toBe(released);
			const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
			const lock = JSON.parse(await readFile(join(root, "package-lock.json"), "utf8"));
			expect([
				manifest.version,
				lock.version,
				lock.packages[""].version,
			]).toEqual([
				tag.slice(1),
				tag.slice(1),
				tag.slice(1),
			]);
			expect((await gitFn("log", "-1", "--format=%B")).stdout.trimEnd()).toBe(
				changelog.trimEnd(),
			);
			expect((await gitFn("ls-remote", "--tags", "origin", `refs/tags/${tag}`)).stdout).toBe(
				"",
			);
			for (const project of projectPaths) {
				const original = JSON.parse(projectsBefore[project]?.toString() ?? "null");
				const stamped = JSON.parse(await readFile(join(root, project), "utf8"));
				expect(stamped).toEqual({
					...original,
					serakki: tag.slice(1),
				});
				expect(JSON.parse((await gitFn("show", `${tag}:${project}`)).stdout)).toEqual(
					stamped,
				);
			}
			for (const project of untouchedProjects)
				expect(await readFile(join(root, project))).toEqual(projectsBefore[project]);
			expect(
				(await callsFn(".mock/utility-calls.jsonl")).filter((call) =>
					call.includes("stamp-projects"),
				),
			).toEqual([
				[
					"src/serakki-utils/serakki-utils.ts",
					"repository",
					"stamp-projects",
					"--repository",
					".",
					...projectPaths.flatMap((project) => [
						"--project",
						project,
					]),
				],
			]);
			expect(await callsFn()).toEqual([]);
			expect(result.stdout).toContain("ready in");
			expect((await readdir(join(root, ".out/release"))).sort()).toEqual(
				[
					"serakki",
					"serakki-mini",
				]
					.flatMap((edition) => [
						`${edition}-macos-arm64.dmg`,
						`${edition}-macos-arm64.zip`,
						`${edition}-windows-x64.exe`,
						`${edition}-windows-x64.zip`,
						`${edition}-linux-x64.AppImage`,
					])
					.sort(),
			);
			expect(await callsFn(".mock/build-calls.jsonl")).toEqual([
				[
					"build-desktop",
					"--mode",
					"game",
					"--project",
					"game/serakki",
					"--project",
					"game/serakki-mini",
				],
				[
					"build-desktop",
					"--mode",
					"mini",
					"--project",
					"game/serakki-mini",
				],
			]);
		},
	);

	it("refuses an existing immutable tag at another commit", async () => {
		await gitFn("tag", "v1.2.3-dev.1");
		await writeFile(join(root, "changelog/v1.2.3.md"), "Another release\n");
		await commitFn();
		await expect(releaseFn()).rejects.toThrow(/immutable|another commit/);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version).toBe(
			"0.5.0",
		);
		expect(await callsFn()).toEqual([]);
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
	});

	it("refuses to repair version stamps behind an existing tag even at current HEAD", async () => {
		await gitFn("tag", "v1.2.3-dev.1");
		const before = await harness.filesFn();
		await expect(releaseFn()).rejects.toThrow(/immutable|cannot be updated/);
		expect(await harness.filesFn()).toEqual(before);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(
			harness.headSha,
		);
		expect((await gitFn("status", "--porcelain")).stdout).toBe("");
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it("retries failed packaging without moving the local release tag", async () => {
		await writeFile(
			join(root, ".mock/state.json"),
			JSON.stringify({
				packageFails: true,
			}),
		);
		await expect(releaseFn()).rejects.toThrow("Package failed");
		const released = (await gitFn("rev-parse", "HEAD")).stdout.trim();
		expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(released);
		await writeFile(join(root, ".mock/state.json"), "{}");
		await releaseFn();
		expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(released);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(released);
		expect(await callsFn()).toEqual([]);
		expect(await readdir(join(root, ".out/release"))).toHaveLength(10);
	});

	it.each([
		"malformed manifest",
		"failed npm write",
	])("restores every versioned file after a %s without tagging or building", async (failure) => {
		if (failure === "malformed manifest") {
			await writeFile(join(root, "game/third-game/project.json"), "{broken JSON");
			await commitFn();
		} else {
			await writeFile(
				join(root, ".mock/state.json"),
				JSON.stringify({
					npmVersionFails: true,
				}),
			);
		}
		const before = await harness.filesFn([
			...projectPaths,
			...untouchedProjects,
			"package.json",
			"package-lock.json",
		]);
		await expect(releaseFn()).rejects.toThrow();
		expect(await harness.filesFn(Object.keys(before))).toEqual(before);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("status", "--porcelain")).stdout).toBe("");
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it("refuses a missing tracked project manifest in a sparse checkout", async () => {
		const missing = "game/third-game/project.json";
		await gitFn("update-index", "--skip-worktree", missing);
		await rm(join(root, missing));
		expect((await gitFn("status", "--porcelain")).stdout).toBe("");
		const before = await harness.filesFn([
			"package.json",
			"package-lock.json",
			...projectPaths.filter((path) => path !== missing),
		]);
		await expect(releaseFn()).rejects.toThrow();
		expect(await harness.filesFn(Object.keys(before))).toEqual(before);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it.each([
		"feature branch",
		"dirty checkout",
		"invalid version",
	])("rejects a %s before changing release files or building", async (reason) => {
		if (reason === "feature branch") await gitFn("switch", "-qc", "work-in-progress");
		if (reason === "dirty checkout")
			await writeFile(join(root, "game/third-game/project.json"), "unfinished user edit");
		const before = await harness.filesFn();
		const status = (await gitFn("status", "--porcelain")).stdout;
		await expect(
			releaseFn(reason === "invalid version" ? "1.2.3;touch .mock/injected" : undefined),
		).rejects.toThrow();
		expect(await harness.filesFn()).toEqual(before);
		expect((await gitFn("status", "--porcelain")).stdout).toBe(status);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});
});
