import { readFile } from "node:fs/promises";
import { Console, Effect } from "effect";
import { CliError, Command, Flag } from "effect/cli";
import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";
import { readBoardCommandReceiptFn } from "~studio/studio-command/fn/readBoardCommandReceiptFn";
import { requestStudioCliFx } from "~cli/serakki-cli/fx/requestStudioCliFx";
import { resolveStudioUserDataPathsFx } from "~cli/serakki-cli/fx/resolveStudioUserDataPathsFx";

export const StudioPlayCommand = Command.make(
	"play",
	{
		file: Flag.String("file").pipe(
			Flag.withDescription("JSONL Board commands for the project currently open in Studio."),
		),
	},
	({ file }) =>
		Effect.gen(function* () {
			const source = yield* Effect.tryPromise({
				try: () => readFile(file, "utf8"),
				catch: (cause) => cause,
			});
			const request = yield* Effect.try({
				try: () =>
					BoardCommandSchema.parse({
						commands: source.split(/\r?\n/u).flatMap((line, index) => {
							if (line.trim().length === 0) return [];
							try {
								return [
									JSON.parse(line),
								];
							} catch {
								throw new Error(`Invalid JSON on command row ${index + 1}.`);
							}
						}),
					}),
				catch: (cause) => cause,
			});
			const paths = yield* resolveStudioUserDataPathsFx();
			const result = yield* requestStudioCliFx({
				runtimeMetadataPath: paths.runtime,
				path: "/api/studio/board",
				request,
				resultSchema: BoardCommandBatchResultSchema,
			});
			if (result === null)
				return yield* Effect.fail(
					new Error("Start Studio and open a project before playing Board commands."),
				);
			yield* Console.log(JSON.stringify(readBoardCommandReceiptFn(result)));
			if (result.status === "failed")
				return yield* Effect.fail(new Error("Studio Board command playback failed."));
		}).pipe(
			Effect.mapError(
				(cause) =>
					new CliError.UserError({
						cause,
						userMessage:
							cause instanceof Error
								? cause.message
								: "Studio Board command playback failed.",
					}),
			),
		),
).pipe(Command.withDescription("Play JSONL commands on the currently open Studio Board."));
