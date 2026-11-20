import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { Effect } from "effect";
import { resolve } from "node:path";
import { z } from "zod";
import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { EngineBenchmarkScenarios } from "~benchmark/constant/EngineBenchmarkScenarios";
import { UltraConditionEngineBenchmarkScenario } from "~benchmark/constant/UltraConditionEngineBenchmarkScenario";
import { UltraEngineBenchmarkScenario } from "~benchmark/constant/UltraEngineBenchmarkScenario";
import { createEngineBenchmarkConfigFn } from "~benchmark/fn/createEngineBenchmarkConfigFn";
import { mutateParityWorldFn } from "~parity/fn/mutateParityWorldFn";
import type { ParityScenarioSchema } from "~parity/schema/ParityScenarioSchema";

const harvestedSchema = z.object({
	config: z.unknown(),
	preferences: z.object({
		simpleMode: z.boolean(),
		cheats: z.boolean(),
	}),
	initial: z.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("new"),
			random: z.tuple([
				z.number(),
				z.number(),
				z.number(),
				z.number(),
			]),
		}),
		z.object({
			kind: z.literal("restore"),
			checkpoint: z.unknown(),
		}),
	]),
});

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
		if (existsSync(harvest))
			for (const file of (await readdir(harvest)).filter((name) => name.endsWith(".bin")).sort()) {
				const decoded = decodeEngineMessageFn(await readFile(resolve(harvest, file)));
				if (!decoded.ok) continue;
				const world = harvestedSchema.safeParse(decoded.value);
				if (!world.success) continue;
				const harvested = {
					config: {
						kind: "core",
						value: world.data.config,
					},
					preferences: world.data.preferences,
					initial: world.data.initial,
				} as const;
				playersFn(`harvest/${file.slice(0, 12)}`, harvested.config, Math.min(seeds, 2), harvested);
				if (harvested.initial.kind === "restore")
					scenarios.push({
						name: `shifted/${file.slice(0, 12)}`,
						...harvested,
						candidateShift: 1000,
						script: {
							kind: "player",
							seed: 1,
							steps: playerSteps,
						},
					});
				const mutant = mutateParityWorldFn(harvested, Number.parseInt(file.slice(0, 8), 16));
				if (mutant)
					playersFn(`mutant/${file.slice(0, 12)}`, mutant.config, 1, {
						preferences: harvested.preferences,
						initial: mutant.initial,
					});
			}
		return scenarios;
	});
