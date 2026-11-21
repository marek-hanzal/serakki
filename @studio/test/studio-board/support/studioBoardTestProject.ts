import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

/** Small authored project shared by Board lifecycle and command tests. */
export const studioBoardTestProject: ProjectPayloadSchema.Type = {
	projectId: "studio-board",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 1,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
};
