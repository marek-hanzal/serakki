import { Effect } from "effect";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import {
	JobTestUids as U,
	createJobTestConfig,
	jobTestResources,
} from "~test/production-job/support/jobTestConfig";
import type { McpHarness } from "../support/createMcpHarness";

export const createCollectionProjectFixtureFn = (repository: McpHarness["repository"]) => {
	const base = createJobTestConfig();
	const [atmosphere] = base.atmospheres;
	if (atmosphere === undefined) throw new Error("Missing Atmosphere fixture.");
	const audio = createTestOggOpusBytesFn();
	return async (id: string) => {
		const project = await Effect.runPromise(
			repository.createProjectFx({
				config: {
					...base,
					counters: [],
					meta: {
						...base.meta,
						id,
					},
					items: Object.fromEntries(
						Object.entries(base.items).map(([uid, item]) => [
							uid,
							{
								...item,
								title: `Audit ${item.title}`,
							},
						]),
					),
					spaces: base.spaces.map((space) => ({
						...space,
						title: `Audit ${space.title}`,
					})),
					atmospheres: [
						{
							...atmosphere,
							title: "Audit Day",
						},
						{
							...atmosphere,
							uid: 6001,
							title: "Audit Night",
						},
					],
					groups: [],
				},
				resources: [
					...jobTestResources,
					{
						uid: 6002,
						type: "artwork",
						bytes: jobTestResources[0].bytes,
					},
					{
						uid: 6003,
						type: "music",
						bytes: audio,
					},
					{
						uid: 6004,
						type: "artwork",
						bytes: jobTestResources[0].bytes,
					},
					{
						uid: 6005,
						type: "music",
						bytes: audio,
					},
				],
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		let revision = project.revision;
		for (const resource of [
			{
				uid: 6002,
				title: "audit-first-art",
			},
			{
				uid: 6003,
				title: "audit-first-music",
			},
			{
				uid: 6004,
				title: "audit-second-art",
			},
			{
				uid: 6005,
				title: "audit-second-music",
			},
		]) {
			const saved = await Effect.runPromise(
				repository.saveResourceMetadataFx({
					projectId: project.projectId,
					expectedRevision: revision,
					resourceUid: resource.uid,
					title: resource.title,
				}),
			);
			revision = saved.revision;
		}
		for (const content of [
			"Audit first",
			"Audit second",
		])
			await Effect.runPromise(
				repository.createNoteFx({
					projectId: project.projectId,
					content,
					itemUids: [
						U.water,
					],
					resourceUids: [
						U.waterArtwork,
					],
				}),
			);
		return project.projectId;
	};
};
