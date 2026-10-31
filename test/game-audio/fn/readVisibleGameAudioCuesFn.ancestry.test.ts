import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createConfigFn, readFx } from "~test/outcome/fx/MoveOutcome.transport.test/fixture";
import { useGameFx } from "~test/support/useGameFx";

it("captures nested input ancestry before removal without requiring that identity in the final snapshot", () => {
	const base = createConfigFn();
	const materialFn = (itemUid: string) => ({
		type: "materials",
		mode: "reserve",
		query: {
			distance: "far",
			selector: {
				type: "item",
				itemUid,
			},
		},
		quantity: {
			min: 1,
			max: 1,
		},
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			outer: {
				...constantConditions,
				...base.items.reward,
				uid: "outer",
				lines: [
					{
						...constantLineConditions,
						uid: "outer-line",
						title: "Outer",
						input: [
							materialFn("inner"),
						],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "outer-line",
							lineUid: "outer-line",
							runtimeMs: 100,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			inner: {
				...constantConditions,
				...base.items.reward,
				uid: "inner",
				lines: [
					{
						...constantLineConditions,
						uid: "inner-line",
						title: "Inner",
						input: [
							materialFn("payload"),
						],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "inner-line",
							lineUid: "inner-line",
							runtimeMs: 100,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			payload: {
				...constantConditions,
				...base.items.reward,
				uid: "payload",
			},
		},
	});
	const state = StateSchema.parse({
		cheats: {
			enabled: true,
			everEnabled: true,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "room-2",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "initial",
			})]: "initial",
			[readSpaceInstanceIdFn({
				spaceUid: "room-2",
			})]: "room-2",
		},
		items: [
			{
				id: "outer-live",
				itemUid: "outer",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "room-2",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			},
			{
				id: "inner-live",
				itemUid: "inner",
				location: {
					scope: "input",
					ownerItemId: "outer-live",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "outer-line",
					}),
					inputIndex: 0,
				},
			},
			{
				id: "payload-live",
				itemUid: "payload",
				location: {
					scope: "input",
					ownerItemId: "inner-live",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "inner-line",
					}),
					inputIndex: 0,
				},
			},
		],
		jobs: [],
		jobQueue: [],
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const initial = yield* readFx;
			const payload = initial.runtime.items.find(({ id }) => id === "payload-live")!;
			yield* removeCheatItemFx({
				itemId: payload.id,
				revision: payload.revision,
			});
			return {
				transition: yield* readFx,
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	const disappeared = result.transition.events.find(({ type }) => type === "item:disappeared");
	expect(disappeared).toMatchObject({
		type: "item:disappeared",
		itemId: "payload-live",
		space: readSpaceInstanceIdFn({
			spaceUid: "room-2",
		}),
		location: {
			scope: "input",
			ownerItemId: "inner-live",
		},
	});
	expect(
		readVisibleGameAudioCuesFn(result.transition, new Map(Object.entries(config.items))),
	).toEqual([
		{
			event: "item:disappeared",
			strength: 1,
		},
	]);
	expect(
		readVisibleGameAudioCuesFn(
			{
				...result.transition,
				runtime: {
					...result.transition.runtime,
					currentSpace: readSpaceInstanceIdFn({
						spaceUid: "initial",
					}),
				},
			},
			new Map(Object.entries(config.items)),
		),
	).toEqual([]);
});
