import { QueryClient } from "@tanstack/react-query";
import { Effect, Scope } from "effect";

/** One router/request cache; browser retirement cancels reads before removing account data. */
export const createDocumentQueryClientFx = Effect.fn("createDocumentQueryClientFx")(function* (
	scope: Scope.Scope,
) {
	const queryClient = new QueryClient({
		defaultOptions: {
			// Admission owns focus revalidation; its transport owns bounded retries and cooldowns.
			queries: {
				retry: false,
				refetchOnWindowFocus: false,
			},
		},
	});
	yield* Scope.addFinalizer(
		scope,
		Effect.promise(() => queryClient.cancelQueries()).pipe(
			Effect.ensuring(Effect.sync(() => queryClient.clear())),
		),
	);
	return queryClient;
});
