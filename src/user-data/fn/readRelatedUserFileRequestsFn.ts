import type { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { isReusableUserFileRequestFn } from "~/user-data/fn/isReusableUserFileRequestFn";

/** Warm related grants without starting the dependent file transfers. */
export const readRelatedUserFileRequestsFn = (
	request: RemoteFileRequestSchema.Type,
): readonly RemoteFileRequestSchema.Type[] => {
	if (request.action === "read" && request.path === "game/preferences.json")
		return [
			{
				action: "write",
				path: request.path,
				contentType: "application/json",
			},
		];
	const mediaRoot =
		request.action === "write"
			? /^(editor\/projects\/[^/]+\/)(?:(?:artwork|image)\/[^/]+\.avif|(?:music|sfx)\/[^/]+\.ogg)$/.exec(
					request.path,
				)?.[1]
			: undefined;
	if (mediaRoot !== undefined)
		return [
			{
				action: "write",
				path: `${mediaRoot}project.json`,
				contentType: "application/json",
			},
		];
	const canWarmSave =
		request.action === "write" ||
		(request.action === "read" && request.path.endsWith("/current.serasave"));
	if (
		!canWarmSave ||
		!isReusableUserFileRequestFn(request) ||
		!request.path.startsWith("game/saves/")
	)
		return [];
	const directory = request.path.slice(0, request.path.lastIndexOf("/") + 1);
	const writeRequest =
		request.action === "write"
			? request
			: ({
					action: "write",
					path: request.path,
					contentType: "application/octet-stream",
				} satisfies RemoteFileRequestSchema.Type);
	return [
		...GameSaveSlotSchema.options.map((slot) => ({
			...writeRequest,
			path: `${directory}${slot}.serasave`,
		})),
		...GameSaveSlotSchema.options.map(
			(slot) =>
				({
					action: "read",
					path: `${directory}${slot}.serasave`,
				}) satisfies RemoteFileRequestSchema.Type,
		),
		{
			action: "list",
			path: directory,
		},
	];
};
