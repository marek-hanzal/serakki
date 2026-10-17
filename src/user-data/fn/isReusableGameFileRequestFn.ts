import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { GameIncidentFiles } from "~shared/GameIncidentMetadata";

const preferences = [
	"appearance.accent.json",
	"cheats.available.json",
	"sound.master.json",
	"sound.music.json",
	"sound.sfx.json",
	"launcher.last-package.json",
];
const incidents = [
	GameIncidentFiles.game,
	GameIncidentFiles.save,
	GameIncidentFiles.incident,
	GameIncidentFiles.failure,
	GameIncidentFiles.history,
	GameIncidentFiles.runtimeState,
];

/** Fixed Game objects and exact save inventories receive grants; Editor retains per-operation admission. */
export const isReusableGameFileRequestFn = (request: {
	readonly path: string;
	readonly action: string;
}): boolean => {
	const [root, directory, name, file, ...rest] = request.path.split("/");
	if (root !== "game" || rest.length !== 0) return false;
	if (request.action === "list")
		return directory === "saves" && name !== "" && name !== undefined && file === "";
	if (directory === "preferences") return file === undefined && preferences.includes(name);
	if (directory === "incidents")
		return name === GameIncidentFiles.directory && incidents.some((entry) => entry === file);
	return (
		directory === "saves" &&
		name !== "" &&
		name !== undefined &&
		GameSaveSlotSchema.options.some((slot) => file === `${slot}.serasave`)
	);
};
