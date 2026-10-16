import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { z } from "zod";

export const sourceRepo = "marek-hanzal/serakki";
export const miniRepo = "marek-hanzal/serakki-game";
export const tag = "v1.2.3-dev.1";
export const runId = "12345";
export const changelog = "Smaller downloads with `AVIF`, literal $HOME, and český text.\n";
const execFileFn = promisify(execFile);
const workflow = z
	.object({
		jobs: z.record(
			z.string(),
			z.object({
				steps: z.array(
					z.object({
						name: z.string(),
						run: z.string().optional(),
					}),
				),
			}),
		),
	})
	.parse(parse(await readFile(".github/workflows/release.yml", "utf8")));
const stateSchema = z.object({
	releases: z.record(
		z.string(),
		z.object({
			draft: z.boolean(),
			title: z.string(),
			body: z.string(),
			assets: z.array(
				z.object({
					id: z.number(),
					name: z.string(),
					bytes: z.string(),
					size: z.number(),
					digest: z.string(),
					state: z.string(),
				}),
			),
		}),
	),
	failUploadAfter: z.number().optional(),
	failDeleteAfter: z.number().optional(),
	losePublishResponse: z.boolean().optional(),
	corruptUpload: z.boolean().optional(),
});
const planSchema = z.object({
	assets: z.record(z.string(), z.array(z.string())),
	games: z.array(
		z.object({
			project: z.string(),
			mode: z.string(),
		}),
	),
	platforms: z.array(
		z.object({
			artifact: z.string(),
			extensions: z.array(z.string()),
		}),
	),
});

export const completeReleaseFn = (names: readonly string[], draft = true) => ({
	draft,
	title: draft ? `${tag} (run ${runId})` : tag,
	body: changelog,
	assets: names.map((name) => {
		const bytes = `immutable bytes: ${name}`;
		return {
			id: Number.parseInt(createHash("sha256").update(name).digest("hex").slice(0, 12), 16),
			name,
			bytes,
			size: Buffer.byteLength(bytes),
			digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
			state: "uploaded",
		};
	}),
});

export const createReleaseHarnessFn = async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki release "));
	await mkdir(join(root, "bin"));
	await mkdir(join(root, "changelog"));
	await writeFile(join(root, "changelog", `${tag}.md`), changelog);
	const versionPaths = [
		"package.json",
		"package-lock.json",
		"game/serakki/project.json",
		"game/serakki-mini/project.json",
		"game/third-game/project.json",
	];
	await writeFile(
		join(root, "package.json"),
		JSON.stringify({
			version: tag.slice(1),
		}),
	);
	await writeFile(
		join(root, "package-lock.json"),
		JSON.stringify({
			version: tag.slice(1),
			packages: {
				"": {
					version: tag.slice(1),
				},
			},
		}),
	);
	for (const project of versionPaths.slice(2)) {
		await mkdir(join(root, project, ".."), {
			recursive: true,
		});
		await writeFile(
			join(root, project),
			JSON.stringify({
				serakki: tag.slice(1),
				version: "7.8.9",
				revision: 42,
			}),
		);
	}
	await execFileFn(
		"git",
		[
			"init",
			"-q",
		],
		{
			cwd: root,
		},
	);
	await execFileFn(
		"git",
		[
			"add",
			"--",
			...versionPaths,
		],
		{
			cwd: root,
		},
	);

	await writeFile(
		join(root, "bin/gh"),
		await readFile("test/scripts/releasePublication.test/gh.mjs"),
		{
			mode: 0o755,
		},
	);
	const saveStateFn = (state: z.infer<typeof stateSchema>) =>
		writeFile(join(root, "state.json"), JSON.stringify(state));
	const stateFn = async () =>
		stateSchema.parse(JSON.parse(await readFile(join(root, "state.json"), "utf8")));
	await saveStateFn({
		releases: {},
	});
	await writeFile(join(root, "calls.jsonl"), "");
	let assets: Record<string, string[]> = {};
	let games: Array<{
		project: string;
		mode: string;
	}> = [];
	const runFn = (job: string, name: string, env: Record<string, string> = {}) => {
		const script = workflow.jobs[job]?.steps.find((step) => step.name === name)?.run;
		if (!script) throw new Error(`Missing executable release step: ${job}/${name}`);
		return execFileFn(
			"bash",
			[
				"-e",
				"-o",
				"pipefail",
				"-c",
				script
					.replaceAll(
						"${{ matrix.game.project }}",
						env.SERAKKI_RELEASE_PROJECT ?? "serakki",
					)
					.replaceAll("${{ matrix.game.mode }}", env.SERAKKI_RELEASE_MODE ?? "game"),
			],
			{
				cwd: root,
				env: {
					...process.env,
					PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
					SERAKKI_RELEASE_TAG: tag,
					SERAKKI_RELEASE_ASSETS: JSON.stringify(assets),
					SERAKKI_RELEASE_GAMES: JSON.stringify(games),
					SERAKKI_RELEASE_MODES: JSON.stringify([
						...new Set(games.map((game) => game.mode)),
					]),
					GITHUB_OUTPUT: join(root, "output"),
					GITHUB_RUN_ID: runId,
					GITHUB_WORKSPACE: root,
					GH_REPO:
						job === "publish_mini" && name === "Publish Mini GitHub release"
							? miniRepo
							: sourceRepo,
					GH_TOKEN: "test-token",
					...env,
				},
			},
		);
	};
	await runFn("plan", "Define release matrix");
	const values = Object.fromEntries(
		(await readFile(join(root, "output"), "utf8"))
			.trim()
			.split("\n")
			.map((line) => {
				const index = line.indexOf("=");
				return [
					line.slice(0, index),
					JSON.parse(line.slice(index + 1)),
				];
			}),
	);
	const plan = planSchema.parse(values);
	assets = plan.assets;
	games = plan.games;
	const callsFn = async () =>
		z
			.array(
				z.object({
					repo: z.string(),
					args: z.array(z.string()),
				}),
			)
			.parse(
				(await readFile(join(root, "calls.jsonl"), "utf8"))
					.trim()
					.split("\n")
					.filter(Boolean)
					.map((line) => JSON.parse(line)),
			);
	return {
		root,
		versionPaths,
		plan,
		runFn,
		saveStateFn,
		stateFn,
		callsFn,
	};
};
