import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	changelog,
	completeReleaseFn,
	createReleaseHarnessFn,
	runId,
	sourceRepo,
	tag,
} from "./releasePublication.test/harness";

let harness: Awaited<ReturnType<typeof createReleaseHarnessFn>>;
beforeEach(async () => {
	harness = await createReleaseHarnessFn();
});
afterEach(async () => {
	await rm(harness.root, {
		recursive: true,
		force: true,
	});
});
const sourceDraftFn = async () => {
	await harness.saveStateFn({
		releases: {
			[sourceRepo]: completeReleaseFn([
				...handoffNames,
				...Object.values(harness.plan.assets).flat(),
			]),
		},
	});
};
const handoffNames = [
	`internal-${runId}-desktop-game.tar`,
	`internal-${runId}-desktop-mini.tar`,
	`internal-${runId}-serakki-game.tar`,
	`internal-${runId}-serakki-mini-game.tar`,
];
const publishSourceFn = () => harness.runFn("publish_release", "Publish GitHub release");
const stageMacFn = async () => {
	const directory = join(harness.root, ".out/desktop/release");
	await mkdir(directory, {
		recursive: true,
	});
	for (const extension of [
		"dmg",
		"zip",
	])
		await writeFile(join(directory, `Serakki.${extension}`), `installer ${extension}`);
	await harness.runFn("package", "Name the installer assets by game", {
		SERAKKI_RELEASE_PROJECT: "serakki",
		SERAKKI_RELEASE_PLATFORM: "macos-arm64",
		SERAKKI_RELEASE_EXTENSIONS: '["dmg","zip"]',
	});
};
const uploadFn = () => harness.runFn("package", "Upload installers directly to release draft");

