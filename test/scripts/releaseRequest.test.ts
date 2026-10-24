import { mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it as baseIt } from "vitest";
import {
	changelog,
	createReleaseRequestHarnessFn,
	projectPaths,
	untouchedProjects,
} from "./releaseRequest.test/harness";

const it = baseIt.extend<{
	harness: Awaited<ReturnType<typeof createReleaseRequestHarnessFn>>;
}>({
	harness: async ({ signal, onTestFinished }, useFn) => {
		await useFn(
			await createReleaseRequestHarnessFn({
				signal,
				onTestFinished,
			}),
		);
	},
});

describe("local release preparation", () => {
	it("commits a new saved changelog together with the version before tagging and building", async ({
		harness,
	}) => {
		const { root, gitFn, releaseFn, callsFn } = harness;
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
		expect(await readdir(join(root, ".out/release"))).toHaveLength(6);
	});

	it.for([
		[
			"declined",
			"n\n",
		],
		[
			"unanswered",
			"",
		],
	])("keeps a %s draft without a commit, tag or build", async ([_, input], { harness }) => {
		const { root, gitFn, releaseFn, callsFn } = harness;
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

	it.for([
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
	])("stops on %s before committing or building", async ([_, state, code], { harness }) => {
		const { root, gitFn, releaseFn, callsFn } = harness;
		harness.releaseInput = "Y\n";
		await writeFile(join(root, ".mock/state.json"), JSON.stringify(state));
		await expect(releaseFn("1.2.4")).rejects.toMatchObject({
			code,
		});
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it("rejects a committed directory at the changelog path before tagging or building", async ({
		harness,
	}) => {
		const { root, gitFn, releaseFn, callsFn, commitFn } = harness;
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

	it.for([
		"v1.2.3",
		"v1.2.3-dev.1",
	])(
		"commits the existing notes and version for %s before local artifact production",
		async (tag, { harness }) => {
			const { root, gitFn, releaseFn, callsFn } = harness;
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
						`${edition}-arm64.dmg`,
						`${edition}-x64.exe`,
						`${edition}-x64.AppImage`,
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
			const steamCalls = await callsFn(".mock/steam-calls.jsonl");
			expect(steamCalls).toHaveLength(3);
			expect(steamCalls.every((args) => args.includes("release_fixture"))).toBe(true);
			expect(steamCalls[0]?.slice(2, 4)).toEqual([
				"+@NoPromptForPassword",
				"0",
			]);
			for (const args of steamCalls.slice(1))
				expect(args.slice(2, 4)).toEqual([
					"+@NoPromptForPassword",
					"1",
				]);
			expect(steamCalls[0]).not.toContain("+run_app_build");
			expect(steamCalls[1]).toContain("-preview");
			expect(steamCalls[2]).not.toContain("-preview");
			for (const args of steamCalls.slice(1)) {
				expect(args).toContain(`Serakki Mini ${tag.slice(1)} - ${released}`);
				expect(await realpath(args.at(-2) ?? "")).toBe(
					await realpath(
						join(root, ".steam/serakki-mini/steampipe/app_build_5475010.vdf"),
					),
				);
			}
			const steamInput = await readFile(join(root, ".mock/steam-upload-input.vdf"), "utf8");
			expect(steamInput).toMatch(/"AppID"\s+"5475010"/);
			expect(steamInput).toMatch(/"SetLive"\s+"test"/);
			expect(await callsFn(".mock/publisher-calls.jsonl")).toEqual([]);
		},
	);

	it.for([
		200,
		201,
	])(
		"verifies only the fresh Mini BuildID after live activation HTTP %s",
		async (httpStatus, { harness }) => {
			const { root, releaseFn, callsFn } = harness;
			await writeFile(
				join(root, ".steam/publisher.local"),
				JSON.stringify({
					key: "0123456789abcdef0123456789abcdef",
					steamId: "76561198000000000",
				}),
			);
			await writeFile(
				join(root, ".mock/state.json"),
				JSON.stringify({
					publisherNeedsConfirmation: httpStatus === 201,
				}),
			);
			const result = await releaseFn(undefined, "--live");
			const steamCalls = await callsFn(".mock/steam-calls.jsonl");
			const input = steamCalls[1]?.at(-2) ?? "";
			expect(steamCalls[2]?.at(-2)).toBe(input);
			const vdf = await readFile(input, "utf8");
			expect(vdf).toMatch(/"SetLive"\s+""/);
			for (const [key, target] of [
				[
					"ContentRoot",
					".out/steam/mini",
				],
				[
					"BuildOutput",
					".out/steam/steampipe/mini",
				],
			]) {
				const relative = vdf.match(new RegExp(`"${key}"\\s+"([^"]+)"`))?.[1] ?? "";
				expect(await realpath(resolve(dirname(input), relative))).toBe(
					await realpath(join(root, target)),
				);
			}
			const publisherCalls = await callsFn(".mock/publisher-calls.jsonl");
			expect(publisherCalls).toHaveLength(3);
			expect(publisherCalls[0]).toContain(
				"https://partner.steam-api.com/ISteamApps/GetAppBetas/v1/",
			);
			expect(
				await readFile(
					join(root, ".steam/serakki-mini/steampipe/app_build_5475010.vdf"),
					"utf8",
				),
			).toMatch(/"SetLive"\s+"test"/);
			expect(publisherCalls[1]).toEqual(
				expect.arrayContaining([
					"POST",
					"appid=5475010",
					"buildid=12345",
					"betakey=public",
					"steamid=76561198000000000",
				]),
			);
			expect(publisherCalls[2]).toContain("GET");
			expect(JSON.stringify(publisherCalls)).not.toContain(
				"0123456789abcdef0123456789abcdef",
			);
			expect(result.stdout + result.stderr).not.toContain("0123456789abcdef0123456789abcdef");
			expect(
				JSON.parse(
					await readFile(
						join(root, ".out/steam/steampipe/mini/default-activation.json"),
						"utf8",
					),
				),
			).toMatchObject({
				buildId: "12345",
				branch: "default",
				active: true,
			});
			expect(result.stdout).toContain("delivered to Steam default");
		},
	);

	it.for([
		"missing",
		"refused",
	])("rejects a %s live publisher before release mutations", async (failure, { harness }) => {
		const { root, releaseFn, gitFn, callsFn } = harness;
		if (failure !== "missing")
			await writeFile(
				join(root, ".steam/publisher.local"),
				JSON.stringify({
					key: "0123456789abcdef0123456789abcdef",
					steamId: "76561198000000000",
				}),
			);
		if (failure === "refused")
			await writeFile(
				join(root, ".mock/state.json"),
				JSON.stringify({
					publisherReadFails: true,
				}),
			);
		await expect(releaseFn(undefined, "--live")).rejects.toThrow();
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await callsFn(".mock/build-calls.jsonl")).toEqual([]);
	});

	it.for([
		"refused",
		"pending",
	])(
		"does not report a %s default activation as a completed release",
		async (failure, { harness }) => {
			const { root, releaseFn, callsFn } = harness;
			await writeFile(
				join(root, ".steam/publisher.local"),
				JSON.stringify({
					key: "0123456789abcdef0123456789abcdef",
					steamId: "76561198000000000",
				}),
			);
			await writeFile(
				join(root, ".mock/state.json"),
				JSON.stringify(
					failure === "pending"
						? {
								publisherPending: true,
							}
						: {
								publisherActivationFails: true,
							},
				),
			);
			await expect(releaseFn(undefined, "--live")).rejects.toThrow(/default activation/);
			const calls = await callsFn(".mock/publisher-calls.jsonl");
			expect(calls.filter((args) => args.includes("POST"))).toHaveLength(1);
			if (failure === "pending")
				expect(
					JSON.parse(
						await readFile(
							join(root, ".out/steam/steampipe/mini/default-activation.json"),
							"utf8",
						),
					).active,
				).toBe(false);
		},
	);

	it("rejects an unavailable builder login before creating a release commit or tag", async ({
		harness,
	}) => {
		const { root, gitFn, releaseFn } = harness;
		await writeFile(
			join(root, ".mock/state.json"),
			JSON.stringify({
				steamLoginFails: true,
			}),
		);
		await rm(join(root, ".steam/user.local"));
		harness.releaseInput = "release_fixture\n";
		const before = await harness.filesFn();
		await expect(releaseFn()).rejects.toMatchObject({
			code: 6,
		});
		expect(await harness.filesFn()).toEqual(before);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await harness.callsFn(".mock/build-calls.jsonl")).toEqual([]);
		await expect(readFile(join(root, ".steam/user.local"))).rejects.toMatchObject({
			code: "ENOENT",
		});
	});

	it("remembers the first successfully admitted account locally and reuses it on retry", async ({
		harness,
	}) => {
		const { root, releaseFn, gitFn } = harness;
		await rm(join(root, ".steam/user.local"));
		harness.releaseInput = "release_fixture\n";
		await releaseFn();
		expect(await readFile(join(root, ".steam/user.local"), "utf8")).toBe("release_fixture\n");
		expect((await gitFn("ls-files", ".steam/user.local")).stdout).toBe("");
		harness.releaseInput = "";
		await releaseFn();
		expect(
			(await harness.callsFn(".mock/steam-calls.jsonl")).every((args) =>
				args.includes("release_fixture"),
			),
		).toBe(true);
	});

	it("preserves a concurrent project edit during login before any version preparation", async ({
		harness,
	}) => {
		const { root, releaseFn, gitFn } = harness;
		await writeFile(
			join(root, ".mock/state.json"),
			JSON.stringify({
				steamLoginChangesCheckout: true,
			}),
		);
		const before = await harness.filesFn([
			"package.json",
			"package-lock.json",
		]);
		await expect(releaseFn()).rejects.toThrow(/Checkout changed during Steam login/);
		expect(await readFile(join(root, "game/third-game/project.json"), "utf8")).toBe(
			"Concurrent project edit\n",
		);
		expect(
			await harness.filesFn([
				"package.json",
				"package-lock.json",
			]),
		).toEqual(before);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(harness.headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await harness.callsFn(".mock/utility-calls.jsonl")).toEqual([]);
	});

	it.for([
		{
			reason: "failed packaging",
			state: {
				packagingFails: true,
			},
			code: 7,
		},
		{
			reason: "incomplete Mini payload",
			state: {
				missingMiniLinux: true,
			},
			code: 1,
		},
		{
			reason: "concurrent source edit",
			state: {
				buildChangesCheckout: true,
			},
			code: 1,
		},
	])("does not submit content after $reason", async ({ state, code }, { harness }) => {
		await writeFile(join(harness.root, ".mock/state.json"), JSON.stringify(state));
		await expect(harness.releaseFn()).rejects.toMatchObject({
			code,
		});
		expect(
			(await harness.callsFn(".mock/steam-calls.jsonl")).filter((args) =>
				args.includes("+run_app_build"),
			),
		).toEqual([]);
	});

	it.for([
		{
			reason: "preview",
			state: {
				steamPreviewFails: true,
			},
			submissions: 1,
		},
		{
			reason: "upload",
			state: {
				steamUploadFails: true,
			},
			submissions: 2,
		},
	])(
		"rejects a failed $reason even if SteamCMD exits zero",
		async ({ state, submissions }, { harness }) => {
			const { root, releaseFn, gitFn } = harness;
			await writeFile(join(root, ".mock/state.json"), JSON.stringify(state));
			const output = join(root, ".out/steam/steampipe/mini");
			await mkdir(output, {
				recursive: true,
			});
			await writeFile(
				join(output, "app_build_5475010.log"),
				"Successfully finished AppID 5475010 build preview.\nSuccessfully finished AppID 5475010 build (BuildID 9).\n",
			);
			await expect(releaseFn()).rejects.toMatchObject({
				code: 1,
			});
			expect(
				(await harness.callsFn(".mock/steam-calls.jsonl")).filter((args) =>
					args.includes("+run_app_build"),
				),
			).toHaveLength(submissions);
			expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(
				(await gitFn("rev-parse", "HEAD")).stdout.trim(),
			);
		},
	);

	it.for([
		false,
		true,
	])(
		"reports an upload without live activation after a concurrent edit (live=%s)",
		async (live, { harness }) => {
			if (live)
				await writeFile(
					join(harness.root, ".steam/publisher.local"),
					JSON.stringify({
						key: "0123456789abcdef0123456789abcdef",
						steamId: "76561198000000000",
					}),
				);
			await writeFile(
				join(harness.root, ".mock/state.json"),
				JSON.stringify({
					uploadChangesCheckout: true,
				}),
			);
			await expect(
				harness.releaseFn(
					undefined,
					...(live
						? [
								"--live",
							]
						: []),
				),
			).rejects.toThrow(/Mini was uploaded, but the checkout changed/);
			expect(await readFile(join(harness.root, "unrelated.txt"), "utf8")).toBe(
				"Concurrent edit\n",
			);
			expect(
				(await harness.callsFn(".mock/publisher-calls.jsonl")).filter((args) =>
					args.includes("POST"),
				),
			).toEqual([]);
		},
	);

	it("refuses an existing immutable tag at another commit", async ({ harness }) => {
		const { root, gitFn, releaseFn, callsFn, commitFn } = harness;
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

	it("refuses to repair version stamps behind an existing tag even at current HEAD", async ({
		harness,
	}) => {
		const { gitFn, releaseFn, callsFn } = harness;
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

	it.for([
		"malformed manifest",
		"failed npm write",
	])(
		"restores every versioned file after a %s without tagging or building",
		async (failure, { harness }) => {
			const { root, gitFn, releaseFn, callsFn, commitFn } = harness;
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
		},
	);

	it("refuses a missing tracked project manifest in a sparse checkout", async ({ harness }) => {
		const { root, gitFn, releaseFn, callsFn } = harness;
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

	it.for([
		"feature branch",
		"dirty checkout",
		"invalid version",
		"incomplete Steam SDK",
		"missing Steam uploader",
		"missing Steam account input",
	])("rejects a %s before changing release files or building", async (reason, { harness }) => {
		const { root, gitFn, releaseFn, callsFn } = harness;
		if (reason === "feature branch") await gitFn("switch", "-qc", "work-in-progress");
		if (reason === "dirty checkout")
			await writeFile(join(root, "game/third-game/project.json"), "unfinished user edit");
		if (reason === "incomplete Steam SDK")
			await rm(join(root, ".steam/sdk/redistributable_bin/win64/steam_api64.dll"));
		if (reason === "missing Steam uploader")
			await rm(join(root, ".steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh"));
		if (reason === "missing Steam account input") await rm(join(root, ".steam/user.local"));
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
