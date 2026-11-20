import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";
import { DropItemTestUids as U, configInput } from "../support/dropItemTestConfig";
const ReceiveUids = {
	incoming: 301,
	notThisItem: 401,
	selectedGroup: 402,
	laterAny: 403,
} as const;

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
// A selected refusal must never execute a later catch-all or Swap.
it("selects ordered Receive rules by incoming selector and distinguishes no match from selected rejection", async () => {
	const attemptFn = (candidate: typeof config) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDropFixtureFx(candidate),
					source = fixture.spawnFn(U.water, 0),
					target = fixture.spawnFn(U.stone, 1);
				const preview = fixture.previewWithLeaseFn(source, {
					kind: "slot",
					location: target.location,
					occupant: {
						itemId: target.id,
						itemUid: target.itemUid,
					},
				});
				const before = fixture.readCheckpointFn();
				const { result } = fixture.dropFn({
					kind: "exact",
					source: exactReferenceFn(source),
					target: {
						kind: "slot",
						location: target.location,
						occupant: {
							itemId: target.id,
							revision: target.revision,
						},
					},
				});
				return {
					before,
					after: fixture.readCheckpointFn(),
					preview,
					result,
				};
			}),
		);
	const blocked = await Effect.runPromise(attemptFn(config));
	expect(blocked.preview.kind).toBe("interaction");
	expect(blocked.result).toMatchObject({
		kind: "reject",
		reason: "blocked",
	});
	expect(blocked.after).toEqual(blocked.before);
	const ready = structuredClone(config);
	ready.items[U.stone]!.interactions![1]!.dragged!.available = U.stoneTime.daytime;
	expect((await Effect.runPromise(attemptFn(ready))).result).toMatchObject({
		kind: "interaction",
		interactionUid: ReceiveUids.selectedGroup,
		on: "receive",
	});
	const noMatch = structuredClone(config);
	noMatch.items[U.stone]!.interactions = [
		config.items[U.stone]!.interactions![0]!,
	];
	const swapped = await Effect.runPromise(attemptFn(noMatch));
	expect(swapped.preview.kind).toBe("swap");
	expect(swapped.result.kind).toBe("swap");
	const any = structuredClone(config);
	any.items[U.stone]!.interactions = [
		config.items[U.stone]!.interactions![0]!,
		config.items[U.stone]!.interactions![2]!,
	];
	expect((await Effect.runPromise(attemptFn(any))).result).toMatchObject({
		kind: "interaction",
		interactionUid: ReceiveUids.laterAny,
		on: "receive",
	});
});
