import { Effect, FileSystem } from "effect";
import { join } from "node:path";

import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { GameIncidentFiles } from "~shared/GameIncidentMetadata";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";

export namespace writeLatestGameIncidentFx {
	export interface Props {
		readonly incidentsRoot: string;
		readonly incident: GameIncidentWriteSchema.Type;
	}
}

/** Captures loaded session inputs without rereading its mutable project directory. */
export const writeLatestGameIncidentFx = Effect.fn("writeLatestGameIncidentFx")(function* ({
	incidentsRoot,
	incident,
}: writeLatestGameIncidentFx.Props) {
	const snapshot = yield* Effect.try({
		try: () => GameIncidentSnapshotSchema.parse(JSON.parse(incident.gameJson)),
		catch: (cause) => cause,
	});
	const fileSystem = yield* FileSystem.FileSystem;
	const directory = join(incidentsRoot, GameIncidentFiles.directory);
	yield* fileSystem.makeDirectory(directory, {
		recursive: true,
	});
	yield* fileSystem.writeFileString(
		join(directory, GameIncidentFiles.game),
		JSON.stringify(snapshot),
	);
	yield* fileSystem.writeFile(join(directory, GameIncidentFiles.save), incident.saveBytes);
	yield* fileSystem.writeFileString(
		join(directory, GameIncidentFiles.incident),
		incident.text.incident,
	);
	yield* fileSystem.writeFileString(
		join(directory, GameIncidentFiles.failure),
		incident.text.failure,
	);
	yield* fileSystem.writeFileString(
		join(directory, GameIncidentFiles.history),
		incident.text.history,
	);
	yield* fileSystem.writeFileString(
		join(directory, GameIncidentFiles.runtimeState),
		incident.text.runtimeState,
	);
});
