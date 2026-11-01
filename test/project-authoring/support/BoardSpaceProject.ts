import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

export const boardSpaceProject = {
	projectId: "project",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 0,
	config: prepareGameConfigFn({
		...studioTestPayload.config,
		spaces: [
			{
				ruleSets: [],
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "first",
				title: "First",
				width: 3,
				height: 3,
				board: [
					{
						itemUid: "water",
						x: 0,
						y: 0,
					},
				],
			},
			{
				ruleSets: [],
				conditions: [],
				lines: [],
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "second",
				title: "Second",
				width: 4,
				height: 2,
				board: [
					{
						itemUid: "water",
						x: 1,
						y: 1,
					},
				],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "first",
			initialSpaceUids: [
				"first",
				"second",
			],
		},
	}),
	resources: studioTestResources,
} satisfies ProjectPayloadSchema.Type;
