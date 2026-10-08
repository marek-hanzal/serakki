import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/editor/$projectId/editor/items/$itemUid")({
	params: {
		parse: ({ itemUid }) => ({
			itemUid: Result.getOrThrowWith(
				decodeRouteIdFn(itemUid),
				(message) => new Error(message),
			),
		}),
		stringify: ({ itemUid }) => ({
			itemUid: encodeRouteIdFn(itemUid),
		}),
	},
});
