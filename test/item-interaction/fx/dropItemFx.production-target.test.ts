import { exactDropCommandFn } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { Effect, type Layer } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import type { GameLayerFx } from "~test/support/GameLayerFx";

import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";

const interactionBeforeInputConfig = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	counters: [],
	meta: {
		...inputRuntimeTestConfig.meta,
		id: "game:drop-input-interaction-precedence",
	},
	items: {
		...inputRuntimeTestConfig.items,
		[U.water]: {
			...inputRuntimeTestConfig.items[U.water],
			interactions: [
				{
					uid: 701,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.workshop,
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
												type: "remove",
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
	groups: [],
});

const workshopDefinition = inputRuntimeTestConfig.items[U.workshop];
if (workshopDefinition === undefined) {
	throw new Error("Expected workshop producer definition.");
}

const authoredDefaultConfig = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	counters: [],
	meta: {
		...inputRuntimeTestConfig.meta,
		id: "game:drop-input-authored-default",
	},
	items: {
		...inputRuntimeTestConfig.items,
		[U.workshop]: {
			...workshopDefinition,
			production: {
				...workshopDefinition.production,
			},
		},
	},
	groups: [],
});

const run = <A, E>(
	effect: Effect.Effect<A, E, Layer.Success<ReturnType<typeof GameLayerFx>>>,
	config: GameConfigSchema.Type = inputRuntimeTestConfig,
) =>
	Effect.runSync(
		effect.pipe(
			useGameFx({
				config,
			}),
		),
	);

const setupFx = () =>
	Effect.gen(function* () {
		const owner = yield* spawnItemFx({
			itemUid: U.workshop,
			spaceUid: U.home,
			position: {
				x: 0,
				y: 0,
			},
		});
		const source = yield* spawnItemFx({
			itemUid: U.water,
			spaceUid: U.home,
			position: {
				x: 1,
				y: 0,
			},
		});
		return {
			owner,
			source,
		};
	});

describe("dropItemFx production targets", () => {
	it("swaps compatible material with a producer without buffering it", () => {
		const result = run(
			Effect.gen(function* () {
				const { owner, source } = yield* setupFx();
				const props = exactDropCommandFn(source, owner);
				const before = yield* readRuntimeFx();
				const preview = yield* readDropItemPreviewFx(props);
				const outcome = yield* dropItemFx(props);
				return {
					owner,
					source,
					before,
					preview,
					outcome,
					runtime: yield* readRuntimeFx(),
				};
			}),
			authoredDefaultConfig,
		);
		expect(result.preview.kind).toBe(DropItemResultKind.Swap);
		expect(result.outcome.kind).toBe(DropItemResultKind.Swap);
		expect(result.runtime.items.find((item) => item.id === result.source.id)?.location).toEqual(
			workshopLocation(result.owner.location.space),
		);
		expect(result.runtime.items.find((item) => item.id === result.owner.id)?.location).toEqual(
			sourceLocation(1, result.owner.location.space),
		);
		expect(result.runtime.items).toHaveLength(2);
	});
	it("keeps an explicit source interaction ahead of swap on a compatible producer", () => {
		const result = run(
			Effect.gen(function* () {
				const { owner, source } = yield* setupFx();
				const props = exactDropCommandFn(source, owner);
				const preview = yield* readDropItemPreviewFx(props);
				const outcome = yield* dropItemFx(props);
				return {
					owner,
					source,
					preview,
					outcome,
					runtime: yield* readRuntimeFx(),
				};
			}),
			interactionBeforeInputConfig,
		);
		expect(result.preview.kind).toBe(DropItemResultKind.Interaction);
		expect(result.outcome.kind).toBe(DropItemResultKind.Interaction);
		expect(result.runtime.items.map((item) => item.id)).toEqual([
			result.owner.id,
		]);
	});
});
