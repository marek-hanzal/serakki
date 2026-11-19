import { resolve } from "node:path";
import { Console, Effect } from "effect";
import { CliError, Command, Flag } from "effect/cli";
import { resolveStudioUserDataPathsFx } from "~studio/application-data/fx/resolveStudioUserDataPathsFx";
import { requestStudioCliResourceFx } from "~studio/resource-authoring/fx/requestStudioCliResourceFx";
import { StudioCliReplaceArtworkResultSchema } from "~studio/resource-authoring/schema/StudioCliReplaceArtworkResultSchema";
import { StudioCliReplaceArtworkSchema } from "~studio/resource-authoring/schema/StudioCliReplaceArtworkSchema";

const artworkCommand = Command.make(
	"artwork",
	{
		projectId: Flag.String("project-id").pipe(
			Flag.withDescription("Exact ID of the open Studio project."),
		),
		artworkId: Flag.String("artwork-id").pipe(
			Flag.withDescription("Exact UID of the Artwork to replace."),
		),
		file: Flag.String("file").pipe(Flag.withDescription("Local square PNG, WebP or AVIF.")),
		token: Flag.String("token").pipe(
			Flag.withDescription("Current Studio project token from MCP."),
		),
	},
	({ projectId, artworkId, file, token }) =>
		Effect.gen(function* () {
			const request = yield* Effect.try(() =>
				StudioCliReplaceArtworkSchema.parse({
					operation: "replace-artwork",
					projectId,
					artworkId,
					token,
					path: resolve(file),
				}),
			);
			const paths = yield* resolveStudioUserDataPathsFx();
			const result = yield* requestStudioCliResourceFx({
				runtimeMetadataPath: paths.runtime,
				request,
				resultSchema: StudioCliReplaceArtworkResultSchema,
			});
			if (result === null)
				return yield* Effect.fail(
					new Error("Open the target project in Studio before replacing Artwork."),
				);
			yield* Console.log(JSON.stringify(result));
		}).pipe(
			Effect.mapError(
				(cause) =>
					new CliError.UserError({
						cause,
						userMessage:
							cause instanceof Error
								? cause.message
								: "Studio Artwork replacement failed.",
					}),
			),
		),
).pipe(
	Command.withDescription(
		"Replace a local Artwork file in the open Studio project, preserving its UID.",
	),
);

export const StudioReplaceCommand = Command.make("replace").pipe(
	Command.withSubcommands([
		artworkCommand,
	]),
	Command.withDescription("Replace existing Studio resource files."),
);
