import { timeConditions } from "~test/condition/support/timeConditions";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { Effect } from "effect";
import { vi } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createBrowserStudioBuildRepositoryFx } from "~/studio-build/fx/createBrowserStudioBuildRepositoryFx";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

export const createBuildFixtureFn = () => {
	const sourceLine = LineSchema.parse({
		uid: "line:time",
		title: "Set time",
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "time",
									time: 60,
								},
							],
						},
					],
				},
			],
		},
	});
	const config = GameConfigSchema.parse({
		...studioTestConfig,
		$schema: "source-only-schema.json",
		music: {
			playlist: [
				"theme",
			],
			playlists: {
				night: {
					title: "Night",
					tracks: [
						"night-theme",
					],
				},
			},
		},
		items: {
			water: {
				...timeConditions,
				...studioTestConfig.items.water,
				music: "detail",
				reactions: [
					{
						uid: "react",
						title: "React",
						conditionUid: "condition:daytime",
						lines: [
							{
								line: sourceLine,
								weight: 1,
							},
						],
					},
				],
			},
		},
		spaces: studioTestConfig.spaces.map((space, index) =>
			index === 0
				? {
						...space,
						...timeConditions,
						reactions: [
							{
								uid: "react",
								title: "React",
								conditionUid: "condition:daytime",
								lines: [
									{
										line: {
											...sourceLine,
											uid: "space-line:time",
										},
										weight: 1,
									},
								],
							},
						],
					}
				: space,
		),
	});
	const project: ProjectPayloadSchema.Type = {
		projectId: config.meta.id,
		title: config.meta.title,
		version: {
			major: 2,
			minor: 1,
		},
		revision: 3,
		createdAtMs: 1,
		updatedAtMs: 1,
		config: prepareGameConfigFn(config),
		resources: [
			{
				uid: "hero",
				type: "image",
				title: "Hero",
				size: 20,
				version: "hero-source",
				pack: {
					size: 5,
					version: "hero-pack",
				},
			},
			{
				uid: "item-water",
				type: "artwork",
				title: "Water",
				size: 30,
				version: "water-source",
				pack: {
					size: 8,
					version: "water-pack",
				},
			},
			{
				uid: "theme",
				type: "music",
				title: "Theme",
				size: 3,
				version: "theme-source",
			},
			{
				uid: "detail",
				type: "music",
				title: "Detail",
				size: 4,
				version: "detail-source",
			},
			{
				uid: "night-theme",
				type: "music",
				title: "Night theme",
				size: 6,
				version: "night-theme-source",
			},
			{
				uid: "unused",
				type: "music",
				title: "Unused",
				size: 7,
				version: "unused-source",
			},
			{
				uid: "unassigned",
				type: "sfx",
				title: "Unassigned",
				size: 2,
				version: "sfx-source",
			},
		],
	};
	const state = {
		current: project,
	};
	const mediaFetchFn = vi.fn(() => {
		throw new Error("Build must not fetch media.");
	});
	vi.stubGlobal("fetch", mediaFetchFn);
	const readUrlFn = vi.fn(() => {
		throw new Error("Build must not resolve media URLs.");
	});
	const readProjectFx = vi.fn(() => Effect.sync(() => state.current));
	const repository = {
		...UnusedStudioProjectRepository,
		createProjectFx: () => Effect.die("Unexpected project create during Build."),
		deleteItemFx: () => Effect.die("Unexpected Item delete during Build."),
		listProjectsFx: Effect.die("Unexpected project list during Build."),
		replaceConfigFx: () => Effect.die("Unexpected config replacement during Build."),
		replaceResourceFx: () => Effect.die("Unexpected resource replacement during Build."),
		upsertItemFx: () => Effect.die("Unexpected Item write during Build."),
		readProjectFx,
		saveBuildVersionFx: ({ version }: { version: ProjectPayloadSchema.Type["version"] }) =>
			Effect.succeed(version),
		awaitIdleFx: Effect.die("Build must not wait for cloud persistence."),
	} satisfies createBrowserStudioBuildRepositoryFx.Props["repository"];
	return {
		project,
		state,
		mediaFetchFn,
		readUrlFn,
		readProjectFx,
		buildFx: Effect.flatMap(
			createBrowserStudioBuildRepositoryFx({
				repository,
			}),
			(builds) =>
				builds.buildProjectFx({
					projectId: project.projectId,
				}),
		).pipe(
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: Effect.succeed({
					readUrlFn,
				}),
			}),
		),
	};
};
