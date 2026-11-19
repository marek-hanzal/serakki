import { FileSystem } from "effect";
import { Effect } from "effect";

import { GameProjectJsonSchema } from "~studio/game-config-source/schema/GameProjectJsonSchema";

export namespace writeGameProjectJsonSchemaFx {
	export interface Props {
		/** Destination where the generated project JSON Schema is written. */
		output: string;
	}
}

/** Publishes the complete project snapshot schema for portable authoring. */
export const writeGameProjectJsonSchemaFx = Effect.fn("writeGameProjectJsonSchemaFx")(function* ({
	output,
}: writeGameProjectJsonSchemaFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.writeFileString(
		output,
		`${JSON.stringify(GameProjectJsonSchema, undefined, "\t")}\n`,
	);
});
