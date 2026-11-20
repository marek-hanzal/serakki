import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import type { McpProjectInput } from "../support/createMcpHarness";

/** Every collection has two or more "audit" matches (and two music tracks), so one-entry pages have neighbours. */
export const createCollectionProjectFn = (id: string): McpProjectInput => {
	const base = createJobTestConfig();
	const [atmosphere] = base.atmospheres;
	if (atmosphere === undefined) throw new Error("Missing Atmosphere fixture.");
	const audio = createTestOggOpusBytesFn();
	return {
		config: {
			...base,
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
		},
		resources: [
			...jobTestResources,
			{
				uid: 6002,
				type: "music",
				bytes: audio,
			},
			{
				uid: 6003,
				type: "music",
				bytes: audio,
			},
		],
	};
};
