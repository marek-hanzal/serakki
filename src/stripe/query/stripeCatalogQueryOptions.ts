import { queryOptions } from "@tanstack/react-query";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readHttpStripeCatalogFx } from "../fx/readHttpStripeCatalogFx";

/** Availability is data so one unavailable provider cannot hide independent collections. */
export function stripeCatalogQueryOptions({
	userId,
	fetchFn,
}: {
	readonly userId: IdSchema.Type;
	readonly fetchFn: typeof fetch;
}) {
	return queryOptions({
		queryKey: [
			"stripe",
			userId,
			"catalog",
		],
		queryFn: ({ signal }) =>
			Effect.runPromise(readHttpStripeCatalogFx(fetchFn).pipe(Effect.result), {
				signal,
			}),
		staleTime: ({ state }) => (state.data?._tag === "Failure" ? 0 : 5 * 60_000),
		gcTime: 15 * 60_000,
		meta: {
			ssr: false,
		},
	});
}
