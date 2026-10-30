import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { modifyRuntimeWithTransitionFx } from "~/game-runtime/fx/modifyRuntimeWithTransitionFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";

import { startFx } from "~/game-start/fx/startFx";

describe("modifyRuntimeFx", () => {
	it("pins nested runtime reads to the serialized transaction snapshot", () => {
		const result = Effect.runSync(
			modifyRuntimeFx((runtime) => {
				return Effect.gen(function* () {
					const nestedRead = yield* readRuntimeFx();

					return [
						{
							nestedRead,
							runtime,
						},
						runtime,
					] as const;
				});
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.die("Unexpected ambient Runtime read"),
				}),
				useGameFx({
					config: startTestConfig,
				}),
			),
		);

		expect(result.nestedRead).toBe(result.runtime);
	});
});

it.each([
	"duplicate",
	"cyclic stack",
])("rejects a %s candidate without publishing facts or changing the save", async (invalid) => {
	const writes: StateSchema.Type[] = [];
	const session = await Effect.runPromise(
		createGameSessionFx({
			config: prepareGameConfigFn(startTestConfig),
			startPaused: true,
			save: {
				intervalMs: 60_000,
				writeFx: (state) =>
					Effect.sync(() => {
						writes.push(state);
					}),
			},
		}),
	);
	try {
		await session.runFn(startFx());
		await Effect.runPromise(session.flushSaveFx);
		const before = session.getTransitionSnapshotFn();
		const saved = structuredClone(writes);
		const item = before.runtime.items[0];
		const destination = {
			scope: "board" as const,
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
			position: {
				x: 0,
				y: 0,
			},
		};
		const event = GameEventSchema.parse({
			type: "item:moved",
			itemId: item.id,
			itemUid: item.item.uid,
			previousLocation: item.location,
			location: destination,
		});
		const received: CommittedTransitionSchema.Type[] = [];
		const published = new Promise<void>((resolve) => {
			session.subscribeTransitionsFn((transition) => {
				received.push(transition);
				if (transition.sequence === before.sequence + 1) resolve();
			});
		});

		const rejected = await Effect.runPromise(
			session
				.runFx(
					modifyRuntimeWithTransitionFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								spaceUidByInstance: {
									...runtime.spaceUidByInstance,
									[destination.space]: "remote",
								},
								items:
									invalid === "duplicate"
										? [
												...runtime.items,
												{
													...item,
													location: destination,
												},
											]
										: runtime.items.map((candidate) =>
												candidate.id === item.id
													? {
															...candidate,
															location: {
																scope: "stack" as const,
																ownerItemId: item.id,
															},
														}
													: candidate,
											),
							},
							[
								event,
							],
						] as const),
					),
				)
				.pipe(Effect.result),
		);
		expect(Result.isFailure(rejected)).toBe(true);
		if (Result.isFailure(rejected)) {
			expect(rejected.failure).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: [
						invalid === "duplicate"
							? {
									type: "item:id:duplicate",
									itemId: item.id,
								}
							: {
									type: "item:ownership-cycle",
									itemIds: [
										item.id,
									],
								},
					],
				},
			});
		}
		expect(session.getTransitionSnapshotFn()).toBe(before);
		expect(
			fromRuntimeFn({
				runtime: session.getSnapshotFn(),
			}),
		).toEqual(saved.at(-1));
		await Effect.runPromise(session.flushSaveFx);
		expect(writes).toEqual(saved);

		const noop = await session.runFn(
			modifyRuntimeWithTransitionFx((runtime) =>
				Effect.succeed([
					"unchanged",
					runtime,
				] as const),
			),
		);
		expect(noop).toEqual({
			result: "unchanged",
			transition: null,
		});
		expect(session.getTransitionSnapshotFn()).toBe(before);

		const accepted = await session.runFn(
			modifyRuntimeWithTransitionFx((runtime) =>
				Effect.succeed([
					"accepted",
					{
						...runtime,
						spaceUidByInstance: {
							...runtime.spaceUidByInstance,
							[destination.space]: "remote",
						},
						currentSpace: readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
					},
				] as const),
			),
		);
		await published;
		expect(received).toEqual([
			before,
			accepted.transition,
		]);
		expect(accepted.transition?.sequence).toBe(before.sequence + 1);
		expect(accepted.transition?.events).toEqual([
			{
				type: "current-space:changed",
				previousSpace: readSpaceInstanceIdFn({
					spaceUid: "start",
				}),
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			},
		]);
		await Effect.runPromise(session.flushSaveFx);
		expect(writes).toHaveLength(saved.length + 1);
		expect(writes.at(-1)).toEqual(
			fromRuntimeFn({
				runtime: session.getSnapshotFn(),
			}),
		);
		expect(session.getFatalErrorFn()).toBeNull();
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
