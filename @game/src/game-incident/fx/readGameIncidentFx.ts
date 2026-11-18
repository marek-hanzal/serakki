import { Effect, FileSystem } from "effect";
import { join } from "node:path";
import { GameIncidentFiles } from "~/game-incident/constant/GameIncidentFiles";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";

/** Copies one complete publication before text projection or replay admission. */
export const readGameIncidentFx = Effect.fn("readGameIncidentFx")(function* (input: string) {
	const fileSystem = yield* FileSystem.FileSystem;
	const readTextFx = (name: string) =>
		fileSystem.readFileString(join(input, name)).pipe(
			Effect.mapError(
				(cause) =>
					new Error(`Could not read complete incident file ${name}.`, {
						cause,
					}),
			),
		);
	const before = yield* readTextFx(GameIncidentFiles.complete);
	if (before.length === 0)
		return yield* Effect.fail(new Error("The incident publication is incomplete."));
	const incident: GameIncidentWriteSchema.Type = {
		gameJson: yield* readTextFx(GameIncidentFiles.game),
		saveBytes: Uint8Array.from(yield* fileSystem.readFile(join(input, GameIncidentFiles.save))),
		text: {
			incident: yield* readTextFx(GameIncidentFiles.incident),
			failure: yield* readTextFx(GameIncidentFiles.failure),
			history: yield* readTextFx(GameIncidentFiles.history),
			runtimeState: yield* readTextFx(GameIncidentFiles.runtimeState),
		},
	};
	if (before !== (yield* readTextFx(GameIncidentFiles.complete)))
		return yield* Effect.fail(
			new Error("The incident changed while being read. Run the command again."),
		);
	return incident;
});
