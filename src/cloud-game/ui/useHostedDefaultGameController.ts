import { useSearch } from "@tanstack/react-router";
import { Exit, Option } from "effect";
import { useEffect, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { resolveHostedGameEntryFx } from "../fx/resolveHostedGameEntryFx";

export namespace useHostedDefaultGameController {
	export type Output =
		| {
				readonly error: unknown;
		  }
		| {
				readonly packageId: string;
				readonly newGame?: true;
		  }
		| undefined;
}

/** The admitted default route selects catalog data before typed replacement enters a package. */
export const useHostedDefaultGameController = (): useHostedDefaultGameController.Output => {
	const { newGame } = useSearch({
		from: "/my/game",
	});
	const [entry, setEntryFn] = useState<useHostedDefaultGameController.Output>();
	useEffect(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(resolveHostedGameEntryFx({}), {
			signal: controller.signal,
		}).then((exit) => {
			if (controller.signal.aborted) return;
			if (Exit.isFailure(exit)) {
				const error = readExactCauseFailureFn(exit.cause);
				setEntryFn({
					error: Option.isSome(error) ? error.value : exit.cause,
				});
			} else
				setEntryFn({
					packageId: exit.value.packageId,
				});
		});
		return () => controller.abort();
	}, []);
	return entry !== undefined && "packageId" in entry
		? {
				packageId: entry.packageId,
				newGame,
			}
		: entry;
};
