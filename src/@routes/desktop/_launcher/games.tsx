import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Cause, Effect, Exit, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { YourGames } from "~/game-selector/ui/YourGames";

const CommandSettlementAtom = Atom.make((get) => get(ProjectCatalogCommandAtom).result);

export const Route = createFileRoute("/desktop/_launcher/games")({
	loader: ({ abortController, context }) =>
		context.rendererRuntime.runPromise(
			Effect.gen(function* () {
				// Reentry waits for accepted work before requesting its own fresh repository snapshot.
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
			}),
			{
				signal: abortController.signal,
			},
		),
	component: createClientOnlyFn(YourGames),
});
