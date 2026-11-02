import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { applyMoveOutcomeFx } from "~/outcome/fx/applyMoveOutcomeFx";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

export const createConfigFn = (
	space: SpaceDestinationSchema.Type = {
		type: "space",
		spaceUid: "remote",
	},
	width = 3,
) => {
	const base = configFn(
		tableFn([
			{
				type: "move",
				...constantOutcomeConditions,
			},
		]),
		width,
	);
	return GameConfigSchema.parse({
		...base,
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
		items: {
			...base.items,
			owner: {
				moves: [
					{
						uid: "wander",
						title: "Wander",
						weight: 1,
						...constantOutcomeConditions,
					},
				],
				...constantConditions,
				...base.items.owner,
				lines: [
					{
						...base.items.owner.lines[0],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: base.items.owner.lines[0].uid,
							lineUid: base.items.owner.lines[0].uid,
							runtimeMs: 100,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			portal: {
				...constantConditions,
				...base.items.reward,
				uid: "portal",
				title: "Portal",
				interactions: [
					{
						uid: "interaction:a01e0ea11341be0232ac5a5d",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						first: "dragged",
						dragged: [
							{
								lineUid: "interaction-line:a01e0ea11341be0232ac5a5d:dragged",
								weight: 1,
							},
						],
					},
				],
				lines: [
					...[
						{
							uid: "interaction-line:a01e0ea11341be0232ac5a5d:dragged",
							title: "dragged Apply/Receive",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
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
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					],
				],
			},
		},
		spaces: [
			...base.spaces.filter(
				(space) =>
					![
						"room",
						"initial",
					].includes(space.uid),
			),
			{
				atmosphereUid: "atmosphere:default",
				uid: "room",
				title: "Room",
				width: 2,
				height: 1,
				board: [],
			},
			{
				atmosphereUid: "atmosphere:default",
				uid: "initial",
				title: "Initial",
				width,
				height: 1,
				board: [],
			},
		],
	});
};
export const spawnFx = (
	id: string,
	itemUid: string,
	x: number,
	space = readSpaceInstanceIdFn({
		spaceUid: "initial",
	}),
) =>
	spawnItemFx({
		id,
		itemUid,
		location: {
			scope: "board",
			space,
			position: {
				x,
				y: 0,
			},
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
	const { runtime } = yield* readFx;
	const state = StateSchema.parse(
		JSON.parse(
			JSON.stringify(
				fromRuntimeFn({
					runtime,
				}),
			),
		),
	);
	const hydrated = yield* fromStateFx({
		state,
	});
	expect(
		fromRuntimeFn({
			runtime: hydrated,
		}),
	).toEqual(state);
	return state;
});
export const applyFx = modifyRuntimeFx((runtime) =>
	Effect.gen(function* () {
		const subject = yield* readBoardRuntimeItemByIdFx({
			itemId: "moving",
			runtime,
		});
		const moved = yield* applyMoveOutcomeFx({
			runtime,
			outcome: {
				type: "move",
				ownerItemId: subject.id,
				subject,
				origin: subject.location,
				contextRuntime: runtime,
			},
		});
		return [
			moved,
			moved.runtime,
			moved.facts,
		] as const;
	}),
);
