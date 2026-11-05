import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	config,
	state,
	expireStoredMaterialFx,
} from "~test/production-input/fx/expiredStoredMaterial.test/fixture";

it.each([
	"consume",
	"reserve",
] as const)(
	"admits %s material whose Lifetime already fired without replaying its expiration",
	(mode) => {
		const owner = config.items.producer;
		const variant = GameConfigSchema.parse({
			...config,
			items: {
				...config.items,
				producer: {
					...timeConditions,
					...owner,
					production: {
						...owner.production!,
						lines: owner.production!.lines.map((production) => ({
							...production,
							line: {
								...owner.production!.lines[0].line,
								input: [
									{
										...owner.production!.lines[0].line.input[0],
										mode,
										quantity: 2,
									},
								],
							},
						})),
					},
				},
			},
		});
		const executionUid = readItemLineUseUidFn({
			type: "production",
			uid: "work",
		});
		const loaded = StateSchema.parse({
			...state,
			items: [
				...state.items,
				{
					id: "usable",
					itemUid: "food",
					schedule: {
						remainingDurationMs: 10_000,
					},
					location: {
						scope: "input",
						ownerItemId: "owner",
						executionUid,
						inputIndex: 0,
					},
				},
			],
		});
		Effect.runSync(
			Effect.gen(function* () {
				const before = yield* expireStoredMaterialFx;
				const resolution = yield* resolveLineStartFx({
					ownerItemId: "owner",
					executionUid,
					runtime: before,
				});
				expect(resolution.ready).toBe(true);
				expect(resolution.run.input[0].resolution).toMatchObject({
					storedQuantity: 2,
					missingQuantity: 0,
				});
				yield* enqueueLineFx({
					ownerItemId: "owner",
					executionUid,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const started = yield* readRuntimeFx();
				expect(started.jobs).toHaveLength(1);
				for (const id of [
					"stale",
					"usable",
				])
					expect(started.items.find((item) => item.id === id)?.location.scope).toBe(
						mode === "consume" ? "job" : "reserved",
					);
				expect(
					(yield* checkRuntimeFx({
						runtime: started,
					})).issues,
				).toEqual([]);
				for (const id of [
					"blocker:2",
					"blocker:3",
				]) {
					const blocker = (yield* readRuntimeFx()).items.find((item) => item.id === id)!;
					yield* removeCheatItemFx({
						kind: "exact",
						item: {
							itemId: id,
							revision: blocker.revision,
						},
					});
				}
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const completed = yield* readRuntimeFx();
				expect(completed.jobs).toEqual([]);
				for (const id of [
					"stale",
					"usable",
				])
					expect(completed.items.find((item) => item.id === id)?.location.scope).toBe(
						mode === "consume" ? undefined : "board",
					);
				expect(completed.items.some((item) => item.item.uid === "waste")).toBe(false);
				expect(
					(yield* checkRuntimeFx({
						runtime: completed,
					})).issues,
				).toEqual([]);
			}).pipe(
				useGameFx({
					config: variant,
					state: loaded,
				}),
			),
		);
	},
);
