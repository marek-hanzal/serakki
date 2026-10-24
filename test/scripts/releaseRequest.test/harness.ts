import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { TestContext } from "vitest";

const execFileFn = promisify(execFile);
export const changelog = "Release notes with `AVIF`, literal $HOME and český text.\n";
export const projectPaths = [
	"game/serakki-mini/project.json",
	"game/serakki/project.json",
	"game/third-game/project.json",
];
export const versionPaths = [
	"package.json",
	"package-lock.json",
	...projectPaths,
];
export const untouchedProjects = [
	"game/local-only/project.json",
	"game/third-game/nested/project.json",
];

export const createReleaseRequestHarnessFn = (
	context: Pick<TestContext, "signal" | "onTestFinished">,
) => {
	let directory: string | undefined;
	let active = true;
	let stopping: Promise<void> | undefined;
	const children = new Set<{
		child: ChildProcessWithoutNullStreams;
		closed: Promise<void>;
	}>();
	const stopFn = () => {
		active = false;
		stopping ??= Promise.allSettled(
			Array.from(children, async ({ child, closed }) => {
				if (child.pid !== undefined) {
					if (process.platform === "win32") {
						if (child.exitCode === null && child.signalCode === null) {
							try {
								await execFileFn("taskkill", [
									"/PID",
									String(child.pid),
									"/T",
									"/F",
								]);
							} catch (error) {
								if (child.exitCode === null && child.signalCode === null)
									throw error;
							}
						}
					} else {
						try {
							process.kill(-child.pid, "SIGKILL");
						} catch (error) {
							if (
								!(
									error instanceof Error &&
									"code" in error &&
									error.code === "ESRCH"
								)
							)
								throw error;
						}
					}
				}
				await closed;
			}),
		).then((results) => {
			const errors = results.flatMap((result) =>
				result.status === "rejected"
					? [
							result.reason,
						]
					: [],
			);
			if (errors.length)
				throw new AggregateError(errors, "Release fixture subprocess cleanup failed.");
		});
		return stopping;
	};
	const abortFn = () => {
		void stopFn().catch(() => undefined);
	};
	context.signal.addEventListener("abort", abortFn, {
		once: true,
	});
	const runFn = (
		command: string,
		args: readonly string[],
		options: {
			cwd: string;
			env?: NodeJS.ProcessEnv;
		},
	) => {
		context.signal.throwIfAborted();
		if (!active) throw new Error("The release fixture is closed.");
		const child = spawn(command, args, {
			...options,
			detached: process.platform !== "win32",
		});
		const closed = Promise.withResolvers<void>();
		const entry = {
			child,
			closed: closed.promise,
		};
		children.add(entry);
		let stdout = "",
			stderr = "";
		let startError: Error | undefined;
		child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
			stdout += chunk;
		});
		child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			stderr += chunk;
		});
		const result = new Promise<{
			stdout: string;
			stderr: string;
		}>((resolveFn, rejectFn) => {
			child.once("error", (error) => {
				startError = error;
			});
			child.once("close", (code, signal) => {
				children.delete(entry);
				closed.resolve();
				if (startError) rejectFn(startError);
				else if (code === 0)
					resolveFn({
						stdout,
						stderr,
					});
				else
					rejectFn(
						Object.assign(
							new Error(`Command failed: ${command} ${args.join(" ")}\n${stderr}`),
							{
								code,
								signal,
								stdout,
								stderr,
							},
						),
					);
			});
		});
		// A timed-out test may abandon the result; cleanup still joins the actual pipe/process close.
		void result.catch(() => undefined);
		return {
			child,
			result,
		};
	};
	context.onTestFinished(async () => {
		try {
			const stopped = stopFn();
			// Setup can still be completing a native filesystem write when its timeout fires.
			await preparation.catch(() => undefined);
			await stopped;
			if (directory !== undefined)
				await rm(directory, {
					recursive: true,
					force: true,
				});
		} finally {
			context.signal.removeEventListener("abort", abortFn);
		}
	});
	const prepareFn = async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-release-request-"));
		directory = root;
		context.signal.throwIfAborted();
		const gitFn = (...args: string[]) =>
			runFn("git", args, {
				cwd: root,
			}).result;
		for (const folder of [
			"bin",
			".mock",
			"changelog",
		])
			await mkdir(join(root, folder));
		await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
		const realArgc = (
			await runFn(
				"which",
				[
					"argc",
				],
				{
					cwd: root,
				},
			).result
		).stdout.trim();
		await copyFile(
			resolve("test/scripts/releaseRequest.test/editor.mjs"),
			join(root, "bin/release editor.mjs"),
		);
		await writeFile(join(root, "changelog/TEMPLATE.md"), "Template release notes\n");
		const manifest = {
			name: "release-fixture",
			version: "0.5.0",
			private: true,
		};
		await writeFile(join(root, "package.json"), JSON.stringify(manifest));
		await writeFile(
			join(root, "package-lock.json"),
			JSON.stringify({
				name: manifest.name,
				version: manifest.version,
				lockfileVersion: 3,
				packages: {
					"": {
						name: manifest.name,
						version: manifest.version,
					},
				},
			}),
		);
		for (const project of [
			...projectPaths,
			...untouchedProjects,
		]) {
			await mkdir(join(root, project, ".."), {
				recursive: true,
			});
			await writeFile(
				join(root, project),
				JSON.stringify({
					id: project,
					serakki: "0.5.0",
					version: "42.7.1",
					revision: 19,
					authored: {
						literal: "$HOME and `AVIF`",
						unknown: [
							1,
							true,
							null,
						],
					},
				}),
			);
		}
		await writeFile(
			join(root, ".gitignore"),
			"bin/\n.mock/\n.out/\n*.local\n.steam/sdk/\norigin.git/\ngame/local-only/\n",
		);
		for (const library of [
			"osx/libsteam_api.dylib",
			"win64/steam_api64.dll",
			"linux64/libsteam_api.so",
		]) {
			const path = join(root, ".steam/sdk/redistributable_bin", library);
			await mkdir(join(path, ".."), {
				recursive: true,
			});
			await writeFile(path, "Steam SDK fixture");
		}
		await mkdir(join(root, ".steam/serakki-mini/steampipe"), {
			recursive: true,
		});
		await writeFile(join(root, ".steam/user.local"), "release_fixture\n");
		await copyFile(
			resolve(".steam/serakki-mini/steampipe/app_build_5475010.vdf"),
			join(root, ".steam/serakki-mini/steampipe/app_build_5475010.vdf"),
		);
		await mkdir(join(root, ".steam/sdk/tools/ContentBuilder/builder_osx"), {
			recursive: true,
		});
		await writeFile(
			join(root, ".steam/sdk/tools/ContentBuilder/builder_osx/steamcmd.sh"),
			'exec node "$SERAKKI_RELEASE_STEAM_FIXTURE" steamcmd "$@"\n',
		);
		for (const tag of [
			"v1.2.3",
			"v1.2.3-dev.1",
		])
			await writeFile(join(root, "changelog", `${tag}.md`), changelog);
		await writeFile(join(root, ".mock/calls.jsonl"), "");
		await writeFile(join(root, ".mock/build-calls.jsonl"), "");
		await writeFile(join(root, ".mock/utility-calls.jsonl"), "");
		await writeFile(join(root, ".mock/steam-calls.jsonl"), "");
		await writeFile(join(root, ".mock/publisher-calls.jsonl"), "");
		await writeFile(join(root, ".mock/state.json"), "{}");
		await gitFn("init", "-q", "-b", "main");
		await gitFn("config", "user.email", "fixture@example.invalid");
		await gitFn("config", "user.name", "Release fixture");
		let headSha = "";
		const commitFn = async () => {
			await gitFn("add", "-A");
			await gitFn("commit", "-qm", "Release fixture");
			headSha = (await gitFn("rev-parse", "HEAD")).stdout.trim();
		};
		await commitFn();
		await gitFn("init", "-q", "--bare", "origin.git");
		await gitFn("remote", "add", "origin", join(root, "origin.git"));
		await gitFn("push", "-qu", "origin", "main");
		let releaseInput = "";
		const releaseFn = (version = "1.2.3-dev.1", ...args: string[]) => {
			const command = runFn(
				"bash",
				[
					"Argcfile.sh",
					"release",
					version,
					...args,
				],
				{
					cwd: root,
					env: {
						...process.env,
						SERAKKI_MISE_ACTIVE: "1",
						SERAKKI_RELEASE_ARGC: realArgc,
						SERAKKI_RELEASE_STEAM_FIXTURE: resolve(
							"test/scripts/releaseRequest.test/command.mjs",
						),
						EDITOR: `node "${join(root, "bin/release editor.mjs")}" --wait`,
						EDITED_CHANGELOG: changelog,
						PATH: `${resolve("test/scripts/releaseRequest.test/bin")}${delimiter}${process.env.PATH}`,
					},
				},
			);
			command.child.stdin?.end(releaseInput);
			return command.result;
		};
		const callsFn = async (path = ".mock/calls.jsonl") =>
			(await readFile(join(root, path), "utf8"))
				.trim()
				.split("\n")
				.filter(Boolean)
				.map((line) => z.array(z.string()).parse(JSON.parse(line)));
		const filesFn = async (paths = versionPaths) =>
			Object.fromEntries(
				await Promise.all(
					paths.map(async (path) => [
						path,
						await readFile(join(root, path)),
					]),
				),
			);
		return {
			root,
			gitFn,
			commitFn,
			releaseFn,
			callsFn,
			filesFn,
			get headSha() {
				return headSha;
			},
			set releaseInput(value: string) {
				releaseInput = value;
			},
		};
	};
	const preparation = prepareFn();
	return preparation;
};
