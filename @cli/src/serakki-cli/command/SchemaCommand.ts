import { Command, Flag } from "effect/cli";
import { Console, Effect } from "effect";
import * as FileSystem from "effect/FileSystem";
import { z } from "zod";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";

const gameProjectJsonSchema = (() => {
	const schema = z.toJSONSchema(ProjectSchema, {
		io: "input",
		reused: "inline",
		target: "draft-2020-12",
	});
	const rootId = schema.$id;
	if (typeof rootId !== "string")
		throw new Error("The exported JSON Schema requires a root $id.");

	const visitFn = (value: unknown): void => {
		if (Array.isArray(value)) {
			for (const child of value) visitFn(child);
			return;
		}
		if (typeof value !== "object" || value === null) return;
		const reference: unknown = Reflect.get(value, "$ref");
		if (typeof reference === "string" && reference.startsWith("#/$defs/"))
			Reflect.set(value, "$ref", `${rootId}${reference}`);
		for (const child of Object.values(value)) visitFn(child);
	};
	visitFn(schema);
	return schema;
})();

export namespace SchemaCommand {
	export interface Props {
		/**
		 * Destination where the generated JSON Schema is written.
		 */
		output: string;
	}
}

const runSchemaCommandFx = Effect.fn("runSchemaCommandFx")(function* ({
	output,
}: SchemaCommand.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.writeFileString(
		output,
		`${JSON.stringify(gameProjectJsonSchema, undefined, "\t")}\n`,
	);
	yield* Console.log(`Generated ${output}.`);
});

/**
 * CLI command that generates the JSON Schema for portable game-project authoring.
 */
export const SchemaCommand = ({ output }: SchemaCommand.Props) =>
	Command.make(
		"schema",
		{
			output: Flag.String("output").pipe(
				Flag.withDefault(output),
				Flag.withDescription("Destination where the generated JSON Schema is written."),
			),
		},
		({ output }) =>
			runSchemaCommandFx({
				output,
			}),
	).pipe(Command.withDescription("Generate the current game-project JSON Schema."));
