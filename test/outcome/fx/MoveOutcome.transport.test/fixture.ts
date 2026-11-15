export const TransportTestUids = {
	portal: 3,
	blocker: 4,
	room: 41,
	transport: 601,
} as const;
import { SettlementTestUids as S } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { expect } from "vitest";
import { configFn, tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

export const createConfigFn = (
	space: SpaceDestinationSchema.Type = {
		type: "space",
		spaceUid: S.remote,
	},
	width = 3,
) => {
	const base = configFn(
		tableFn([
			{
				type: "move",
			},
		]),
		width,
	);
	return GameConfigSchema.parse({
		...base,
		start: {
			time: 720,
			currentSpaceUid: S.initial,
			initialSpaceUids: [
				S.initial,
			],
		},
		items: {
			...base.items,
			[S.owner]: {
				...base.items[S.owner],

				production: {
					lines: [
						{
							...base.items[S.owner].production!.lines[0]!,
							uid: base.items[S.owner].production!.lines[0]!.uid,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			[TransportTestUids.portal]: {
				...base.items[S.reward],
				uid: TransportTestUids.portal,
				conditions: [],
				title: "Portal",
				interactions: [
					{
						uid: TransportTestUids.transport,
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													destination: match(space)
														.with(
															{
																type: "inventory",
															},
															(inventory) => ({
																...inventory,
																owner: "interaction-target" as const,
															}),
														)
														.otherwise(() => space),
												},
											],
										},
									],
								},
							],
						},
					},
				],
			},
		},
		spaces: [
			...base.spaces.filter(
				(space) => space.uid !== TransportTestUids.room && space.uid !== S.initial,
			),
			{
				atmosphereUid: S.atmosphere,
				uid: TransportTestUids.room,
				title: "Room",
				width: 2,
				height: 1,
				board: [],
			},
			{
				atmosphereUid: S.atmosphere,
				uid: S.initial,
				title: "Initial",
				width,
				height: 1,
				board: [],
			},
		],
	});
};
export const spawnFx = (itemUid: number, x: number, spaceUid: number = S.initial) =>
	spawnItemFx({
		itemUid,
		spaceUid,
		position: {
			x,
			y: 0,
		},
	});
export const validateFx = Effect.gen(function* () {
	const diagnostics = yield* validateGameConfigFx({
		config: GameConfigSchema.parse(serializeGameConfigFn(yield* GameConfigFx)),
		provenance: {
			items: {},
		},
	});
	expect(diagnostics.filter((entry) => entry.severity === "error")).toEqual([]);
});
export const readFx = Effect.gen(function* () {
	const transition = yield* (yield* CommittedTransitionsFx).read;
	yield* assertRuntimeFx({
		runtime: transition.runtime,
	});
	return transition;
});
export const saveFx = Effect.gen(function* () {
	yield* readFx;
	const checkpoint = CheckpointSchema.parse(
		JSON.parse(JSON.stringify(yield* (yield* RuntimeStoreFx).readCheckpoint)),
	);
	const hydrated = yield* fromStateFx({
		state: checkpoint.state,
	});
	expect(
		fromRuntimeFn({
			runtime: hydrated,
		}),
	).toEqual(checkpoint.state);
	return checkpoint;
});
export const applyFx = (ownerItemId: number) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const subject = yield* readRuntimeItemByIdFx({
				itemId: ownerItemId,
				runtime,
			});
			const applied = yield* applyOutcomeTableFx({
				runtime,
				outcome: {
					origin: subject.location,
					placementOrigin: subject.location,
					outcome: [
						{
							type: "move",
							ownerItemId: subject.id,
							ownerItemUid: subject.item.uid,
						},
					],
				},
			});
			if (applied.type === "block") return yield* Effect.fail(applied.error);
			return [
				undefined,
				applied.runtime,
				applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied" as const,
								originItemId: subject.id,
								effects: applied.effects,
							},
						],
			] as const;
		}),
	);
