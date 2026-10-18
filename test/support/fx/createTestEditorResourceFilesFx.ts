import { Effect } from "effect";
import { z } from "zod";

import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { IdSchema } from "~/game-value/schema/IdSchema";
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
export const createTestEditorResourceFilesFx = Effect.fn("createTestEditorResourceFilesFx")(
	(
		readApiFn: () => {
			readonly editor: Pick<TestRendererApi.Api["editor"], "importResourcesFn">;
			readonly file: TestRendererApi.Api["file"];
		},
	) =>
		Effect.succeed<EditorResourceFilesService>({
			types: [
				"artwork",
				"image",
				"music",
				"sfx",
			],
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
							type: props.type,
						});
					},
					operation: "upsert-resource",
					parseFn: (value) => resultSchema.parse(value),
					requestMessage: `The selected ${props.type} could not be imported.`,
					responseMessage: `The imported ${props.type} response is invalid.`,
				}),
		}),
);
