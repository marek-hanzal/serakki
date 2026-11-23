import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { z } from "zod";

import { readActionRouteFailureFn } from "~/routing/fn/readActionRouteFailureFn";
import { runFailedGameActionFx } from "~/installed-game/fx/runFailedGameActionFx";
import { FailedGameActionErrorPage } from "~/installed-game/ui/FailedGameActionErrorPage";

const FailedGameDiscardSearchSchema = z
	.object({
		packageId: OpaqueIdSchema,
	})
	.strict();

/** One exit for a failed bootstrap; the owner decides from the receipt whether its save is cleared. */
export const Route = createFileRoute("/_app/action/discard-failed-game")({
	validateSearch: FailedGameDiscardSearchSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ abortController: { signal }, context, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			runFailedGameActionFx(deps.packageId),
			{
				signal,
			},
		);
		const failure = readActionRouteFailureFn(completed, signal.aborted, signal.reason);
		if (failure !== null) throw failure.error;
		throw redirect({
			to: "/main-menu",
			replace: true,
		});
	},
	pendingMs: Infinity,
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => (
		<FailedGameActionErrorPage error={props.error} />
	)),
});
