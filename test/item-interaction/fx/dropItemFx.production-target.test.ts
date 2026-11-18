import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";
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

describe("C++ drop production targets", () => {
	it.each([
		{
			title: "swaps compatible material with a producer without buffering it",
			config: authoredDefaultConfig,
			kind: "swap",
		},
		{
			title: "keeps an explicit source interaction ahead of swap on a compatible producer",
			config: interactionBeforeInputConfig,
			kind: "interaction",
		},
	])("$title", async ({ config, kind }) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(config),
						owner = fixture.spawnFn(U.workshop, 0),
						source = fixture.spawnFn(U.water, 1);
					expect(
						fixture.previewWithLeaseFn(source, {
							kind: "slot",
							location: owner.location,
							occupant: {
								itemId: owner.id,
								itemUid: owner.itemUid,
							},
						}).kind,
					).toBe(kind);
					const { result } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: owner.location,
							occupant: {
								itemId: owner.id,
								revision: owner.revision,
							},
						},
					});
					expect(result.kind).toBe(kind);
					const { state } = fixture.readCheckpointFn();
					if (kind === "swap") {
						expect(state.items.find(({ id }) => id === source.id)?.location).toEqual(
							workshopLocation(owner.location.space),
						);
						expect(state.items.find(({ id }) => id === owner.id)?.location).toEqual(
							sourceLocation(1, owner.location.space),
						);
						expect(state.items).toHaveLength(2);
					} else
						expect(state.items.map(({ id }) => id)).toEqual([
							owner.id,
						]);
					expect(state.jobs).toEqual([]);
				}),
			),
		);
	});
});
