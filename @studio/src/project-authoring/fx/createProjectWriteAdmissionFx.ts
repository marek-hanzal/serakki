import { Context, Effect, Semaphore } from "effect";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import type { ProjectWriteAdmissionService } from "~studio/project-authoring/type/ProjectWriteAdmissionService";

const HeldWriteAdmissions = Context.Reference<ReadonlyMap<symbol, number>>(
	"Serakki/ProjectWriteAdmission/Held",
	{
		defaultValue: () => new Map(),
	},
);

/** Creates one isolated write-admission authority for a renderer lifecycle. */
export const createProjectWriteAdmissionFx = Effect.gen(function* () {
	const writes = yield* Semaphore.make(1);
	const identity = Symbol();
	let replacing = false;
	return {
		isNavigationBlockedFn: () => replacing,
		acquireReplacementFx: (isNavigationPendingFn) =>
			Effect.gen(function* () {
				if (replacing)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "refresh-project",
							message: "Another Studio project replacement is already running.",
						}),
					);
				if (isNavigationPendingFn())
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "refresh-project",
							message: "The Studio is navigating to another route.",
						}),
					);
				replacing = true;
				// Close admission before draining accepted writes, including their preparation/publication.
				yield* writes
					.withPermits(1)(Effect.void)
					.pipe(
						Effect.onError(() =>
							Effect.sync(() => {
								replacing = false;
							}),
						),
					);
				let released = false;
				return Effect.sync(() => {
					if (released) return;
					released = true;
					replacing = false;
				});
			}),
		admitWriteFx: <Value, Error, Requirements>(
			operation: ProjectRepositoryOperation,
			effect: Effect.Effect<Value, Error, Requirements>,
		): Effect.Effect<Value, Error | ProjectRepositoryError, Requirements> =>
			Effect.gen(function* () {
				const held = yield* HeldWriteAdmissions;
				const fiberId = yield* Effect.fiberId;
				// An admitted command may call the same repository gate while Refresh drains it.
				if (held.get(identity) === fiberId) return yield* effect;
				if (replacing)
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation,
							message: "The Studio project is being refreshed from its saved state.",
						}),
					);
				return yield* writes.withPermits(1)(
					effect.pipe(
						Effect.provideService(
							HeldWriteAdmissions,
							new Map(held).set(identity, fiberId),
						),
					),
				);
			}),
	} satisfies ProjectWriteAdmissionService;
});
