import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { readVisibleGameAudioCuesFn } from "~/game-audio/fn/readVisibleGameAudioCuesFn";
import { useGameFx } from "~test/support/useGameFx";
import {
	createConfigFn,
	readFx,
	saveFx,
} from "~test/outcome/fx/MoveOutcome.transport.test/fixture";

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
				...base.items.reward,
				uid: "outer",
				lines: [
					{
						uid: "outer-line",
						title: "Outer",
						runtimeMs: 100,
						rules: [],
						input: [
							materialFn("inner"),
						],
					},
				],
			},
			inner: {
				...base.items.reward,
				uid: "inner",
				lines: [
					{
						uid: "inner-line",
						title: "Inner",
						runtimeMs: 100,
						rules: [],
						input: [
							materialFn("payload"),
						],
					},
				],
			},
			payload: {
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
		currentSpace: 2,
		templateUidBySpace: {},
		items: [
			{
				id: "outer-live",
				itemUid: "outer",
				location: {
					scope: "board",
					space: 2,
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
					lineUid: "outer-line",
					inputIndex: 0,
				},
			},
			{
				id: "payload-live",
				itemUid: "payload",
				location: {
					scope: "input",
					ownerItemId: "inner-live",
					lineUid: "inner-line",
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
				saved: yield* saveFx,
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
		space: 2,
		location: {
			scope: "input",
			ownerItemId: "inner-live",
		},
	});
	expect(GameEventSchema.safeParse(disappeared).error).toBeUndefined();
	expect(result.saved.items.map(({ id }) => id)).toEqual([
		"outer-live",
		"inner-live",
	]);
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
					currentSpace: 0,
				},
			},
			new Map(Object.entries(config.items)),
		),
	).toEqual([]);
});
