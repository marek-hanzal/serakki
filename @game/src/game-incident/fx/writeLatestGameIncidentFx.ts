import { Effect, FileSystem } from "effect";
import { basename, join } from "node:path";

import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { GameIncidentFiles } from "~/game-incident/constant/GameIncidentFiles";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";

export namespace writeLatestGameIncidentFx {
	export interface Props {
		readonly incidentsRoot: string;
		readonly incident: GameIncidentWriteSchema.Type;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
	}
}

/** Captures loaded session inputs without rereading its mutable project directory. */
export const writeLatestGameIncidentFx = Effect.fn("writeLatestGameIncidentFx")(function* ({
	incidentsRoot,
	incident,
	pathRoots,
}: writeLatestGameIncidentFx.Props) {
	const snapshot = yield* Effect.try({
		try: () => GameIncidentSnapshotSchema.parse(JSON.parse(incident.gameJson)),
		catch: (cause) => cause,
	});
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.makeDirectory(incidentsRoot, {
		recursive: true,
	});
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const directory = yield* fileSystem.makeTempDirectoryScoped({
				directory: incidentsRoot,
				prefix: ".incident-",
			});
			yield* fileSystem.writeFileString(
				join(directory, GameIncidentFiles.game),
				JSON.stringify(snapshot),
			);
			yield* fileSystem.writeFile(
				join(directory, GameIncidentFiles.save),
				incident.saveBytes,
			);
			yield* fileSystem.writeFileString(
				join(directory, GameIncidentFiles.incident),
				redactDiagnosticPathsFn(incident.text.incident, pathRoots),
			);
			yield* fileSystem.writeFileString(
				join(directory, GameIncidentFiles.failure),
				redactDiagnosticPathsFn(incident.text.failure, pathRoots),
			);
			yield* fileSystem.writeFileString(
				join(directory, GameIncidentFiles.history),
				redactDiagnosticPathsFn(incident.text.history, pathRoots),
			);
			yield* fileSystem.writeFileString(
				join(directory, GameIncidentFiles.runtimeState),
				redactDiagnosticPathsFn(incident.text.runtimeState, pathRoots),
			);
			// Native request admission serializes writers; readers are independent CLI processes.
			const latest = join(incidentsRoot, GameIncidentFiles.directory);
			yield* fileSystem.writeFileString(
				join(directory, GameIncidentFiles.complete),
				basename(directory),
			);
			yield* fileSystem.makeDirectory(latest, {
				recursive: true,
			});
			// Invalidate before replacing any member. A failed publication must stay unreadable.
			yield* fileSystem.remove(join(latest, GameIncidentFiles.complete), {
				force: true,
			});
			for (const name of [
				GameIncidentFiles.game,
				GameIncidentFiles.save,
				GameIncidentFiles.incident,
				GameIncidentFiles.failure,
				GameIncidentFiles.history,
				GameIncidentFiles.runtimeState,
				GameIncidentFiles.complete,
			]) {
				yield* fileSystem.rename(join(directory, name), join(latest, name));
			}
		}),
	);
});
