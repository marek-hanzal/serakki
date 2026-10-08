import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/editor/$projectId/artwork/$resourceUid")({
	params: {
		parse: ({ resourceUid }) => ({
			resourceUid: Result.getOrThrowWith(
				decodeRouteIdFn(resourceUid),
				(message) => new Error(message),
			),
		}),
		stringify: ({ resourceUid }) => ({
			resourceUid: encodeRouteIdFn(resourceUid),
		}),
	},
});
