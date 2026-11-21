import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import {
	StudioTestUids as U,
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
				atmosphereUid: U.atmosphere,
				mask: [],
				uid: U.initial,
				title: "First",
				width: 3,
				height: 3,
				board: [
					{
						itemUid: U.water,
						x: 0,
						y: 0,
					},
				],
			},
			{
				atmosphereUid: U.atmosphere,
				mask: [],
				uid: U.second,
				title: "Second",
				width: 4,
				height: 2,
				board: [
					{
						itemUid: U.water,
						x: 1,
						y: 1,
					},
				],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.initial,
			initialSpaceUids: [
				U.initial,
				U.second,
			],
		},
	}),
	resources: studioTestResources,
} satisfies ProjectPayloadSchema.Type;
