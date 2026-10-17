import { queryOptions } from "@tanstack/react-query";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readHttpPackCatalogFx } from "../fx/readHttpPackCatalogFx";

/** Exact account/source identity owns a reusable discovery projection, including its independent failure. */
export function packCatalogQueryOptions({
	userId,
	url,
	fetchFn,
}: {
	readonly userId: IdSchema.Type;
	readonly url: string;
	readonly fetchFn: typeof fetch;
}) {
	return queryOptions({
		queryKey: [
			"pack-catalog",
			userId,
			url,
		],
		queryFn: ({ signal }) =>
			Effect.runPromise(
				readHttpPackCatalogFx({
					url,
					fetchFn,
				}).pipe(Effect.result),
				{
					signal,
				},
			),
		staleTime: ({ state }) => (state.data?._tag === "Failure" ? 0 : 5 * 60_000),
		gcTime: 15 * 60_000,
		meta: {
			ssr: false,
		},
	});
}
