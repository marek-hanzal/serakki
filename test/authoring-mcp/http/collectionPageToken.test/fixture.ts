import { Effect } from "effect";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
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
							uid: "atmosphere:audit-night",
							title: "Audit Night",
						},
					],
					groups: [],
				},
				resources: [
					...jobTestResources,
					...[
						"audit-first",
						"audit-second",
					].flatMap((uid) => [
						{
							uid: `${uid}-art`,
							type: "artwork" as const,
							bytes: jobTestResources[0].bytes,
						},
						{
							uid: `${uid}-music`,
							type: "music" as const,
							bytes: audio,
						},
					]),
				],
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		for (const content of [
			"Audit first",
			"Audit second",
		])
			await Effect.runPromise(
				repository.createNoteFx({
					projectId: project.projectId,
					content,
					itemUids: [
						"water",
					],
					resourceUids: [
						"artwork:water",
					],
				}),
			);
		return project.projectId;
	};
};
