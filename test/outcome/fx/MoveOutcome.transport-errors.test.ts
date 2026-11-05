import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Cause, Effect, Exit, Random } from "effect";
import { expect, it } from "vitest";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { InteractionRuntimeFx } from "~/item-apply-receive/context/InteractionRuntimeFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeRollSchema } from "~/outcome/schema/OutcomeRollSchema";
import {
	createConfigFn,
	spawnFx,
	validateFx,
	readFx,
	saveFx,
	applyFx,
} from "./MoveOutcome.transport.test/fixture";

it("blocks on output overflow after transport, rolls back its room and cursor, then retries when capacity returns", () => {
	const config = createConfigFn({
		type: "inventory",
		spaceUid: "room",
	});
	const incomingLine = config.items.portal.lines.find(
		(line) => line.uid === config.items.portal.interactions![0].dragged?.[0].lineUid,
	);
	if (incomingLine?.outcome === undefined) throw new Error("Missing incoming transport.");
	const transport = OutcomeRollSchema.parse({
		type: "roll",
		...constantOutcomeConditions,
		roll: readOutcomeRollsFn(readOutcomeSetsFn(incomingLine.outcome)[0]),
	});
	incomingLine.outcome = transport;
	transport.roll.push(
		...readOutcomeRollsFn(
			readOutcomeSetsFn(
				tableFn([
					{
						subject: "item" as const,
						type: "item",
						itemUid: "reward",
						quantity: {
							min: 2,
							max: 2,
						},
						placement: "drop",
						...constantOutcomeConditions,
					},
				]),
			)[0],
		),
	);
	config.items.blocker = {
		...config.items.reward,
		uid: "blocker",
		lifetime: {
			durationMs: 300,
			lines: [
				{
					lineUid: "blocker-expiry",
					weight: 1,
				},
			],
		},
		lines: [
			LineSchema.parse({
				...constantLineConditions,
				uid: "blocker-expiry",
				title: "Expire",
				input: [],
				outcome: tableFn([
					{
						type: "remove",
						...constantOutcomeConditions,
					},
				]),
			}),
		],
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 0);
			yield* spawnFx("receiver", "portal", 1);
			yield* spawnFx("blocker", "blocker", 2);
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "run",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const running = yield* readFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readFx;
			yield* saveFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return {
				running,
				blocked,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
			Random.withSeed("output-overflow"),
		),
	);
	expect(result.blocked.runtime.jobs[0]).toMatchObject({
		id: result.running.runtime.jobs[0].id,
		remainingMs: 0,
	});
	expect(result.blocked.runtime.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "initial",
		})]: "initial",
	});
	const blockedReceiver = result.blocked.runtime.items.find((item) => item.id === "receiver")!;
	expect(blockedReceiver.inventories).toBeUndefined();
	expect(blockedReceiver.interactionSequence).toBeUndefined();
	expect(
		result.blocked.runtime.items.find((item) => item.id === "moving")?.location,
	).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "initial",
		}),
	});
	expect(
		result.blocked.events.some(
			(event) => event.type === "item:moved" || event.type === "item:spawned",
		),
	).toBe(false);
	expect(result.saved.jobs).toEqual([]);
	const receiver = result.saved.items.find((item) => item.id === "receiver")!;
	expect(receiver.inventories?.room).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "receiver",
		}),
	);
	expect(receiver.interactionSequence).toBe(1);
	expect(result.saved.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: receiver.inventories!.room,
	});
	expect(result.saved.items.filter((item) => item.itemUid === "reward")).toHaveLength(2);
});
it("keeps direct player transport's original placement failure and does not publish the rejected draft", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 0);
			yield* spawnFx("receiver", "portal", 1);
			for (const x of [
				0,
				1,
			])
				yield* spawnFx(
					`blocker-${x}`,
					"reward",
					x,
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				);
			const before = yield* readFx;
			const source = before.runtime.items.find((item) => item.id === "moving")!;
			const target = before.runtime.items.find((item) => item.id === "receiver")!;
			const attempt = yield* applyReceiveItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}).pipe(Effect.result);
			return {
				before,
				after: yield* (yield* CommittedTransitionsFx).read,
				attempt,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						type: "space",
						spaceUid: "remote",
					},
					2,
				),
			}),
			Random.withSeed("direct-full"),
		),
	);
	expect(result.after).toBe(result.before);
	expect(result.attempt._tag).toBe("Failure");
	if (result.attempt._tag !== "Failure") throw new Error("Expected rejected transport");
	expect(result.attempt.failure).toMatchObject({
		_tag: "DropDestinationUnavailableError",
		reason: "full",
	});
});
it("does not treat a defect with a transport rejection tag as an unavailable candidate", () => {
	const defect = new DropDestinationUnavailableError({
		reason: "full",
		cause: new PlacementUnavailableError({
			itemUid: "owner",
			placement: "drop",
			quantity: 1,
			remainingQuantity: 1,
			reason: "board:full",
		}),
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 0);
			yield* spawnFx("receiver", "portal", 1);
			const before = yield* readFx;
			const exit = yield* applyFx.pipe(
				Effect.provideService(InteractionRuntimeFx, {
					applyFx: () => Effect.die(defect),
				}),
				Effect.exit,
			);
			return {
				before,
				after: yield* (yield* CommittedTransitionsFx).read,
				exit,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						type: "space",
						spaceUid: "remote",
					},
					2,
				),
			}),
		),
	);
	expect(result.after).toBe(result.before);
	expect(Exit.isFailure(result.exit)).toBe(true);
	if (!Exit.isFailure(result.exit)) throw new Error("Expected defect");
	expect(Cause.findDefect(result.exit.cause)).toMatchObject({
		_tag: "Success",
		success: defect,
	});
});
