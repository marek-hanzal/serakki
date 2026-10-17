import { queryOptions } from "@tanstack/react-query";
import { Effect } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readHttpStripeLicensesFx } from "../fx/readHttpStripeLicensesFx";

/** This short-lived account projection never grants Game, Studio or media access. */
export function stripeLicensesQueryOptions({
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
			"licenses",
		],
		queryFn: ({ signal }) =>
			Effect.runPromise(readHttpStripeLicensesFx(fetchFn).pipe(Effect.result), {
				signal,
			}),
		staleTime: ({ state }) => (state.data?._tag === "Failure" ? 0 : 30_000),
		gcTime: 5 * 60_000,
		meta: {
			ssr: false,
		},
	});
}
