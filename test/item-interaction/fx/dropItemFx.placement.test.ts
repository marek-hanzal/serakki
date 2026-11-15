import { DropItemTestUids as U } from "../support/dropItemFixture";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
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
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					target: {
						kind: "slot",
						location: emptyLocation(source.location.space),
						occupant: null,
					},
				});
				const runtime = yield* readRuntimeFx();
				return {
					source,
					outcome,
					runtime,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}),
		);

		expect(result.outcome).toMatchObject({
			kind: DropItemResultKind.Move,
			itemId: result.source.id,
			previousLocation: result.source.location,
			location: emptyLocation(result.source.location.space),
		});
		expect(result.runtime.items[0]?.location).toEqual(
			emptyLocation(result.source.location.space),
		);
		expect(result.transition.events).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemPlaced,
				itemId: result.source.id,
				itemUid: U.water,
				originItemId: result.source.id,
				previousLocation: result.source.location,
				location: emptyLocation(result.source.location.space),
			},
		]);
	});

	it("serializes competing public moves into one empty slot", async () => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const first = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const secondLocation = {
					space: first.location.space,
					position: {
						x: 1,
						y: 1,
					},
				};
				const second = yield* spawnItemFx({
					itemUid: U.stone,
					spaceUid: U.home,
					position: secondLocation.position,
				});
				const target = {
					kind: "slot" as const,
					location: emptyLocation(first.location.space),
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
					first,
					second,
					target,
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
		const moved = result.attempts.find(({ kind }) => kind === DropItemResultKind.Move);
		if (moved?.kind !== DropItemResultKind.Move) throw new Error("Expected one accepted move.");
		expect(result.attempts).toContainEqual({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.Occupied,
			itemId: moved.itemId === result.first.id ? result.second.id : result.first.id,
		});
		expect(
			result.runtime.items.filter(
				(item) =>
					item.location.position.x === result.target.location.position.x &&
					item.location.position.y === result.target.location.position.y,
			),
		).toHaveLength(1);
	});
	it("swaps two non-interactionable occupied Board items and returns both actor identities", () => {
		const result = run(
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
				const outcome = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					target: {
						kind: "slot",
						location: occupiedLocation(source.location.space),
						occupant: {
							itemId: target.id,
							revision: target.revision,
						},
					},
				});
				return {
					source,
					target,
					outcome,
					runtime: yield* readRuntimeFx(),
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}),
		);

		expect(result.transition.events).toEqual([
			{
				type: GameEventEnumSchema.enum.ItemSwapped,
				sourceItemId: result.source.id,
				sourceItemUid: U.water,
				targetItemId: result.target.id,
				targetItemUid: U.stone,
				sourceLocation: sourceLocation(result.source.location.space),
				targetLocation: occupiedLocation(result.source.location.space),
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
				itemId: result.source.id,
				previousLocation: result.source.location,
				location: occupiedLocation(result.source.location.space),
			},
			target: {
				itemId: result.target.id,
				previousLocation: result.target.location,
				location: result.source.location,
			},
		});
		expect(result.runtime.items.find((item) => item.id === result.source.id)?.location).toEqual(
			occupiedLocation(result.source.location.space),
		);
		expect(result.runtime.items.find((item) => item.id === result.target.id)?.location).toEqual(
			sourceLocation(result.source.location.space),
		);
	});
});

it("rejects outside and masked destinations in preview and commit without changing the Runtime", () => {
	const result = run(
		Effect.gen(function* () {
			const source = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const before = yield* readRuntimeFx();
			const outcomes = yield* Effect.forEach(
				[
					{
						...emptyLocation(source.location.space),
						position: {
							x: config.meta.defaultSpaceSize.width,
							y: 0,
						},
					},
					emptyLocation(source.location.space),
				],
				(targetLocation) =>
					Effect.gen(function* () {
						const preview = yield* readDropItemPreviewFx({
							kind: "exact",
							source: {
								itemId: source.id,
								revision: source.revision,
								location: source.location,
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
								location: source.location,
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
					{
						x: 2,
						y: 1,
					},
				],
			})),
		}),
	);
	for (const outcome of result.outcomes) {
		expect(outcome.preview).toEqual({
			kind: DropItemResultKind.Reject,
		});
		expect(outcome.commit).toMatchObject({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.InvalidTarget,
		});
	}
	expect(result.after).toBe(result.before);
});

it("rejects an empty target in another space in both preview and commit", () => {
	const result = run(
		Effect.gen(function* () {
			const source = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const targetLocation = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const remote = yield* resolveSpaceInstanceFx({
						runtime,
						spaceUid: U.remote,
					});
					if (remote === undefined) throw new Error("Expected initialized remote Space.");
					return [
						emptyLocation(remote.space),
						remote.runtime,
					] as const;
				}),
			);
			const before = yield* readRuntimeFx();
			const preview = yield* readDropItemPreviewFx({
				kind: "exact",
				source: {
					itemId: source.id,
					revision: source.revision,
					location: source.location,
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
					location: source.location,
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
	});
	expect(result.commit).toMatchObject({
		kind: DropItemResultKind.Reject,
		reason: DropItemRejectedReason.InvalidTarget,
	});
	expect(result.after).toBe(result.before);
});
