import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { configInput, occupiedLocation, run, sourceLocation } from "../support/dropItemFixture";

// The selected Receive owns one attempt: a readiness refusal must never execute a later catch-all or Swap.
it("selects ordered Receive rules by incoming selector and distinguishes no match from selected rejection", () => {
	const config = GameConfigSchema.parse({
		...configInput,
		items: {
			...configInput.items,
			water: {
				...configInput.items.water,
				groups: [
					"incoming",
				],
			},
			stone: {
				...configInput.items.stone,
				lines: [
					{
						uid: "receive-line",
						title: "Receive",
						enable: "condition:never",
						disable: "condition:never",
						input: [],
					},
				],
				interactions: [
					{
						uid: "not-this-item",
						on: "receive",
						selector: {
							type: "item",
							itemUid: "stone",
						},
						first: "dragged",
					},
					{
						uid: "selected-group",
						on: "receive",
						selector: {
							type: "group",
							group: "incoming",
						},
						first: "dragged",
						dragged: [
							{
								lineUid: "receive-line",
								weight: 1,
							},
						],
					},
					{
						uid: "later-any",
						on: "receive",
						selector: {
							type: "any",
						},
						first: "dragged",
					},
				],
			},
		},
	});
	const attemptFn = (candidate: typeof config) =>
		run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "incoming",
					itemUid: "water",
					location: sourceLocation,
				});
				const target = yield* spawnItemFx({
					id: "receiver",
					itemUid: "stone",
					location: occupiedLocation,
				});
				const command = {
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: sourceLocation,
					},
					target: {
						kind: "slot",
						location: occupiedLocation,
						occupant: {
							itemId: target.id,
							revision: target.revision,
						},
					},
				} satisfies DropItemCommand;
				const before = yield* readRuntimeFx();
				const preview = yield* readDropItemPreviewFx(command);
				const result = yield* dropItemFx(command);
				return {
					before,
					after: yield* readRuntimeFx(),
					preview,
					result,
				};
			}),
			candidate,
		);
	const blocked = attemptFn(config);
	expect(blocked.preview.kind).toBe("interaction");
	expect(blocked.result.kind).toBe("reject");
	expect(blocked.after).toEqual(blocked.before);
	const ready = structuredClone(config);
	ready.items.stone!.lines[0]!.enable = "condition:always";
	expect(attemptFn(ready).result).toMatchObject({
		kind: "interaction",
		interactionUid: "selected-group",
		on: "receive",
	});
	const noMatch = structuredClone(config);
	noMatch.items.stone!.interactions = [
		config.items.stone!.interactions![0]!,
	];
	const swapped = attemptFn(noMatch);
	expect(swapped.preview.kind).toBe("swap");
	expect(swapped.result.kind).toBe("swap");
	const any = structuredClone(config);
	any.items.stone!.interactions = [
		config.items.stone!.interactions![0]!,
		config.items.stone!.interactions![2]!,
	];
	expect(attemptFn(any).result).toMatchObject({
		kind: "interaction",
		interactionUid: "later-any",
		on: "receive",
	});
});