describe("release publication boundary", () => {
	it("verifies every tagged version without rewriting source files or contacting publication", async () => {
		const before = await Promise.all(
			harness.versionPaths.map((path) => readFile(join(harness.root, path))),
		);
		await harness.runFn("plan", "Verify tagged versions");
		await harness.runFn("plan", "Verify tagged versions");
		expect(
			await Promise.all(
				harness.versionPaths.map((path) => readFile(join(harness.root, path))),
			),
		).toEqual(before);
		expect(await harness.callsFn()).toEqual([]);
		expect((await harness.stateFn()).releases).toEqual({});
	});

	it.each([
		"repository",
		"lockfile",
		"lockfile root",
		"third project",
		"missing tracked project",
	])(
		"rejects a mismatching %s before publication without repairing tagged sources",
		async (defect) => {
			let filename = "package.json";
			if (defect === "lockfile" || defect === "lockfile root") filename = "package-lock.json";
			if (defect === "third project" || defect === "missing tracked project")
				filename = "game/third-game/project.json";
			if (defect === "missing tracked project") await rm(join(harness.root, filename));
			else {
				const manifest = JSON.parse(await readFile(join(harness.root, filename), "utf8"));
				if (defect === "third project") manifest.serakki = "0.0.1";
				else if (defect === "lockfile root") manifest.packages[""].version = "0.0.1";
				else manifest.version = "0.0.1";
				await writeFile(join(harness.root, filename), JSON.stringify(manifest));
			}
			const paths = harness.versionPaths.filter(
				(path) => defect !== "missing tracked project" || path !== filename,
			);
			const before = await Promise.all(
				paths.map((path) => readFile(join(harness.root, path))),
			);
			await expect(harness.runFn("plan", "Verify tagged versions")).rejects.toThrow();
			expect(
				await Promise.all(paths.map((path) => readFile(join(harness.root, path)))),
			).toEqual(before);
			expect(await harness.callsFn()).toEqual([]);
			expect((await harness.stateFn()).releases).toEqual({});
		},
	);

	it("transports exact canonical game files through the internal tar handoff", async () => {
		const source = join(harness.root, ".out/desktop/game/default");
		await mkdir(source, {
			recursive: true,
		});
		await writeFile(join(source, "pack.json"), "canonical config");
		await writeFile(
			join(source, "a.avif"),
			Buffer.from([
				0,
				255,
				128,
				10,
			]),
		);
		await writeFile(join(source, ".hidden"), "hidden canonical file");
		await harness.runFn("prepare", "Archive the canonical game directory");
		await mkdir(join(harness.root, ".release/game"));
		await copyFile(
			join(harness.root, `.release/internal-${runId}-serakki-game.tar`),
			join(harness.root, `.release/game/internal-${runId}-serakki-game.tar`),
		);
		await rm(source, {
			recursive: true,
		});
		await harness.runFn("package", "Restore the canonical game directory");
		const restored = join(harness.root, ".release/game/default");
		expect(await readFile(join(restored, "pack.json"), "utf8")).toBe("canonical config");
		expect(await readFile(join(restored, "a.avif"))).toEqual(
			Buffer.from([
				0,
				255,
				128,
				10,
			]),
		);
		expect(await readFile(join(restored, ".hidden"), "utf8")).toBe("hidden canonical file");
	});
	it("names installers when Windows jq emits CRLF-separated extensions", async () => {
		await writeFile(
			join(harness.root, "bin/jq"),
			`#!/usr/bin/env bash
export PATH="\${PATH#*:}"
jq "$@" | awk '{ printf "%s\\r\\n", $0 }'
`,
			{
				mode: 0o755,
			},
		);
		await stageMacFn();
		expect((await readdir(join(harness.root, ".release/packages"))).sort()).toEqual([
			"serakki-macos-arm64.dmg",
			"serakki-macos-arm64.zip",
		]);
	});

	it("resumes interrupted handoff deletion and publishes only installers without modifying the published release", async () => {
		await sourceDraftFn();
		await harness.saveStateFn({
			...(await harness.stateFn()),
			failDeleteAfter: 2,
		});
		await expect(publishSourceFn()).rejects.toThrow("during handoff deletion");
		const partial = (await harness.stateFn()).releases[sourceRepo];
		expect(partial?.draft).toBe(true);
		expect(partial?.assets.filter((asset) => handoffNames.includes(asset.name))).toHaveLength(
			2,
		);
		await publishSourceFn();
		const published = await harness.stateFn();
		expect(published.releases[sourceRepo]?.assets.map((asset) => asset.name).sort()).toEqual(
			Object.values(harness.plan.assets).flat().sort(),
		);
		expect(published.releases[sourceRepo]?.draft).toBe(false);
		await publishSourceFn();
		expect(await harness.stateFn()).toEqual(published);
		expect(
			(await harness.callsFn()).filter((call) => call.args.includes("DELETE")),
		).toHaveLength(5);
	});

	it("rejects a missing exact tagged changelog before build planning", async () => {
		await harness.runFn("plan", "Require release changelog");
		await rm(join(harness.root, "changelog", `${tag}.md`));
		await writeFile(join(harness.root, "changelog/1.2.3-dev.1.md"), changelog);
		await expect(harness.runFn("plan", "Require release changelog")).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining(`changelog/${tag}.md`),
		});
	});

	it("publishes every native installer in the source release", async () => {
		await harness.runFn("plan", "Create or resume release draft");
		await harness.runFn("plan", "Create or resume release draft");
		for (const game of harness.plan.games) {
			for (const platform of harness.plan.platforms) {
				const directory = join(harness.root, ".out/desktop/release");
				await mkdir(directory, {
					recursive: true,
				});
				for (const extension of platform.extensions)
					await writeFile(
						join(directory, `Serakki.${extension}`),
						`installer ${game.project}/${platform.artifact}/${extension}`,
					);
				await writeFile(join(directory, "game-data.tar"), "internal input");
				await harness.runFn("package", "Name the installer assets by game", {
					SERAKKI_RELEASE_PROJECT: game.project,
					SERAKKI_RELEASE_PLATFORM: platform.artifact,
					SERAKKI_RELEASE_EXTENSIONS: JSON.stringify(platform.extensions),
				});
				await uploadFn();
				await rm(join(harness.root, ".release/packages"), {
					recursive: true,
				});
			}
		}
		expect((await harness.stateFn()).releases[sourceRepo]?.draft).toBe(true);
		await publishSourceFn();
		const state = await harness.stateFn();
		const source = state.releases[sourceRepo];
		expect(source?.assets.map((asset) => asset.name).sort()).toEqual(
			Object.values(harness.plan.assets).flat().sort(),
		);
		expect(source).toMatchObject({
			draft: false,
			title: tag,
			body: changelog,
		});
		expect(Object.keys(state.releases)).toEqual([
			sourceRepo,
		]);
		const calls = await harness.callsFn();
		expect(calls.every((call) => call.repo === sourceRepo)).toBe(true);
		const creates = calls.filter((call) => call.args[1] === "create");
		expect(creates).toHaveLength(1);
		expect(creates[0]?.args).toContain("--verify-tag");
	});

	it("rejects missing or ambiguous platform output before uploading a partial distribution", async () => {
		const directory = join(harness.root, ".out/desktop/release");
		await mkdir(directory, {
			recursive: true,
		});
		const env = {
			SERAKKI_RELEASE_PROJECT: "serakki",
			SERAKKI_RELEASE_PLATFORM: "windows-x64",
			SERAKKI_RELEASE_EXTENSIONS: '["exe","zip"]',
		};
		await writeFile(join(directory, "Serakki.exe"), "installer");
		await expect(
			harness.runFn("package", "Name the installer assets by game", env),
		).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining("nonempty zip installer"),
		});
		await writeFile(join(directory, "Serakki.exe"), "installer");
		await writeFile(join(directory, "duplicate.exe"), "another installer");
		await expect(
			harness.runFn("package", "Name the installer assets by game", env),
		).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining("nonempty exe installer"),
		});
	});

	it("resumes partial uploads in the same draft and refuses to replace published installers", async () => {
		await harness.runFn("plan", "Create or resume release draft");
		await stageMacFn();
		await harness.saveStateFn({
			...(await harness.stateFn()),
			failUploadAfter: 1,
		});
		await expect(uploadFn()).rejects.toThrow("during upload");
		expect((await harness.stateFn()).releases[sourceRepo]?.assets).toHaveLength(1);
		await expect(publishSourceFn()).rejects.toMatchObject({
			code: 1,
			stdout: expect.stringContaining("complete game/platform"),
		});
		await uploadFn();
		const state = await harness.stateFn();
		expect(state.releases[sourceRepo]?.assets).toHaveLength(2);
		const release = state.releases[sourceRepo];
		if (!release) throw new Error("Missing draft");
		release.draft = false;
		await harness.saveStateFn(state);
		await expect(uploadFn()).rejects.toThrow();
		expect(await harness.stateFn()).toEqual(state);
		await expect(harness.runFn("plan", "Create or resume release draft")).rejects.toMatchObject(
			{
				code: 1,
				stdout: expect.stringContaining("already published"),
			},
		);
	});

	it("rejects another run's draft at planning, upload and finalization before mixing release outputs", async () => {
		await sourceDraftFn();
		await stageMacFn();
		const before = await harness.stateFn();
		for (const [job, step] of [
			[
				"plan",
				"Create or resume release draft",
			],
			[
				"package",
				"Upload installers directly to release draft",
			],
			[
				"publish_release",
				"Publish GitHub release",
			],
		]) {
			if (!job || !step) throw new Error("Missing draft owner fixture step");
			await expect(
				harness.runFn(job, step, {
					GITHUB_RUN_ID: "67890",
				}),
			).rejects.toMatchObject({
				code: 1,
			});
			expect(await harness.stateFn()).toEqual(before);
		}
		await publishSourceFn();
		expect((await harness.stateFn()).releases[sourceRepo]?.draft).toBe(false);
	});

	it.each([
		"missing",
		"extra",
		"foreign-handoff",
		"unfinished",
		"empty",
	])(
		"keeps the source draft unpublished when the matrix has an %s asset defect",
		async (defect) => {
			await sourceDraftFn();
			const state = await harness.stateFn();
			const assets = state.releases[sourceRepo]?.assets;
			if (!assets?.[0]) throw new Error("Missing fixture assets");
			if (defect === "missing") assets.pop();
			if (defect === "extra" || defect === "foreign-handoff") {
				const extra = completeReleaseFn([
					defect === "extra" ? "serakki-game.tar" : "internal-other-run-serakki-game.tar",
				]).assets[0];
				if (!extra) throw new Error("Missing extra fixture asset");
				assets.push(extra);
			}
			if (defect === "unfinished") assets[0].state = "starter";
			if (defect === "empty") assets[0].size = 0;
			await harness.saveStateFn(state);
			await expect(publishSourceFn()).rejects.toMatchObject({
				code: 1,
				stdout: expect.stringContaining("complete game/platform"),
			});
			expect(await harness.stateFn()).toEqual(state);
		},
	);

	it("retries a lost source publication response without replacing published assets", async () => {
		await sourceDraftFn();
		await harness.saveStateFn({
			...(await harness.stateFn()),
			losePublishResponse: true,
		});
		await expect(publishSourceFn()).rejects.toThrow("after publication");
		const published = await harness.stateFn();
		await publishSourceFn();
		expect(await harness.stateFn()).toEqual(published);
		const calls = await harness.callsFn();
		expect(calls.filter((call) => call.args.includes("--draft=false"))).toHaveLength(1);
		expect(calls.some((call) => call.args[1] === "upload")).toBe(false);
	});
});
