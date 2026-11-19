import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogCommandAtom } from "~studio/project-authoring/atom/ProjectCatalogCommandAtom";

const CommandSettlementAtom = Atom.make((get) => get(ProjectCatalogCommandAtom).result);

/** Joins accepted catalog work; launcher entry can reuse the retained publication while refresh stays explicit. */
export const loadProjectCatalogFx = Effect.fn("loadProjectCatalogFx")(
	({ refresh = true }: { readonly refresh?: boolean } = {}) =>
		Effect.gen(function* () {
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
			if (refresh)
				yield* Atom.set(ProjectCatalogAtom, {
					action: "refresh",
				});
			yield* Effect.exit(
				Atom.getResult(ProjectCatalogAtom, {
					suspendOnWaiting: true,
				}),
			);
		}),
);
