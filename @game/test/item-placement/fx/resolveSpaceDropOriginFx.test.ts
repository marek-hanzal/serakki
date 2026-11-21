import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";

it.effect(
	"uses actual destination center without inspecting receiving Lines or drawing portal randomness",
	() => {
		const config = createInteractionTestConfig({
			rule: {
				uid: 701,
				on: "receive",
				selector: {
					type: "any",
				},
				dragged: {
					type: "sequence",
					outcome: [
						{
							type: "item",
							subject: "self",
							placement: "drop",
							destination: "previous",
						},
					],
				},
			},
		});
		config.start.initialSpaceUids = [
			U.home,
			U.room7,
		];
		const destination = config.spaces.find(({ uid }) => uid === U.room7)!;
		destination.width = 7;
		destination.height = 5;
		return Effect.forEach(
			[
				false,
				true,
			],
			(withReceivers) =>
				Effect.scoped(
					Effect.gen(function* () {
						const fixture = yield* createPlacementFixtureFx({
							config,
							outcome: [
								{
									type: "item",
									subject: "item",
									itemUid: U.output,
									quantity: {
										min: 1,
										max: 1,
									},
									placement: "drop",
									destination: {
										type: "space",
										spaceUid: U.room7,
									},
								},
							],
						});
						fixture.spawnFn(U.source, 0);
						const room = fixture
							.readCheckpointFn()
							.state.spaces.find(({ creatingDef }) => creatingDef === U.room7)!;
						if (withReceivers) {
							fixture.spawnFn(U.source, 0, 0, room.id);
							fixture.spawnFn(U.source, 6, 0, room.id);
						}
						const before = fixture.readCheckpointFn();
						expect(fixture.advanceFn().outcome.kind).toBe("ok");
						const after = fixture.readCheckpointFn();
						expect(
							after.state.items.find(({ itemUid }) => itemUid === U.output)?.location,
						).toEqual({
							space: room.id,
							position: {
								x: 3,
								y: 2,
							},
						});
						expect(after.random).toEqual(before.random);
						expect(after.state.currentSpace).toBe(before.state.currentSpace);
					}),
				),
		);
	},
);
