import { useNavigate, useSearch } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { useEffect, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { resolveHostedGameEntryFx } from "../fx/resolveHostedGameEntryFx";

export namespace useHostedDefaultGameController {
	export type Output =
		| {
				readonly error: unknown;
		  }
		| undefined;
}

/** The admitted default route selects catalog data before typed replacement enters a package. */
export const useHostedDefaultGameController = (): useHostedDefaultGameController.Output => {
	const { newGame } = useSearch({
		from: "/my/game",
	});
	const navigateFn = useNavigate({
		from: "/my/game",
	});
	const [failure, setFailureFn] = useState<{
		readonly error: unknown;
	}>();
	useEffect(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			resolveHostedGameEntryFx({}).pipe(
				Effect.flatMap((selected) =>
					Effect.promise(() =>
						navigateFn({
							to: "/my/game/$packageId/board",
							params: {
								packageId: selected.packageId,
							},
							search: {
								newGame,
							},
							replace: true,
						}),
					),
				),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (
				controller.signal.aborted ||
				Exit.isSuccess(exit) ||
				Cause.hasInterruptsOnly(exit.cause)
			)
				return;
			const error = readExactCauseFailureFn(exit.cause);
			setFailureFn({
				error: Option.isSome(error) ? error.value : exit.cause,
			});
		});
		return () => controller.abort();
	}, [
		newGame,
		navigateFn,
	]);
	return failure;
};
