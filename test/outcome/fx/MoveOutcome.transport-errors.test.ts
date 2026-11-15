import { SettlementTestUids as S } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { TransportTestUids as T } from "./MoveOutcome.transport.test/fixture";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Cause, Effect, Exit } from "effect";
import { expect, it } from "vitest";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";
import { commitInteractionFx } from "~test/item-apply-receive/support/commitInteractionFx";
import { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import {
	createConfigFn,
	spawnFx,
	validateFx,
	readFx,
	saveFx,
	applyFx,
} from "./MoveOutcome.transport.test/fixture";

const L = {
	expiry: 701,
} as const;

it("blocks on output overflow after transport, rolls back its room and effects while retaining issued IDs, then retries when capacity returns", () => {
	const config = createConfigFn({
		type: "inventory",
		spaceUid: T.room,
	});
	const interaction = config.items[T.portal].interactions?.[0];
	if (interaction?.dragged === undefined) throw new Error("Missing incoming transport.");
	const transport = InteractionBranchSchema.options[1].parse({
		type: "roll",
		roll: readOutcomeRollsFn(readOutcomeSetsFn(interaction.dragged)[0]),
	});
	interaction.dragged = transport;
	transport.roll.push({
		chance: 1,
		outcome: [
			{
				type: "item",
				subject: "item",
				itemUid: S.reward,
				placement: "drop",
				quantity: {
					min: 2,
					max: 2,
				},
			},
		],
	});
	config.items[T.blocker] = {
		...config.items[S.reward],
		uid: T.blocker,
		conditions: [],
		interval: [
			{
				uid: L.expiry,
				intervalMs: 300,
				...tableFn([
					{
						type: "remove",
					},
				]),
			},
		],
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			const source = yield* spawnFx(S.owner, 0);
			const receiver = yield* spawnFx(T.portal, 1);
			yield* spawnFx(T.blocker, 2);
			yield* startLineFx({
				ownerItemId: source.id,
				productionUid: S.run,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const running = yield* readFx;
			const runningCheckpoint = yield* saveFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readFx;
			const blockedCheckpoint = yield* saveFx;
			yield* saveFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return {
				source,
				receiver,
				running,
				runningCheckpoint,
				blockedCheckpoint,
				blocked,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.blocked.runtime.jobs[0]).toMatchObject({
		id: result.running.runtime.jobs[0].id,
		remainingMs: 0,
	});
	expect(result.blockedCheckpoint.identityCursor).toBeGreaterThan(
		result.runningCheckpoint.identityCursor,
	);
	expect(result.blockedCheckpoint.random).toEqual(result.runningCheckpoint.random);
	expect(result.blocked.runtime.spaces).toEqual(result.running.runtime.spaces);
	const blockedReceiver = result.blocked.runtime.items.find(
		(item) => item.id === result.receiver.id,
	)!;
	expect(result.blocked.runtime.spaces.some((row) => row.ownerId === result.receiver.id)).toBe(
		false,
	);
	expect(blockedReceiver.revision).toBe(result.receiver.revision);
	expect(
		result.blocked.runtime.items.find((item) => item.id === result.source.id)?.location,
	).toMatchObject({
		space: result.source.location.space,
	});
	expect(
		result.blocked.events.some(
			(event) => event.type === "item:moved" || event.type === "item:spawned",
		),
	).toBe(false);
	expect(result.saved.state.jobs).toEqual([]);
	const receiver = result.saved.state.items.find((item) => item.id === result.receiver.id)!;
	const inventory = readSpaceInstanceIdFn({
		spaces: result.saved.state.spaces,
		spaceUid: T.room,
		ownerItemId: result.receiver.id,
	});
	expect(inventory).toBeDefined();
	expect(receiver.revision).not.toBe(result.receiver.revision);
	expect(
		result.saved.state.items.find((item) => item.id === result.source.id)?.location,
	).toMatchObject({
		space: inventory,
	});
	expect(result.saved.state.items.filter((item) => item.itemUid === S.reward)).toHaveLength(2);
});
it("keeps direct transport's original placement failure and does not publish the rejected draft", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			const source = yield* spawnFx(S.owner, 0);
			const receiver = yield* spawnFx(T.portal, 1);
			for (const x of [
				0,
				1,
			])
				yield* spawnFx(S.reward, x, S.remote);
			const before = yield* readFx;
			const attempt = yield* commitInteractionFx(source.id, receiver.id).pipe(Effect.result);
			return {
				source,
				receiver,
				before,
				after: yield* (yield* CommittedTransitionsFx).read,
				attempt,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						type: "space",
						spaceUid: S.remote,
					},
					2,
				),
			}),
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
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			const source = yield* spawnFx(S.owner, 0);
			const receiver = yield* spawnFx(T.portal, 1);
			const before = yield* readFx;
			const outcomeRuntime = yield* OutcomeRuntimeFx;
			const exit = yield* applyFx(source.id).pipe(
				Effect.provideService(OutcomeRuntimeFx, {
					...outcomeRuntime,
					applyInteractionFx: () => Effect.die(defect),
				}),
				Effect.exit,
			);
			return {
				source,
				receiver,
				before,
				after: yield* (yield* CommittedTransitionsFx).read,
				exit,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						type: "space",
						spaceUid: S.remote,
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
