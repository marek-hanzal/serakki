import { Effect } from "effect";
import { z } from "zod";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorResourceFilesService } from "~/resource-authoring/service/EditorResourceFiles";

const resultSchema = z
	.object({
		project: ProjectPayloadSchema,
		resourceUids: IdSchema.array(),
	})
	.strict();

/** Binds selected browser Files to the native source transfer without reading the bridge at construction. */
export const createElectronEditorResourceFilesFx = Effect.fn("createElectronEditorResourceFilesFx")(
	(
		readApiFn: () => {
			readonly editor: Pick<SerakkiElectronApi.Api["editor"], "importResourcesFn">;
			readonly file: SerakkiElectronApi.Api["file"];
		},
	) =>
		Effect.succeed<EditorResourceFilesService>({
			importResourcesFx: (props) =>
				invokeProjectTransportFx({
					callFn: () => {
						const api = readApiFn();
						return api.editor.importResourcesFn({
							files: props.files.map((file) => ({
								name: file.name,
								path: api.file.readPathFn(file),
							})),
							projectId: props.projectId,
							source: props.source,
							type: props.type,
						});
					},
					operation: "upsert-resource",
					parseFn: (value) => resultSchema.parse(value),
					requestMessage: `The selected ${props.type} could not be imported.`,
					responseMessage: `The imported ${props.type} response is invalid.`,
				}),
			readSourcePathFx: (file) =>
				Effect.try({
					try: () => readApiFn().file.readPathFn(file),
					catch: (cause) =>
						new ProjectRepositoryError({
							operation: "replace-resource",
							message: "The selected resource source path could not be read.",
							cause,
						}),
				}),
		}),
);
