import { Effect } from "effect";
import { z } from "zod";
import type { AtmosphereStateBySpaceSchema } from "~/atmosphere/schema/AtmosphereStateBySpaceSchema";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import {
	conditionLineOffset,
	createConditionTestConfig,
} from "~test/condition/support/conditionTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";

const statusSchema = z.object({
	value: z.object({
		lines: z.array(
			z.object({
				productionUid: z.number(),
				enabled: z.boolean(),
				ruleBlockers: z.array(
					z.strictObject({
						type: z.literal("availability-unmet"),
						conditionUid: z.number(),
						ruleSetUid: z.number().optional(),
						ruleIndex: z.number(),
						hasHint: z.boolean(),
					}),
				),
			}),
		),
	}),
});

export namespace createConditionWorldFx {
	export interface Props extends createConditionTestConfig.Props {
		readonly time?: number;
		/**
		 * Every instance keeps its creating definition active; zero owner denotes a global Space.
		 * Restore requires the global home Space.
		 */
		readonly spaces: readonly {
			readonly id: number;
			readonly def: number;
			readonly ownerId?: number;
		}[];
		readonly currentSpace?: number;
		readonly items: readonly {
			readonly id: number;
			readonly itemUid: number;
			readonly space: number;
			readonly x: number;
			readonly y: number;
			readonly counters?: Record<number, z.input<typeof CounterStateSchema>>;
		}[];
		readonly atmosphereBySpace?: z.input<typeof AtmosphereStateBySpaceSchema>;
	}
}

/**
 * One restored native world over the Condition test catalog. The engine's Production status,
 * keyed by Condition UID, is the only observation of Condition truth and explanation.
 */
export const createConditionWorldFx = Effect.fn("createConditionWorldFx")(function* ({
	conditions,
	ownerCounters,
	time = 720,
	spaces,
	currentSpace = spaces[0]?.id ?? 0,
	items,
	atmosphereBySpace,
}: createConditionWorldFx.Props) {
	const cursor = Math.max(...spaces.map(({ id }) => id), ...items.map(({ id }) => id));
	const fixture = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(
			createConditionTestConfig({
				conditions,
				ownerCounters,
			}),
		),
		initial: {
			kind: "restore",
			checkpoint: CheckpointSchema.parse({
				sequence: 0,
				identityCursor: cursor + items.length,
				random: [
					1,
					2,
					3,
					4,
				],
				state: {
					time,
					...(atmosphereBySpace === undefined
						? {}
						: {
								atmosphereBySpace,
							}),
					cheats: {
						everEnabled: true,
						speedUpGameplay: false,
					},
					currentSpace,
					spaces: spaces.map(({ id, def, ownerId = 0 }) => ({
						id,
						ownerId,
						creatingDef: def,
						activeDef: def,
					})),
					items: items.map(({ id, itemUid, space, x, y, counters }, index) => ({
						id,
						revision: cursor + 1 + index,
						itemUid,
						location: {
							space,
							position: {
								x,
								y,
							},
						},
						...(counters === undefined
							? {}
							: {
									counters,
								}),
					})),
					jobs: [],
				},
			}),
		},
	});
	const statusFn = (ownerItemId: number) =>
		Object.fromEntries(
			statusSchema
				.parse(
					fixture.binding.decodeFn(
						fixture.engine.query(
							fixture.binding.encodeFn({
								op: Skb2.Query["studio.productionStatus"],
								payload: {
									ownerItemId,
								},
							}),
						),
					),
				)
				.value.lines.map(({ productionUid, ...line }) => [
					productionUid - conditionLineOffset,
					line,
				]),
		);
	return {
		...fixture,
		/** Commands arrange the world; a refused arrangement is a broken fixture, not an observation. */
		arrangeFn: (command: createEngineFixtureFx.Command) => {
			const { outcome } = fixture.commandFn(command);
			if (outcome.kind !== "ok")
				throw new Error(`Condition fixture command ${command.op} was refused.`);
		},
		statusFn,
		enabledFn: (ownerItemId: number) =>
			Object.fromEntries(
				Object.entries(statusFn(ownerItemId)).map(([uid, { enabled }]) => [
					uid,
					enabled,
				]),
			),
	};
});
