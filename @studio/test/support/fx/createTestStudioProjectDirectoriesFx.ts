import { Effect } from "effect";

import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import type { StudioProjectDirectoryHost } from "~studio/project-authoring/service/StudioProjectDirectoryHost";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";

/** Binds this host capability without resolving preload during construction. */
export const createTestStudioProjectDirectoriesFx = (
	readApiFn: () => Pick<
		TestRendererApi.Api["studio"],
		"dismissInvalidProjectFn" | "openProjectDirectoryFn"
	>,
) =>
	Effect.succeed({
		dismissInvalidProjectFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().dismissInvalidProjectFn(root),
				operation: "dismiss-invalid-project",
				parseFn: () => undefined,
				requestMessage: "The blocked Studio project could not be removed from Recent.",
				responseMessage: "The Studio project dismissal response is invalid.",
			}),
		openProjectDirectoryFx: (root) =>
			invokeProjectTransportFx({
				callFn: () => readApiFn().openProjectDirectoryFn(root),
				operation: "open-project-directory",
				parseFn: () => undefined,
				requestMessage: "The invalid Studio project folder request failed.",
				responseMessage: "The invalid Studio project folder response is invalid.",
			}),
	} satisfies StudioProjectDirectories.Service & StudioProjectDirectoryHost);
