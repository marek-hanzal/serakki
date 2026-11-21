import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { Effect } from "effect";
import { resolve } from "node:path";
import { match } from "ts-pattern";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineBenchmarkScenarios } from "~benchmark/constant/EngineBenchmarkScenarios";
import { UltraConditionEngineBenchmarkScenario } from "~benchmark/constant/UltraConditionEngineBenchmarkScenario";
import { UltraEngineBenchmarkScenario } from "~benchmark/constant/UltraEngineBenchmarkScenario";
import { createEngineBenchmarkConfigFn } from "~benchmark/fn/createEngineBenchmarkConfigFn";
import { mutateParityWorldFn } from "~parity/fn/mutateParityWorldFn";
import { shiftParityIdentitiesFn } from "~parity/fn/shiftParityIdentitiesFn";
import type { ParityScenarioSchema } from "~parity/schema/ParityScenarioSchema";

const candidateShift = 1000;

/**
 * Every parity scenario: the benchmark worlds with their preparation lifecycle,
 * each built project's ticking world, and seeded players on the small benchmark
 * world, every built project and every world harvested from the engine tests.
 */
export const createParityScenariosFx = ({
	root,
	harvest,
	ticks,
	seeds,
	playerSteps,
}: {
	readonly root: string;
	readonly harvest: string;
	readonly ticks: number;
	readonly seeds: number;
	readonly playerSteps: number;
}) =>
	Effect.promise(async () => {
		const scenarios: ParityScenarioSchema.Type[] = [];
		const playersFn = (
			name: string,
			config: ParityScenarioSchema.Type["config"],
			count: number,
			start?: Pick<ParityScenarioSchema.Type, "preferences" | "initial">,
		) => {
			for (let seed = 1; seed <= count; seed++)
				scenarios.push({
					name: `player/${name}/${seed}`,
					config,
					preferences: start?.preferences ?? {
						simpleMode: seed % 3 === 0,
						cheats: seed % 2 === 0,
					},
					initial: start?.initial ?? {
						kind: "new",
						random: [
							seed,
							seed * 7 + 1,
							13,
							17,
						],
					},
					script: {
						kind: "player",
						seed,
						steps: playerSteps,
					},
				});
		};
		const ticksFn = (
			name: string,
			config: ParityScenarioSchema.Type["config"],
			startProduction: boolean,
		) =>
			scenarios.push({
				name,
				config,
				preferences: {
					simpleMode: false,
					cheats: false,
				},
				initial: {
					kind: "new",
					random: [
						1,
						2,
						3,
						4,
					],
				},
				script: {
					kind: "benchmark",
					startProduction,
					ticks,
					stateEvery: 50,
				},
			});

		const template = GameConfigSchema.parse(
			JSON.parse(await readFile(resolve(root, "benchmark/engine-template.json"), "utf8")),
		);
		for (const world of [
			...EngineBenchmarkScenarios,
			UltraEngineBenchmarkScenario,
			UltraConditionEngineBenchmarkScenario,
		]) {
			const generated = createEngineBenchmarkConfigFn(template, world);
			if (!generated.ok) throw new Error(generated.diagnostic);
			const config = {
				kind: "authored",
				value: generated.config,
			} as const;
			ticksFn(`benchmark/${world.name}`, config, world.ultra !== true);
			if (world.name === "scale-008") playersFn("benchmark-scale-008", config, seeds);
		}
		for (const project of await readdir(resolve(root, "project"))) {
			const packPath = resolve(root, "project", project, "build/pack.json");
			if (!existsSync(packPath)) {
				console.error(`Skipping project/${project}: no built pack (serakki-cli game build).`);
				continue;
			}
			const config = {
				kind: "compiled",
				value: GamePackSchema.parse(JSON.parse(await readFile(packPath, "utf8"))).config,
			} as const;
			ticksFn(`project/${project}/ticks`, config, false);
			playersFn(project, config, seeds);
		}
		const files = existsSync(harvest)
			? (await readdir(harvest)).filter((name) => name.endsWith(".bin")).sort()
			: [];
		const skippedFiles: {
			readonly file: string;
			readonly reason: string;
		}[] = [];
		for (const file of files) {
			let bytes: Buffer;
			try {
				bytes = await readFile(resolve(harvest, file));
			} catch (error) {
				skippedFiles.push({
					file,
					reason: String(error),
				});
				continue;
			}
			if (bytes.toString("latin1", 0, 4) === "SKB2") {
				skippedFiles.push({
					file,
					reason: "SKB2 recording. Collect a fresh SKB3 harvest.",
				});
				continue;
			}
			const decoded = decodeEngineMessageFn(bytes, Skb3.MessageKind.Construct);
			if (!decoded.ok) {
				skippedFiles.push({
					file,
					reason: decoded.diagnostic,
				});
				continue;
			}
			const world = decoded.value;
			const harvested = {
				config: {
					kind: "core",
					value: world.config,
				},
				preferences: world.preferences,
				initial: match(world.initial)
					.with(
						{
							kind: "restore_raw",
						},
						({ checkpoint }) => ({
							kind: "restore" as const,
							checkpoint,
						}),
					)
					.otherwise((initial) => initial),
			} as const;
			const name = file.slice(0, 12);
			playersFn(`harvest/${name}`, harvested.config, Math.min(seeds, 2), harvested);
			// Keep raw checkpoint values for the base admission comparison.
			if (world.initial.kind === "restore_raw") continue;
			const shifted = match(world.initial)
				.with(
					{
						kind: "restore",
					},
					({ checkpoint }) =>
						CheckpointSchema.safeParse(shiftParityIdentitiesFn(checkpoint, candidateShift)),
				)
				.otherwise(() => undefined);
			// The shifted cursor must still be able to issue an identity.
			if (shifted?.success && shifted.data.identityCursor < Number.MAX_SAFE_INTEGER)
				scenarios.push({
					name: `shifted/${name}`,
					...harvested,
					candidateShift,
					script: {
						kind: "player",
						seed: 1,
						steps: playerSteps,
					},
				});
			const mutant = mutateParityWorldFn(harvested, Number.parseInt(file.slice(0, 8), 16));
			if (mutant)
				playersFn(`mutant/${name}`, mutant.config, 1, {
					preferences: harvested.preferences,
					initial: mutant.initial,
				});
		}
		const processed = files.length;
		const skipped = skippedFiles.length;
		const accepted = processed - skipped;
		console.log(`Harvest: ${processed} processed, ${accepted} accepted, ${skipped} skipped.`);
		for (const { file, reason } of skippedFiles)
			console.error(`Skipping harvest/${file}: ${reason}`);
		return {
			scenarios,
			harvest: {
				processed,
				accepted,
				skipped,
				skippedFiles,
			},
		};
	});
