import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";

const CommandSettlementAtom = Atom.make((get) => get(ProjectCatalogCommandAtom).result);

/** Entry joins accepted catalog work before requesting a fresh listing; typed read failures stay visible. */
export const loadProjectCatalogFx = Effect.gen(function* () {
	const settled = yield* Effect.exit(
		Atom.getResult(CommandSettlementAtom, {
			suspendOnWaiting: true,
		}),
	);
	if (
		Exit.isFailure(settled) &&
		!Cause.hasInterruptsOnly(settled.cause) &&
		Option.isNone(readExactCauseFailureFn(settled.cause))
	)
		return yield* Effect.failCause(settled.cause);
	yield* Atom.set(ProjectCatalogAtom, {
		action: "refresh",
	});
	yield* Effect.exit(
		Atom.getResult(ProjectCatalogAtom, {
			suspendOnWaiting: true,
		}),
	);
});
