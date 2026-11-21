import { createFileRoute } from "@tanstack/react-router";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";

/** The route admits the exact authored cursor slot before mounting its editor. */
export const Route = createFileRoute("/_app/studio/$projectId/cursors/$cursorId")({
	params: {
		parse: ({ cursorId }) => ({
			cursorId: CursorSlotEnumSchema.parse(cursorId),
		}),
	},
});
