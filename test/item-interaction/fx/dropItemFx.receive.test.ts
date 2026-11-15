import { DropItemTestUids as U } from "../support/dropItemFixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { configInput, run } from "../support/dropItemFixture";

const ReceiveUids = {
	incoming: 301,
	notThisItem: 401,
	selectedGroup: 402,
	laterAny: 403,
} as const;

// The selected Receive owns one attempt: a readiness refusal must never execute a later catch-all or Swap.
it("selects ordered Receive rules by incoming selector and distinguishes no match from selected rejection", () => {
	const config = GameConfigSchema.parse({
		...configInput,
		items: {
			...configInput.items,
			[U.water]: {
				...configInput.items[U.water],
				groups: [
					ReceiveUids.incoming,
				],
			},
			[U.stone]: {
				...configInput.items[U.stone],

				interactions: [
					{
						uid: ReceiveUids.notThisItem,
						on: "receive",
						selector: {
							type: "item",
							itemUid: U.stone,
						},
					},
					{
						uid: ReceiveUids.selectedGroup,
						on: "receive",
						selector: {
							type: "group",
							groupUid: ReceiveUids.incoming,
						},
						dragged: {
							type: "sequence",
							available: U.stoneTime.nighttime,
							outcome: [
								{
									type: "time",
									time: 720,
								},
							],
						},
					},
					{
						uid: ReceiveUids.laterAny,
						on: "receive",
						selector: {
							type: "any",
						},
					},
				],
			},
		},
		groups: [
			{
				uid: ReceiveUids.incoming,
				title: "incoming",
			},
		],
	});
	const attemptFn = (candidate: typeof config) =>
		run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.stone,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const command = {
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					target: {
						kind: "slot",
						location: target.location,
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
	ready.items[U.stone]!.interactions![1]!.dragged!.available = U.stoneTime.daytime;
	expect(attemptFn(ready).result).toMatchObject({
		kind: "interaction",
		interactionUid: ReceiveUids.selectedGroup,
		on: "receive",
	});
	const noMatch = structuredClone(config);
	noMatch.items[U.stone]!.interactions = [
		config.items[U.stone]!.interactions![0]!,
	];
	const swapped = attemptFn(noMatch);
	expect(swapped.preview.kind).toBe("swap");
	expect(swapped.result.kind).toBe("swap");
	const any = structuredClone(config);
	any.items[U.stone]!.interactions = [
		config.items[U.stone]!.interactions![0]!,
		config.items[U.stone]!.interactions![2]!,
	];
	expect(attemptFn(any).result).toMatchObject({
		kind: "interaction",
		interactionUid: ReceiveUids.laterAny,
		on: "receive",
	});
});
