import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { expect } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";

export const boardFn = (x: number): BoardLocationSchema.Type => ({
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "initial",
	}),
	position: {
		x,
		y: 0,
	},
});

export const config = GameConfigSchema.parse({
	materials: [
		"producer",
		"food",
		"waste",
		"blocker",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "expired-input",
		title: "Expired input",
		board: {
			width: 4,
			height: 1,
		},
	},
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			uid: "start",
			title: "Start",
			width: 4,
			height: 1,
			board: [],
		},
		{
			uid: "initial",
			title: "initial",
			width: 4,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "initial",
		initialSpaceUids: [
			"initial",
		],
	},
	items: {
		producer: {
			...timeConditions,
			...createSimpleItem("producer"),
			lines: [],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "work",
						line: {
							uid: "work",
							title: "Work",
							input: [
								{
									type: "materials",
									mode: "consume",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "food",
										},
									},
									quantity: 1,
								},
							],
						},
						runtimeMs: 200,
						default: false,
						ui: "default",
					},
				],
			},
		},
		food: {
			...timeConditions,
			...createSimpleItem("food"),
			lines: [],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "rot",
						line: createLine({
							uid: "rot:production:rot",
							outcome: OutcomeTableSchema.parse({
								type: "roll-set",
								sets: [
									{
										type: "roll",
										roll: [
											{
												chance: 1,
												outcome: [
													{
														subject: "item" as const,
														type: "item",
														itemUid: "waste",
														placement: "drop",
														quantity: {
															min: 2,
															max: 2,
														},
													},
												],
											},
										],
									},
								],
							}),
						}),
						runtimeMs: 0,
						default: false,
						ui: "default",
					},
				],
			},
			lifetime: {
				durationMs: 10_000,
				lines: [
					{
						line: createLine({
							uid: "rot",
							outcome: OutcomeTableSchema.parse({
								type: "roll-set",
								sets: [
									{
										type: "roll",
										roll: [
											{
												chance: 1,
												outcome: [
													{
														subject: "item" as const,
														type: "item",
														itemUid: "waste",
														placement: "drop",
														quantity: {
															min: 2,
															max: 2,
														},
													},
												],
											},
										],
									},
								],
							}),
						}),
						weight: 1,
					},
				],
			},
		},
		waste: createSimpleItem("waste"),
		blocker: createSimpleItem("blocker"),
	},
});

export const state = StateSchema.parse({
	cheats: {
		enabled: true,
		everEnabled: true,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "initial",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "initial",
		})]: "initial",
	},
	jobs: [],
	jobQueue: [],
	items: [
		{
			id: "owner",
			itemUid: "producer",
			location: boardFn(0),
		},
		{
			id: "stale",
			itemUid: "food",
			location: {
				scope: "input",
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
				inputIndex: 0,
			},
			schedule: {
				remainingDurationMs: 100,
			},
		},
		...[
			1,
			2,
			3,
		].map((x) => ({
			id: `blocker:${x}`,
			itemUid: "blocker",
			location: boardFn(x),
		})),
	],
});

/** Reach the blocked terminal state through Tick, not a malformed saved input. */
export const expireStoredMaterialFx = Effect.gen(function* () {
	expect(
		(yield* validateGameConfigFx({
			config: serializeGameConfigFn(yield* GameConfigFx),
			provenance: {
				items: {},
			},
		})).filter((entry) => entry.severity === "error"),
	).toEqual([]);
	expect(
		(yield* checkRuntimeFx({
			runtime: yield* readRuntimeFx(),
		})).issues,
	).toEqual([]);
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 100,
	});
	const expired = yield* readRuntimeFx();
	expect(expired.items.find((item) => item.id === "stale")?.schedule?.remainingDurationMs).toBe(
		0,
	);
	expect(
		(yield* checkRuntimeFx({
			runtime: expired,
		})).issues,
	).toEqual([]);
	return expired;
});

export const replaceBlockerWithFreshMaterialFx = Effect.gen(function* () {
	const runtime = yield* readRuntimeFx();
	const blocker = runtime.items.find((item) => item.id === "blocker:1")!;
	yield* removeCheatItemFx({
		kind: "exact",
		item: {
			itemId: blocker.id,
			revision: blocker.revision,
		},
	});
	yield* spawnItemFx({
		id: "fresh",
		itemUid: "food",
		location: boardFn(1),
	});
	return yield* readRuntimeFx();
});
