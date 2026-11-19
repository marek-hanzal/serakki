import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createFileRoute } from "@tanstack/react-router";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";

/** Every native host admits the same exact authored cursor slot before mounting its editor. */
export const createStudioCursorRoute = (
	routeId: StudioFileRouteId<
		| "/desktop/studio/$projectId/cursors/$cursorId"
		| "/studio-demo/studio/$projectId/cursors/$cursorId"
	>,
) =>
	createFileRoute(routeId)({
		params: {
			parse: ({ cursorId }) => ({
				cursorId: CursorSlotEnumSchema.parse(cursorId),
			}),
		},
	});
