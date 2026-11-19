import { Effect, Stream } from "effect";
import * as Multipart from "effect/http/Multipart";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import { ResourceImportLimit } from "~studio/resource-authoring/constant/ResourceImportLimit";

/** Temporary uploads remain scoped through conversion and repository settlement. */
export const withStudioResourceUploadsFx = <Value>({
	request,
	operation,
	useFx,
}: {
	readonly request: Request;
	readonly operation: "upsert-resource" | "replace-resource";
	readonly useFx: (
		files: ReadonlyArray<StudioProjectTransport.ImportResourcesFile>,
	) => Effect.Effect<Value, ProjectRepositoryError>;
}) =>
	Effect.scoped(
		Effect.gen(function* () {
			const body = request.body;
			if (body === null)
				return yield* Effect.fail(new Error("Select at least one resource to upload."));
			const parts = Stream.fromReadableStream({
				evaluate: () => body,
				onError: (cause) => Multipart.MultipartError.fromReason("Parse", cause),
			}).pipe(
				Stream.pipeThroughChannel(
					Multipart.makeChannel(Object.fromEntries(request.headers)),
				),
				Stream.mapEffect((part) =>
					Multipart.isFile(part) && part.key === "files"
						? Effect.succeed(part)
						: Effect.fail(
								Multipart.MultipartError.fromReason(
									"Parse",
									new Error("Unexpected resource upload field."),
								),
							),
				),
			);
			const persisted = yield* Multipart.toPersisted(parts).pipe(
				// Filename-bearing JSON is still a file; canonical resource admission decides its validity.
				Effect.provideService(Multipart.FieldMimeTypes, []),
				Effect.provideService(Multipart.MaxParts, ResourceImportLimit),
			);
			const files = persisted.files;
			if (
				!Array.isArray(files) ||
				files.length === 0 ||
				!files.every(Multipart.isPersistedFile)
			)
				return yield* Effect.fail(new Error("Select at least one resource to upload."));
			return files.map(({ name, path }) => ({
				name,
				path,
			}));
		}).pipe(
			Effect.mapError(
				(cause) =>
					new ProjectRepositoryError({
						operation,
						message: "The resource upload could not be read.",
						cause,
					}),
			),
			Effect.flatMap(useFx),
		),
	);
