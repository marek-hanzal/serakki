import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

/** Small project used to isolate failed Board game creation and release. */
export const failedCreationProject: ProjectPayloadSchema.Type = {
	projectId: "failed-studio-board",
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
