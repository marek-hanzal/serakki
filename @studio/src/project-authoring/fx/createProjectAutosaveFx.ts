import type { ProjectPersistenceStatusSchema } from "~studio/project-authoring/schema/ProjectPersistenceStatusSchema";
import { Cause, Effect, Exit, Fiber, Scope, Semaphore } from "effect";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { Option } from "effect";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";

export namespace createProjectAutosaveFx {
	export interface Autosave {
		readonly enqueueFx: (
			snapshot: createMemoryProjectRepositoryFx.Snapshot,
			previousProjectId: string,
		) => Effect.Effect<void>;
		readonly awaitIdleFx: Effect.Effect<void, ProjectRepositoryError>;
		readonly awaitProjectIdleFx: (
			projectId: string,
		) => Effect.Effect<void, ProjectRepositoryError>;
		readonly readStatusFx: (
			projectId: string,
		) => Effect.Effect<ProjectPersistenceStatusSchema.Type>;
		readonly removeFx: (projectId: string) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
	export interface Props {
		readonly persistFx: (
			snapshot: createMemoryProjectRepositoryFx.Snapshot,
			previousProjectId: string,
		) => Effect.Effect<void, unknown>;
	}
}

/**
 * Coalesces accepted snapshots; its owned fiber retries only the latest pending value.
 *
 * - The writer flushes on a one-second cadence; an isolated typed persistence failure keeps the
 *   pending snapshot and backs off before retrying. Status reads never wait for persistence.
 * - Defects, interruption or a mixed Cause stop the writer and stay observable at retirement.
 * - One in-flight snapshot never acknowledges a newer pending value; original and pack writes keep
 *   separate acknowledgements, so a failed pack retry skips a confirmed original.
 * - Close stops admission, joins the writer and drains the latest accepted snapshots. The scope is
 *   closed only by its host, so accepted persistence survives route changes.
 * - There is one target: no recovery store, secondary target or multi-writer synchronization, so a
 *   killed process can lose pending work.
 */
export const createProjectAutosaveFx = Effect.fn("createProjectAutosaveFx")(function* ({
	persistFx,
}: createProjectAutosaveFx.Props) {
	const scope = yield* Scope.make();
	const gate = yield* Semaphore.make(1);
	const diagnostics = Option.getOrUndefined(yield* Effect.serviceOption(ApplicationDiagnostics));
	const pending = new Map<
		string,
		{
			readonly snapshot: createMemoryProjectRepositoryFx.Snapshot;
			readonly previousProjectId: string;
		}
	>();
	const errors = new Map<string, ProjectRepositoryError>();
	let closed = false;
	const flushFx = (selectedProjectId?: string) =>
		gate.withPermits(1)(
			Effect.uninterruptible(
				Effect.gen(function* () {
					let failure: ProjectRepositoryError | undefined;
					for (const [projectId, entry] of [
						...pending,
					]) {
						if (selectedProjectId !== undefined && projectId !== selectedProjectId)
							continue;
						const result = yield* Effect.exit(
							persistFx(entry.snapshot, entry.previousProjectId),
						);
						if (Exit.isSuccess(result)) {
							if (pending.get(projectId) === entry) pending.delete(projectId);
							errors.delete(projectId);
							continue;
						}
						// Storage interruption is fatal evidence, distinct from the worker's ordinary scope retirement.
						if (Option.isNone(readExactCauseFailureFn(result.cause)))
							return yield* Effect.die(result.cause);
						const error = new ProjectRepositoryError({
							operation: "await-idle",
							message: `Project ${projectId} could not be persisted.`,
							cause: result.cause,
						});
						errors.set(projectId, error);
						failure ??= error;
						yield* diagnostics
							?.writeApplicationLogFx({
								level: "error",
								message: error.message,
								body: Cause.pretty(result.cause),
							})
							.pipe(Effect.catch(() => Effect.void)) ??
							Effect.logError(error.message, result.cause);
					}
					if (failure !== undefined) return yield* Effect.fail(failure);
				}),
			),
		);
	const drainFx = (projectId?: string) =>
		Effect.gen(function* () {
			const attemptFx = flushFx(projectId);
			do {
				yield* attemptFx;
			} while (projectId === undefined ? pending.size > 0 : pending.has(projectId));
		});
	const awaitIdleFx = drainFx();
	const writer = yield* Effect.forkIn(
		Effect.forever(
			Effect.gen(function* () {
				yield* Effect.sleep("1 second");
				yield* flushFx().pipe(Effect.catch(() => Effect.sleep("4 seconds")));
			}),
		),
		scope,
	);
	return {
		enqueueFx: (
			snapshot: createMemoryProjectRepositoryFx.Snapshot,
			previousProjectId: string,
		) =>
			Effect.sync(() => {
				if (closed) return;
				pending.set(snapshot.project.projectId, {
					snapshot,
					previousProjectId,
				});
			}),
		awaitIdleFx,
		awaitProjectIdleFx: drainFx,
		readStatusFx: (projectId: string) =>
			Effect.sync(() => ({
				pending: pending.has(projectId),
				...(errors.has(projectId)
					? {
							error: errors.get(projectId)?.message,
						}
					: {}),
			})),
		removeFx: (projectId: string) =>
			gate.withPermits(1)(
				Effect.sync(() => {
					pending.delete(projectId);
					errors.delete(projectId);
				}),
			),
		closeFx: Effect.gen(function* () {
			closed = true;
			yield* Scope.close(scope, Exit.void);
			const settled = yield* Fiber.await(writer);
			// Final persistence cannot erase the joined worker's earlier fatal failure.
			yield* (
				Exit.isFailure(settled) && !Cause.hasInterruptsOnly(settled.cause)
					? Effect.failCause(settled.cause)
					: Effect.void
			).pipe(Effect.ensuring(awaitIdleFx.pipe(Effect.catch(() => Effect.void))));
		}).pipe(Effect.uninterruptible),
	} satisfies createProjectAutosaveFx.Autosave;
});
