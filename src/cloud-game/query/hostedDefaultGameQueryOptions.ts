import { queryOptions } from "@tanstack/react-query";
import { Exit } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { resolveHostedGameEntryFx } from "../fx/resolveHostedGameEntryFx";

/** Account-scoped default metadata is reusable; it never acquires a live Game resource. */
export const hostedDefaultGameQueryOptions = () =>
	queryOptions({
		queryKey: [
			"hosted-default-game",
		],
		queryFn: ({ signal }) =>
			RendererRuntime.runPromiseExit(resolveHostedGameEntryFx({}), {
				signal,
			}),
		staleTime: (query) =>
			query.state.data !== undefined && Exit.isSuccess(query.state.data) ? 60_000 : 0,
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		meta: {
			ssr: false,
		},
	});
