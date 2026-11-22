import { GameClock } from "~/game-time/constant/GameClock";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import { Effect } from "effect";

import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const placeholderHeroBytes = Uint8Array.from(
	atob(
		"AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAYRtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIAAQAAAAABqAABAAAAAAAAACAAAgAAAAAByAABAAAAAAAAABIAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABhdjAxAAAAABVpbmZlAgAAAAACAABhdjAxAAAAAA5waXRtAAAAAAABAAAAw2lwcnAAAACdaXBjbwAAAAxhdjFDgSACAAAAABNjb2xybmNseAABAA0AAIAAAAAUaXNwZQAAAAAAAAABAAAAAQAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EAHAAAAAAOcGl4aQAAAAABCAAAADhhdXhDAAAAAHVybjptcGVnOm1wZWdCOmNpY3A6c3lzdGVtczphdXhpbGlhcnk6YWxwaGEAAAAAHmlwbWEAAAAAAAAAAgABBIECAwQAAgSFAwaHAAAAGmlyZWYAAAAAAAAADmF1eGwAAgABAAEAAAA6bWRhdBIACgc4AAYQENACMhMQAABGZ60ckE5LrY+BGAe6DwXTEgAKBBgABhUyCBAATiImmOyk",
	),
	(character) => character.charCodeAt(0),
);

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
	const heroUid = 1;
	const atmosphereUid = 2;
	const spaceUid = 3;
	const config = GameConfigSchema.parse({
		groups: [],
		counters: [],
		cursors: {},
		materials: [],
		atmospheres: [
			{
				uid: atmosphereUid,
				title: "Default",
				lighting: {
					...structuredClone(DefaultAtmosphereLighting),
					phases: DefaultAtmosphereLighting.phases.map((phase, index) => ({
						...structuredClone(phase),
						uid: index + 4,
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
		resources: {
			hero: heroUid,
		},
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
		resources: [
			{
				uid: heroUid,
				type: "image",
				bytes: placeholderHeroBytes.slice(),
			},
		],
	});
	return project satisfies ProjectDescriptorSchema.Type;
});
