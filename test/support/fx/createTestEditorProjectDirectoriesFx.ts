import { Effect } from "effect";

import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import type { EditorProjectDirectoryHost } from "~/project-authoring/service/EditorProjectDirectoryHost";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";

/** Binds this host capability without resolving preload during construction. */
export const createTestEditorProjectDirectoriesFx = (
	readApiFn: () => Pick<
		TestRendererApi.Api["editor"],
		"dismissInvalidProjectFn" | "openProjectDirectoryFn"
	>,
) =>
	Effect.succeed({
		dismissInvalidProjectFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().dismissInvalidProjectFn(root),
				operation: "dismiss-invalid-project",
				parseFn: () => undefined,
				requestMessage: "The blocked Editor project could not be removed from Recent.",
				responseMessage: "The Editor project dismissal response is invalid.",
			}),
		openProjectDirectoryFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().openProjectDirectoryFn(root),
				operation: "open-project-directory",
				parseFn: () => undefined,
				requestMessage: "The invalid Editor project folder request failed.",
				responseMessage: "The invalid Editor project folder response is invalid.",
			}),
	} satisfies EditorProjectDirectories.Service & EditorProjectDirectoryHost);
