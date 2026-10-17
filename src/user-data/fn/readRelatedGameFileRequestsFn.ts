import type { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { readDiagnosticFileContentTypeFn } from "~/application-diagnostics/fn/readDiagnosticFileContentTypeFn";
import { isReusableGameFileRequestFn } from "~/user-data/fn/isReusableGameFileRequestFn";
import { DiagnosticLogFiles, DiagnosticLogMaxArchives } from "~shared/DiagnosticLogMetadata";

const bootstrapPreferencePaths = [
	"game/preferences/sound.master.json",
	"game/preferences/sound.music.json",
	"game/preferences/sound.sfx.json",
	"game/preferences/cheats.available.json",
];

/** Warm related grants for product entry and the known save/diagnostic write lifecycles. */
export const readRelatedGameFileRequestsFn = (
	request: RemoteFileRequestSchema.Type,
): readonly RemoteFileRequestSchema.Type[] => {
	if (request.action === "read" && bootstrapPreferencePaths.includes(request.path))
		return bootstrapPreferencePaths.map((path) => ({
			action: "read",
			path,
		}));
	if (request.action !== "write" || !isReusableGameFileRequestFn(request)) return [];
	if (request.path.startsWith("game/saves/")) {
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
	}
	if (!request.path.startsWith(`${DiagnosticLogFiles.directory}/`)) return [];
	const names = [
		DiagnosticLogFiles.application,
		DiagnosticLogFiles.localApplication,
		DiagnosticLogFiles.editorMcp,
		DiagnosticLogFiles.session,
	].flatMap((name) =>
		Array.from(
			{
				length: DiagnosticLogMaxArchives + 1,
			},
			(_, index) => (index === 0 ? name : `${name}.${index}`),
		),
	);
	return [
		...names.flatMap<RemoteFileRequestSchema.Type>((name) => {
			const path = `${DiagnosticLogFiles.directory}/${name}`;
			return [
				{
					action: "read",
					path,
				},
				{
					action: "write",
					path,
					contentType: readDiagnosticFileContentTypeFn(name),
				},
				{
					action: "remove",
					path,
				},
			];
		}),
		{
			action: "read",
			path: `${DiagnosticLogFiles.directory}/${DiagnosticLogFiles.lastGame}`,
		},
		{
			action: "write",
			path: `${DiagnosticLogFiles.directory}/${DiagnosticLogFiles.lastGame}`,
			contentType: readDiagnosticFileContentTypeFn(DiagnosticLogFiles.lastGame),
		},
	];
};
