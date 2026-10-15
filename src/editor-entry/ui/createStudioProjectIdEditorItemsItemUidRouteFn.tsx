import { Result } from "effect";

import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";

import { createFileRoute } from "@tanstack/react-router";

/** Native file routes share their tool behavior while owning distinct route instances. */
export const createStudioProjectIdEditorItemsItemUidRouteFn = (
	routeId:
		| "/desktop/studio/$projectId/editor/items/$itemUid"
		| "/my/studio/$projectId/editor/items/$itemUid"
		| "/editor-demo/studio/$projectId/editor/items/$itemUid",
) => {
	const Route = createFileRoute(routeId)({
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
	return Route;
};
