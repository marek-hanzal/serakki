import { resolve } from "node:path";
import { Console, Effect } from "effect";
import { Argument, CliError, Command, Flag } from "effect/cli";
import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";
import { requestStudioCliResourceFx } from "~/resource-authoring/fx/requestStudioCliResourceFx";
import { StudioCliReplaceArtworkResultSchema } from "~/resource-authoring/schema/StudioCliReplaceArtworkResultSchema";
import { StudioCliReplaceArtworkSchema } from "~/resource-authoring/schema/StudioCliReplaceArtworkSchema";

const artworkCommand = Command.make(
	"artwork",
	{
		projectId: Argument.String("projectId"),
		artworkId: Argument.String("artworkId"),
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
			const paths = yield* resolveSerakkiUserDataPathsFx();
			const result = yield* requestStudioCliResourceFx({
				runtimeMetadataPath: paths.studio.runtime,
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
