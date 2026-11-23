import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";
import { sequenceFn } from "~test/item-apply-receive/support/createInteractionTestConfig";
const interactionBeforeInputConfig = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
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
					dragged: sequenceFn({
						type: "remove",
					}),
				},
			],
		},
	},
});

describe("C++ drop production targets", () => {
	it.effect.each([
		{
			title: "swaps compatible material with a producer without buffering it",
			config: inputRuntimeTestConfig,
			kind: "swap",
		},
		{
			title: "keeps an explicit source interaction ahead of swap on a compatible producer",
			config: interactionBeforeInputConfig,
			kind: "interaction",
		},
	])("$title", ({ config, kind }) =>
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
	);
});
