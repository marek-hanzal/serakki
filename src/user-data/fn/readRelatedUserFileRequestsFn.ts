import type { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { isReusableUserFileRequestFn } from "~/user-data/fn/isReusableUserFileRequestFn";

const bootstrapPreferencePaths = [
	"game/preferences/sound.master.json",
	"game/preferences/sound.music.json",
	"game/preferences/sound.sfx.json",
	"game/preferences/cheats.available.json",
];

/** Warm related grants without starting the dependent file transfers. */
export const readRelatedUserFileRequestsFn = (
	request: RemoteFileRequestSchema.Type,
): readonly RemoteFileRequestSchema.Type[] => {
	if (request.action === "read" && bootstrapPreferencePaths.includes(request.path))
		return bootstrapPreferencePaths.map((path) => ({
			action: "read",
			path,
		}));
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
	if (
		request.action !== "write" ||
		!isReusableUserFileRequestFn(request) ||
		!request.path.startsWith("game/saves/")
	)
		return [];
	const directory = request.path.slice(0, request.path.lastIndexOf("/") + 1);
	return [
		...GameSaveSlotSchema.options.map((slot) => ({
			...request,
			path: `${directory}${slot}.serasave`,
		})),
		{
			action: "list",
			path: directory,
		},
	];
};
