import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { cpus, platform, arch, release, totalmem } from "node:os";
import { resolve, relative } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { Effect } from "effect";
import { build } from "vite";
import { nodeEngineAssetsPlugin } from "~/application-build/plugin/nodeEngineAssetsPlugin";
import { StandaloneNodeViteConfig } from "~/application-build/config/StandaloneNodeViteConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineBenchmarkScenarios } from "~/serakki-utils/constant/EngineBenchmarkScenarios";
import { createEngineBenchmarkConfigFn } from "~/serakki-utils/fn/createEngineBenchmarkConfigFn";
import { renderEngineBenchmarkReportFn } from "~/serakki-utils/fn/renderEngineBenchmarkReportFn";
import { EngineBenchmarkResultSchema } from "~/serakki-utils/schema/EngineBenchmarkResultSchema";

const hashFn = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Repository-only owner: frozen runner, sequential isolated processes, verified inputs and one atomic report. */
export const runEngineBenchmarkFx = Effect.fn("runEngineBenchmarkFx")(
	({ repository }: { readonly repository: string }) =>
		Effect.suspend(() => {
			let stopChildFn = () => {};
			let childFinished: Promise<unknown> = Promise.resolve();
			return Effect.tryPromise({
				try: async (signal) => {
					for (const key of [
						"NODE_OPTIONS",
						"NODE_PATH",
						"TSX_TSCONFIG_PATH",
						"ESBUILD_BINARY_PATH",
						"DYLD_INSERT_LIBRARIES",
						"LD_PRELOAD",
					])
						if (process.env[key])
							throw new Error(`Unpinned benchmark runtime override: ${key}`);
					const root = resolve(repository);
					const output = resolve(root, ".out/engine-benchmark");
					await mkdir(output, {
						recursive: true,
					});
					const inputs = new Map<string, string>();
					for (const input of [
						".out/engine/wasm/serakki-engine.wasm",
						".out/engine/wasm/artifact.json",
						".out/engine/wasm/build-inputs.after.json",
						"src/engine-worker/constant/NodeEngineWasmUrl.ts",
						process.execPath,
					])
						inputs.set(input, hashFn(await readFile(resolve(root, input))));
					const templateBytes = await readFile(
						resolve(root, "benchmark/engine-template.json"),
						"utf8",
					);
					inputs.set("benchmark/engine-template.json", hashFn(templateBytes));
					inputs.set(
						"package-lock.json",
						hashFn(await readFile(resolve(root, "package-lock.json"))),
					);
					await build({
						...StandaloneNodeViteConfig,
						configFile: false,
						root,
						logLevel: "warn",
						plugins: [
							nodeEngineAssetsPlugin(),
							{
								name: "benchmark-inputs",
								enforce: "pre",
								async load(id) {
									if (
										!id.startsWith(root) ||
										id.includes("node_modules") ||
										!/\.(ts|json)$/.test(id)
									)
										return;
									const code = await readFile(id, "utf8");
									inputs.set(relative(root, id), hashFn(code));
									return code;
								},
							},
						],
						resolve: {
							alias: {
								...StandaloneNodeViteConfig.resolve.alias,
								"~shared": resolve(root, "shared"),
							},
						},
						build: {
							...StandaloneNodeViteConfig.build,
							ssr: resolve(root, "src/serakki-utils/engineBenchmark.node.ts"),
							outDir: resolve(output, "build"),
							minify: true,
						},
					});
					const runner = resolve(output, "build/engineBenchmark.node.mjs");
					const bundleHash = hashFn(await readFile(runner));
					const template = GameConfigSchema.parse(JSON.parse(templateBytes));
					const results: EngineBenchmarkResultSchema.Type[] = [];
					const caseInputs: string[] = [];
					const totals: number[] = [];
					const executeFn = promisify(execFile);
					const head = (
						await executeFn(
							"git",
							[
								"rev-parse",
								"HEAD",
							],
							{
								cwd: root,
							},
						)
					).stdout.trim();
					const power =
						platform() === "darwin"
							? (
									await executeFn("pmset", [
										"-g",
										"batt",
									])
								).stdout
									.replaceAll("\n", " ")
									.trim()
							: "Power state not collected on this host.";
					for (const scenario of EngineBenchmarkScenarios) {
						if (signal.aborted) throw new Error("Benchmark interrupted");
						const generated = createEngineBenchmarkConfigFn(template, scenario);
						if (!generated.ok) throw new Error(generated.diagnostic);
						const config = GameConfigSchema.parse(generated.config);
						const inputPath = resolve(output, `${scenario.name}.input.json`);
						const resultPath = resolve(output, `${scenario.name}.result.json`);
						const inputBytes = JSON.stringify({
							name: scenario.name,
							description: scenario.description,
							current: scenario.current,
							hubUids: config.spaces
								.filter(
									(_, index) =>
										scenario.rooms[index].fill >= 0.75 &&
										scenario.rooms[index].activity >= 0.5,
								)
								.map(({ uid }) => uid),
							config,
							...(scenario.gameplay === undefined
								? {}
								: {
										gameplay: scenario.gameplay,
									}),
						});
						caseInputs.push(hashFn(inputBytes));
						await writeFile(inputPath, inputBytes);
						console.error(
							`Benchmark ${scenario.name}: ${scenario.rooms.length} Spaces`,
						);
						const at = performance.now();
						const running = (async () => {
							const child = spawn(
								process.execPath,
								[
									runner,
									inputPath,
									resultPath,
								],
								{
									cwd: root,
									env: {
										...process.env,
										NODE_ENV: "production",
									},
									stdio: [
										"ignore",
										"pipe",
										"pipe",
									],
								},
							);
							let log = "",
								expired = false,
								spawnError: Error | undefined;
							let escalation: ReturnType<typeof setTimeout> | undefined;
							const stopFn = () => {
								if (
									child.exitCode !== null ||
									child.signalCode !== null ||
									escalation !== undefined
								)
									return;
								child.kill("SIGTERM");
								escalation = setTimeout(() => {
									if (child.exitCode === null && child.signalCode === null)
										child.kill("SIGKILL");
								}, 5_000);
							};
							const closed = new Promise<number | null>((resolveFn) => {
								child.once("error", (cause) => {
									spawnError = cause;
								});
								child.once("close", resolveFn);
							});
							stopChildFn = stopFn;
							const timer = setTimeout(() => {
								expired = true;
								stopFn();
							}, 20 * 60_000);
							signal.addEventListener("abort", stopFn, {
								once: true,
							});
							if (signal.aborted) stopFn();
							child.stdout.on("data", (bytes) => {
								log += String(bytes);
							});
							child.stderr.on("data", (bytes) => {
								log += String(bytes);
							});
							try {
								const code = await closed;
								if (
									code !== 0 ||
									signal.aborted ||
									expired ||
									spawnError !== undefined
								)
									throw new Error(
										`${scenario.name} failed (${code}, timeout=${expired}, interrupted=${signal.aborted}); see ${scenario.name}.log`,
										{
											cause: spawnError,
										},
									);
							} finally {
								stopFn();
								await closed;
								clearTimeout(timer);
								clearTimeout(escalation);
								signal.removeEventListener("abort", stopFn);
								stopChildFn = () => {};
								await writeFile(resolve(output, `${scenario.name}.log`), log);
							}
						})();
						childFinished = running.catch(() => undefined);
						await running;
						totals.push(performance.now() - at);
						const result = EngineBenchmarkResultSchema.parse(
							JSON.parse(await readFile(resultPath, "utf8")),
						);
						const diagnostic = JSON.parse(
							await readFile(resultPath + ".diagnostic.json", "utf8"),
						);
						if (
							diagnostic.imageSha256 !==
							inputs.get(".out/engine/wasm/serakki-engine.wasm")
						)
							throw new Error("Observed WASM image differs from the frozen input");
						if (result.name !== scenario.name)
							throw new Error("Mismatched scenario result");
						results.push(result);
					}
					for (const [home, away] of [
						[
							"eight-hubs",
							"eight-hubs-away",
						],
						[
							"small-world",
							"small-world-away",
						],
					]) {
						if (
							results.find(({ name }) => name === home)?.worldHash !==
							results.find(({ name }) => name === away)?.worldHash
						)
							throw new Error(`Paired worlds differ: ${home} / ${away}`);
					}
					for (const [path, expected] of inputs)
						if (hashFn(await readFile(resolve(root, path))) !== expected)
							throw new Error(
								`Benchmark source changed: ${path}; report was not replaced`,
							);
					const sorted = Object.fromEntries(
						[
							...inputs,
						].sort(([a], [b]) => a.localeCompare(b)),
					);
					const sourceHash = hashFn(
						JSON.stringify({
							engineInputs: sorted,
							caseInputs,
						}),
					);
					const machine = `${cpus()[0]?.model}; ${cpus().length} CPUs; ${(totalmem() / 1024 ** 3).toFixed(0)} GiB; ${platform()} ${arch()} ${release()}`;
					const report = renderEngineBenchmarkReportFn({
						results,
						totals,
						machine,
					});
					await writeFile(
						resolve(output, "manifest.json"),
						JSON.stringify(
							{
								recordedAt: new Date().toISOString(),
								machine,
								power,
								head,
								sourceHash,
								bundleHash,
								caseInputs,
								inputs: sorted,
								totals,
							},
							null,
							2,
						),
					);
					await writeFile(resolve(output, "report.md"), report);
					const target = resolve(root, "benchmark/engine.md");
					const pending = resolve(output, "report.pending.md");
					await writeFile(pending, report);
					if (signal.aborted) throw new Error("Benchmark interrupted before publication");
					await rename(pending, target);
					console.error(`Benchmark complete: ${target}`);
				},
				catch: (cause) =>
					new Error("Engine benchmark failed; the previous report is preserved.", {
						cause,
					}),
			}).pipe(
				Effect.onInterrupt(() =>
					Effect.promise(async () => {
						stopChildFn();
						await childFinished;
					}),
				),
			);
		}),
);
