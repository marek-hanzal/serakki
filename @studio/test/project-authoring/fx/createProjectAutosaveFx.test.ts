import { expect, it } from "@effect/vitest";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { createProjectAutosaveFx } from "~studio/project-authoring/fx/createProjectAutosaveFx";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";
import { replaceProjectItemFn } from "~test/project-authoring/support/replaceProjectItemFn";

const snapshotFx = Effect.gen(function* () {
	const repository = yield* createMemoryProjectRepositoryFx({
		projects: [],
	});
	const project = yield* repository.createProjectFx({
		version: {
			major: 1,
			minor: 0,
		},
		config: studioTestPayload.config,
		resources: studioTestPayload.resources,
	});
	const snapshot = yield* repository.readSnapshotFx(project.projectId);
	if (snapshot === null) return yield* Effect.die(new Error("Missing snapshot fixture."));
	return snapshot;
});
const withRevisionFn = (snapshot: createMemoryProjectRepositoryFx.Snapshot, revision: number) => ({
	...snapshot,
	project: {
		...snapshot.project,
		revision,
		updatedAtMs: revision,
	},
});

it.effect(
	"settles persistence notification after an accepted memory publication is interrupted",
	() =>
		Effect.gen(function* () {
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			let armed = false;
			let notifications = 0;
			const repository = yield* createMemoryProjectRepositoryFx({
				projects: [],
				onChangeFx: () =>
					Effect.gen(function* () {
						if (!armed) return;
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(release);
						notifications += 1;
					}),
			});
			const project = yield* repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: studioTestPayload.config,
				resources: studioTestPayload.resources,
			});
			const item = project.config.itemById.get(U.water);
			if (item === undefined) return yield* Effect.die(new Error("Missing Item fixture."));
			armed = true;
			const writing = yield* Effect.forkChild(
				repository.replaceConfigFx(
					replaceProjectItemFn(project, {
						...item,
						title: "Accepted",
					}),
				),
			);
			return yield* Effect.gen(function* () {
				yield* Deferred.await(entered);
				const interrupting = yield* Effect.forkChild(Fiber.interrupt(writing));
				yield* Effect.yieldNow;
				expect(notifications).toBe(0);
				expect(writing.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(interrupting);
				expect(notifications).toBe(1);
				expect(
					(yield* repository.readProjectFx(project.projectId))?.config.itemById.get(
						item.uid,
					)?.title,
				).toBe("Accepted");
			}).pipe(Effect.ensuring(Deferred.succeed(release, undefined)));
		}),
);

it.effect(
	"serializes writes and never acknowledges a newer snapshot with an older in-flight ACK",
	() =>
		Effect.gen(function* () {
			const initial = yield* snapshotFx;
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const writes: number[] = [];
			const owner = yield* createProjectAutosaveFx({
				persistFx: (snapshot) =>
					Effect.gen(function* () {
						writes.push(snapshot.project.revision);
						if (writes.length === 1) {
							yield* Deferred.succeed(entered, undefined);
							yield* Deferred.await(release);
						}
					}),
			});
			return yield* Effect.gen(function* () {
				yield* owner.enqueueFx(withRevisionFn(initial, 1), initial.project.projectId);
				const flushing = yield* Effect.forkChild(owner.awaitIdleFx);
				yield* Deferred.await(entered);
				yield* owner.enqueueFx(withRevisionFn(initial, 2), initial.project.projectId);
				yield* owner.enqueueFx(withRevisionFn(initial, 3), initial.project.projectId);
				expect(writes).toEqual([
					1,
				]);
				expect(yield* owner.readStatusFx(initial.project.projectId)).toEqual({
					pending: true,
				});
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(flushing);
				expect(writes).toEqual([
					1,
					3,
				]);
				expect(yield* owner.readStatusFx(initial.project.projectId)).toEqual({
					pending: false,
				});
			}).pipe(
				Effect.ensuring(
					Deferred.succeed(release, undefined).pipe(Effect.andThen(owner.closeFx)),
				),
			);
		}),
);

