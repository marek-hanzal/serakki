import type { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { isReusableUserFileRequestFn } from "~/user-data/fn/isReusableUserFileRequestFn";

const bootstrapPreferencePaths = [
	"game/preferences/sound.master.json",
	"game/preferences/sound.music.json",
	"game/preferences/sound.sfx.json",
	"game/preferences/cheats.available.json",
];

/** Warm related grants for product entry and the known save write lifecycle. */
export const readRelatedGameFileRequestsFn = (
	request: RemoteFileRequestSchema.Type,
): readonly RemoteFileRequestSchema.Type[] => {
	if (request.action === "read" && bootstrapPreferencePaths.includes(request.path))
		return bootstrapPreferencePaths.map((path) => ({
			action: "read",
			path,
		}));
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
