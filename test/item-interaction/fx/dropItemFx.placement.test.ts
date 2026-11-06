import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { readGameAudioCuesFn } from "~/game-audio/fn/readGameAudioCuesFn";
import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";

import {
	config,
	emptyLocation,
	occupiedLocation,
	run,
	sourceLocation,
} from "../support/dropItemFixture";

describe("dropItemFx / move storage and swap", () => {
	it("moves one exact source to an empty slot and returns explicit identities", () => {
		const result = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: sourceLocation,
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: sourceLocation,
					},
					target: {
						kind: "slot",
						location: emptyLocation,
						occupant: null,
					},
				});
				const runtime = yield* readRuntimeFx();
				return {
					outcome,
					runtime,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}),
		);

		expect(result.outcome).toMatchObject({
			kind: DropItemResultKind.Move,
			itemId: "runtime:water",
			previousLocation: sourceLocation,
			location: emptyLocation,
		});
		expect(result.runtime.items[0]?.location).toEqual(emptyLocation);
		expect(result.transition.events).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemPlaced,
				itemId: "runtime:water",
				itemUid: "water",
				originItemId: "runtime:water",
				previousLocation: sourceLocation,
				location: emptyLocation,
			},
		]);
	});

	it("serializes competing public moves into one empty slot", async () => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const first = yield* spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: sourceLocation,
				});
				const secondLocation = {
					scope: "board" as const,
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 1,
						y: 1,
					},
				};
				const second = yield* spawnItemFx({
					id: "runtime:stone",
					itemUid: "stone",
					location: secondLocation,
				});
				const target = {
					kind: "slot" as const,
					location: emptyLocation,
					occupant: null,
				};
				const attempts = yield* Effect.all(
					[
						dropItemFx({
							kind: "exact",
							source: {
								itemId: first.id,
								revision: first.revision,
								location: first.location,
							},
							target,
						}),
						dropItemFx({
							kind: "exact",
							source: {
								itemId: second.id,
								revision: second.revision,
								location: second.location,
							},
							target,
						}),
					],
					{
						concurrency: "unbounded",
					},
				);
				return {
					attempts,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.attempts.filter(({ kind }) => kind === DropItemResultKind.Move)).toHaveLength(
			1,
		);
		expect(result.attempts).toContainEqual({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.Occupied,
			itemId: expect.stringMatching(/^runtime:(?:water|stone)$/),
		});
		expect(
			result.runtime.items.filter(
				(item) =>
					item.location.scope === "board" &&
					item.location.position.x === emptyLocation.position.x &&
					item.location.position.y === emptyLocation.position.y,
			),
		).toHaveLength(1);
	});
	it("swaps two non-interactionable occupied Board items and returns both actor identities", () => {
		const result = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: sourceLocation,
				});
				const target = yield* spawnItemFx({
					id: "runtime:stone",
					itemUid: "stone",
					location: occupiedLocation,
				});
				const outcome = yield* dropItemFx({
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
				});
				return {
					outcome,
					runtime: yield* readRuntimeFx(),
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}),
		);

		expect(result.transition.events).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemSwapped,
				sourceItemId: "runtime:water",
				sourceItemUid: "water",
				targetItemId: "runtime:stone",
				targetItemUid: "stone",
				sourceLocation,
				targetLocation: occupiedLocation,
			},
		]);
		expect(readGameAudioCuesFn(result.transition)).toEqual([
			{
				event: GameEventEnumSchema.enum.ItemSwapped,
				strength: 1,
			},
		]);
		expect(result.outcome).toMatchObject({
			kind: DropItemResultKind.Swap,
			source: {
				itemId: "runtime:water",
				previousLocation: sourceLocation,
				location: occupiedLocation,
			},
			target: {
				itemId: "runtime:stone",
				previousLocation: occupiedLocation,
				location: sourceLocation,
			},
		});
		expect(result.runtime.items.find((item) => item.id === "runtime:water")?.location).toEqual(
			occupiedLocation,
		);
		expect(result.runtime.items.find((item) => item.id === "runtime:stone")?.location).toEqual(
			sourceLocation,
		);
	});
});

it("rejects outside and masked destinations in preview and commit without changing the Runtime", () => {
	const result = run(
		Effect.gen(function* () {
			const source = yield* spawnItemFx({
				id: "runtime:water",
				itemUid: "water",
				location: sourceLocation,
			});
			const before = yield* readRuntimeFx();
			const outcomes = yield* Effect.forEach(
				[
					{
						...emptyLocation,
						position: {
							x: config.meta.defaultSpaceSize.width,
							y: 0,
						},
					},
					emptyLocation,
				],
				(targetLocation) =>
					Effect.gen(function* () {
						const preview = yield* readDropItemPreviewFx({
							kind: "exact",
							source: {
								itemId: source.id,
								revision: source.revision,
								location: sourceLocation,
							},
							target: {
								kind: "slot",
								location: targetLocation,
								occupant: null,
							},
						});
						const commit = yield* dropItemFx({
							kind: "exact",
							source: {
								itemId: source.id,
								revision: source.revision,
								location: sourceLocation,
							},
							target: {
								kind: "slot",
								location: targetLocation,
								occupant: null,
							},
						});
						return {
							preview,
							commit,
						};
					}),
			);
			return {
				before,
				after: yield* readRuntimeFx(),
				outcomes,
			};
		}),
		GameConfigSchema.parse({
			...config,
			spaces: config.spaces.map((space) => ({
				...space,
				mask: [
					emptyLocation.position,
				],
			})),
		}),
	);
	for (const outcome of result.outcomes) {
		expect(outcome.preview).toMatchObject({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.InvalidTarget,
		});
		expect(outcome.commit).toMatchObject({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.InvalidTarget,
		});
	}
	expect(result.after).toBe(result.before);
});

it("rejects an empty target in another space in both preview and commit", () => {
	const targetLocation = {
		...emptyLocation,
		space: readSpaceInstanceIdFn({
			spaceUid: "remote",
		}),
	};
	const result = run(
		Effect.gen(function* () {
			const source = yield* spawnItemFx({
				id: "runtime:water",
				itemUid: "water",
				location: sourceLocation,
			});
			const before = yield* readRuntimeFx();
			const preview = yield* readDropItemPreviewFx({
				kind: "exact",
				source: {
					itemId: source.id,
					revision: source.revision,
					location: sourceLocation,
				},
				target: {
					kind: "slot",
					location: targetLocation,
					occupant: null,
				},
			});
			const commit = yield* dropItemFx({
				kind: "exact",
				source: {
					itemId: source.id,
					revision: source.revision,
					location: sourceLocation,
				},
				target: {
					kind: "slot",
					location: targetLocation,
					occupant: null,
				},
			});
			return {
				before,
				after: yield* readRuntimeFx(),
				preview,
				commit,
			};
		}),
	);

	expect(result.preview).toEqual({
		kind: DropItemResultKind.Reject,
		reason: DropItemRejectedReason.InvalidTarget,
	});
	expect(result.commit).toMatchObject({
		kind: DropItemResultKind.Reject,
		reason: DropItemRejectedReason.InvalidTarget,
	});
	expect(result.after).toBe(result.before);
});
