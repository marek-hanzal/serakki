import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";

/** Fixed Game objects, exact inventories and project snapshots receive reusable grants. */
export const isReusableUserFileRequestFn = (request: {
	readonly path: string;
	readonly action: string;
}): boolean => {
	const [root, directory, name, file, ...rest] = request.path.split("/");
	if (rest.length !== 0) return false;
	if (root === "editor") {
		if (request.action === "list")
			return (
				request.path === "editor/projects/" ||
				(directory === "projects" && name !== "" && name !== undefined && file === "")
			);
		return (
			directory === "projects" &&
			name !== "" &&
			name !== undefined &&
			file === "project.json" &&
			[
				"read",
				"write",
				"stat",
				"remove",
			].includes(request.action)
		);
	}
	if (root !== "game") return false;
	if (request.path === "game/preferences.json")
		return [
			"read",
			"write",
			"stat",
			"remove",
		].includes(request.action);
	if (request.action === "list")
		return directory === "saves" && name !== "" && name !== undefined && file === "";
	return (
		directory === "saves" &&
		name !== "" &&
		name !== undefined &&
		GameSaveSlotSchema.options.some((slot) => file === `${slot}.serasave`)
	);
};
