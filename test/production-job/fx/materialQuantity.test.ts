import { constantConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createConfigFn,
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("starts an empty optional material input without consuming unrelated Board stock", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.jobs).toHaveLength(1);
			expect(runtime.items.filter((item) => item.location.scope === "job")).toEqual([]);
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						min: 0,
					},
					"consume",
				),
			}),
		),
	);
});

it("allocates mandatory material before an earlier unlimited optional input", () => {
	const base = createConfigFn({
		min: 0,
	});
	const line = base.items.forge.lines[0];
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...constantConditions,
				...base.items.forge,
				lines: [
					{
						...line,
						input: [
							line.input[0],
							{
								...line.input[0],
								quantity: {
									min: 1,
									max: 1,
								},
							},
						],
					},
				],
				production: base.items.forge.production,
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("mandatory");
			yield* spawnWaterFx("optional:a", 2);
			yield* spawnWaterFx("optional:b", 3);
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 800,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.jobs).toHaveLength(1);
			expect(runtime.items.find((item) => item.id === "mandatory")?.location).toMatchObject({
				scope: "job",
				inputIndex: 1,
			});
			for (const id of [
				"optional:a",
				"optional:b",
			])
				expect(runtime.items.find((item) => item.id === id)?.location).toMatchObject({
					scope: "job",
					inputIndex: 0,
				});
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("keeps matching Board stock untouched for an explicit zero maximum", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("untouched");
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.jobs).toHaveLength(1);
			expect(runtime.items.find((item) => item.id === "untouched")?.location.scope).toBe(
				"board",
			);
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
		}).pipe(
			useGameFx({
				config: createConfigFn({
					min: 0,
					max: 0,
				}),
			}),
		),
	);
});
