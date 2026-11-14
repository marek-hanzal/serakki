import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { cpus, platform, arch, release, totalmem } from "node:os";
import { resolve, relative } from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { Effect } from "effect";
import { build } from "vite";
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
		Effect.tryPromise({
			try: async (signal) => {
				const root = resolve(repository);
				const output = resolve(root, ".out/engine-benchmark");
				await mkdir(output, {
					recursive: true,
				});
				const inputs = new Map<string, string>();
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
					console.error(`Benchmark ${scenario.name}: ${scenario.rooms.length} Spaces`);
					const at = performance.now();
					await new Promise<void>((resolveFn, rejectFn) => {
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
						let log = "";
						const stopFn = () => child.kill("SIGTERM");
						const timer = setTimeout(stopFn, 20 * 60_000);
						signal.addEventListener("abort", stopFn, {
							once: true,
						});
						if (signal.aborted) stopFn();
						child.stdout.on("data", (bytes) => {
							log += String(bytes);
						});
						child.stderr.on("data", (bytes) => {
							log += String(bytes);
							process.stderr.write(bytes);
						});
						child.once("error", rejectFn);
						child.once("close", (code) => {
							clearTimeout(timer);
							signal.removeEventListener("abort", stopFn);
							void writeFile(resolve(output, `${scenario.name}.log`), log).then(
								() =>
									code === 0 && !signal.aborted
										? resolveFn()
										: rejectFn(
												new Error(
													`${scenario.name} failed (${code}); see ${scenario.name}.log`,
												),
											),
								rejectFn,
							);
						});
					});
					totals.push(performance.now() - at);
					const result = EngineBenchmarkResultSchema.parse(
						JSON.parse(await readFile(resultPath, "utf8")),
					);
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
		}),
);