it.effect(
	"automatically retries the newest snapshot after a failed target and clears its error only on success",
	() =>
		Effect.gen(function* () {
			const initial = yield* snapshotFx;
			const writes: number[] = [];
			let rejected = true;
			const owner = yield* createProjectAutosaveFx({
				persistFx: (snapshot) =>
					Effect.suspend(() => {
						writes.push(snapshot.project.revision);
						return rejected ? Effect.fail(new Error("Storage offline")) : Effect.void;
					}),
			});
			return yield* Effect.gen(function* () {
				yield* owner.enqueueFx(withRevisionFn(initial, 1), initial.project.projectId);
				yield* TestClock.adjust(1000);
				expect(writes).toEqual([
					1,
				]);
				expect(yield* owner.readStatusFx(initial.project.projectId)).toMatchObject({
					pending: true,
					error: expect.any(String),
				});
				yield* owner.enqueueFx(withRevisionFn(initial, 2), initial.project.projectId);
				rejected = false;
				yield* TestClock.adjust(5000);
				expect(writes).toEqual([
					1,
					2,
				]);
				expect(yield* owner.readStatusFx(initial.project.projectId)).toEqual({
					pending: false,
				});
			}).pipe(Effect.ensuring(owner.closeFx));
		}),
);

it.effect(
	"retains background failure while cancelled close drains the latest accepted snapshot",
	() =>
		Effect.gen(function* () {
			const initial = yield* snapshotFx;
			const writes: number[] = [];
			const failed = new Error("Storage rejected the snapshot.");
			const defect = new Error("Persistence cleanup defect.");
			const cause = Cause.combine(
				Cause.combine(Cause.fail(failed), Cause.die(defect)),
				Cause.interrupt(741),
			);
			const entered = yield* Deferred.make<void>();
			const release = yield* Deferred.make<void>();
			const owner = yield* createProjectAutosaveFx({
				persistFx: (snapshot) =>
					Effect.gen(function* () {
						writes.push(snapshot.project.revision);
						if (snapshot.project.revision === 1) return yield* Effect.failCause(cause);
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(release);
					}),
			});
			return yield* Effect.gen(function* () {
				yield* owner.enqueueFx(withRevisionFn(initial, 1), initial.project.projectId);
				yield* TestClock.adjust(1000);
				yield* TestClock.adjust(5000);
				expect(writes).toEqual([
					1,
				]);
				yield* owner.enqueueFx(withRevisionFn(initial, 2), initial.project.projectId);
				yield* owner.enqueueFx(withRevisionFn(initial, 3), initial.project.projectId);
				const closing = yield* Effect.forkChild(owner.closeFx);
				yield* Deferred.await(entered);
				const cancelling = yield* Effect.forkChild(Fiber.interrupt(closing));
				yield* Effect.yieldNow;
				expect(closing.pollUnsafe()).toBeUndefined();
				expect(cancelling.pollUnsafe()).toBeUndefined();
				yield* owner.enqueueFx(withRevisionFn(initial, 4), initial.project.projectId);
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(cancelling);
				const exit = yield* Fiber.await(closing);
				if (Exit.isSuccess(exit))
					return yield* Effect.die("Fatal persistence was swallowed.");
				const fatal = exit.cause.reasons.find(Cause.isDieReason);
				if (fatal === undefined || !Cause.isCause(fatal.defect))
					return yield* Effect.die("Background persistence Cause was lost during close.");
				expect(fatal.defect.reasons).toMatchObject(
					cause.reasons.map(({ annotations: _, ...reason }) => reason),
				);
				expect(fatal.defect.reasons.find(Cause.isFailReason)?.error).toBe(failed);
				expect(fatal.defect.reasons.find(Cause.isDieReason)?.defect).toBe(defect);
				expect(yield* owner.readStatusFx(initial.project.projectId)).toEqual({
					pending: false,
				});
				yield* TestClock.adjust(10000);
				expect(writes).toEqual([
					1,
					3,
				]);
			}).pipe(
				Effect.ensuring(
					Deferred.succeed(release, undefined).pipe(
						Effect.andThen(Effect.exit(owner.closeFx)),
					),
				),
			);
		}),
);
