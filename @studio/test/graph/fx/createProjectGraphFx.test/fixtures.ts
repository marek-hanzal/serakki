import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const projectFn = (
	links: readonly (readonly [
		number,
		number,
	])[],
	extra: readonly number[] = [],
): ProjectPayloadSchema.Type => {
	const ids = [
		...new Set([
			...links.flat(),
			...extra,
		]),
	];
	let nextInteractionUid = 10000;
	for (const uid of ids) nextInteractionUid = Math.max(nextInteractionUid, uid);
	const config = GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			{
				uid: 1,
				title: "Art",
				artworkUid: 4,
			},
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: 2,
				title: "Default",
			},
		],
		cursors: {},
		meta: {
			id: "graph",
			title: "Graph",
			defaultSpaceSize: {
				width: 4,
				height: 4,
			},
		},
		resources: {
			hero: 5,
		},
		start: {
			time: 720,
			currentSpaceUid: 3,
			initialSpaceUids: [
				3,
			],
		},
		items: Object.fromEntries(
			ids.map((uid) => {
				const interactions = links
					.filter(([from]) => from === uid)
					.map(([, to]) => ({
						uid: ++nextInteractionUid,
						on: "apply",
						selector: {
							type: "item",
							itemUid: to,
						},
					}));
				return [
					uid,
					{
						ui: "detail",
						trigger: "open",
						uid,
						title: String(uid),
						artwork: {
							materialUid: 1,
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
				uid: 3,
				title: "home",
				width: 4,
				height: 4,
				atmosphereUid: 2,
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
