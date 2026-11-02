import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const projectFn = (
	links: readonly (readonly [
		string,
		string,
	])[],
	extra: readonly string[] = [],
): ProjectPayloadSchema.Type => {
	const ids = [
		...new Set([
			...links.flat(),
			...extra,
		]),
	];
	const config = GameConfigSchema.parse({
		materials: [
			"art",
		].map((uid) => createTestMaterial(uid, uid)),
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		meta: {
			id: "graph",
			title: "Graph",
			board: {
				width: 4,
				height: 4,
			},
		},
		resources: {
			hero: "hero",
		},
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		items: Object.fromEntries(
			ids.map((uid) => {
				const interactions = links
					.filter(([from]) => from === uid)
					.map(([, to], index) => ({
						uid: `interaction:${uid}:${index}`,
						on: "apply",
						first: "dragged",
						selector: {
							type: "item",
							itemUid: to,
						},
					}));
				return [
					uid,
					{
						ui: "simple-production",
						trigger: "open",
						uid,
						progress: "default",
						title: uid,
						artwork: {
							materialUid: "art",
							scale: 1,
						},
						...(interactions.length
							? {
									interactions: interactions,
								}
							: {}),
					},
				];
			}),
		),
		spaces: [
			{
				uid: "home",
				title: "home",
				width: 4,
				height: 4,
				atmosphereUid: "atmosphere:default",
				mask: [],
				board: [],
			},
		],
	});
	return {
		projectId: "graph",
		revision: 1,
		title: "Graph",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 0,
		updatedAtMs: 0,
		resources: [],
		config: prepareGameConfigFn(config),
	};
};
