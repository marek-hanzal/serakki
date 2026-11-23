import { GameClock } from "~/game-time/constant/GameClock";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import { Effect } from "effect";

import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

/** Creates an empty project whose submitted identity also supplies its initial title. */
export const createFreshProjectFx = Effect.fn("createFreshStudioProjectFx")(function* (
	projectIdCandidate: string,
) {
	const projectId = yield* Effect.try({
		try: () => OpaqueIdSchema.parse(projectIdCandidate),
		catch: (cause) =>
			new Error("The new Studio project ID is invalid.", {
				cause,
			}),
	});
	const title = yield* Effect.try({
		try: () => TitleSchema.parse(projectId),
		catch: (cause) =>
			new Error("The new Studio project title is invalid.", {
				cause,
			}),
	});
	const atmosphereUid = 1;
	const spaceUid = 2;
	const config = GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [],
		atmospheres: [
			{
				uid: atmosphereUid,
				title: "Default",
				lighting: {
					...structuredClone(DefaultAtmosphereLighting),
					phases: DefaultAtmosphereLighting.phases.map((phase, index) => ({
						...structuredClone(phase),
						uid: index + 3,
					})),
				},
			},
		],
		meta: {
			id: projectId,
			title,
			defaultSpaceSize: {
				width: 15,
				height: 9,
			},
		},
		resources: {},
		music: {
			playlists: {},
		},
		sfx: {
			events: {},
		},
		start: {
			timeOfDayMs: 12 * GameClock.HourMs,
			currentSpaceUid: spaceUid,
			initialSpaceUids: [
				spaceUid,
			],
		},
		spaces: [
			{
				uid: spaceUid,
				title: "Starting room",
				atmosphereUid,
				width: 15,
				height: 9,
				board: [],
			},
		],
		items: {},
	});
	const repository = yield* ProjectRepository;
	const project = yield* repository.createProjectFx({
		version: {
			major: 1,
			minor: 0,
		},
		config,
		resources: [],
	});
	return project satisfies ProjectDescriptorSchema.Type;
});
