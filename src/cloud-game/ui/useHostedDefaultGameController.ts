import { useSuspenseQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { hostedDefaultGameQueryOptions } from "../query/hostedDefaultGameQueryOptions";

export namespace useHostedDefaultGameController {
	export type Output =
		| {
				readonly error: unknown;
		  }
		| {
				readonly packageId: string;
				readonly newGame?: true;
		  };
}

/** The admitted default route selects catalog data before typed replacement enters a package. */
export const useHostedDefaultGameController = (): useHostedDefaultGameController.Output => {
	const { newGame } = useSearch({
		from: "/my/game",
	});
	const { data: exit } = useSuspenseQuery(hostedDefaultGameQueryOptions());
	if (Exit.isFailure(exit)) {
		const error = readExactCauseFailureFn(exit.cause);
		return {
			error: Option.isSome(error) ? error.value : exit.cause,
		};
	}
	return {
		packageId: exit.value.packageId,
		newGame,
	};
};
