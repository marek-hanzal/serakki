import { Effect } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";

import campfire from "../../board-demo/config/campfire.json";
import tools from "../../board-demo/config/tools.json";
import { production } from "../../production-demo/config/production";
import resources from "../config/resources.json";

const projectId = "website-editor-playground";
const projectTitle = "A small world. Your questionable rules.";

const readDemoResourceUrlFn = (resource: ProjectResourceSchema.Type) =>
	`/media/editor-demo/${resource.uid}.${resource.type === "music" ? "ogg" : "webp"}`;

const supplyLineFn = ({
	uid,
	title,
	description,
	itemUid,
	runtimeMs,
}: {
	uid: string;
	title: string;
	description: string;
	itemUid: string;
	runtimeMs: number;
}): LineSchema.Type => ({
	uid,
	title,
	description,
	artwork: itemUid,
	trigger: "manual",
	default: true,
	weight: 1,
	show: true,
	enable: true,
	runtimeMs,
	input: [],
	outcome: [
		{
			weight: 1,
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							rules: [],
						},
					],
				},
			],
		},
	],
	rules: [],
});

const supplyItemFn = ({
	item,
	title,
	artwork,
	line,
}: {
	item: ItemSchema.Type;
	title: string;
	artwork: string;
	line: LineSchema.Type;
}): ItemSchema.Type => ({
	...item,
	title,
	description: line.description,
	ui: "default",
	artwork: {
		scale: 1,
		default: [
			artwork,
		],
	},
	maxQueueSize: 3,
	lines: [
		line,
	],
});

/** Admits a small authored project; saves and Board play use the real Editor owners. */
export const createEditorDemoSeedFx = Effect.fn("createEditorDemoSeedFx")(function* () {
	const admitted = yield* Effect.try({
		try: () => {
			// The same interactions stay authored data, independent of the demo presentation.
			const fire = GameConfigSchema.parse(campfire);
			const cutting = GameConfigSchema.parse(tools);
			const workshop: ItemSchema.Type = {
				...production.items.workshop,
			};
			delete workshop.music;
			const items = {
				...production.items,
				...fire.items,
				...cutting.items,
				workshop,
				"lumber-plan": supplyItemFn({
					item: production.items["lumber-plan"],
					title: "Lumber Camp",
					artwork: "lumber-camp",
					line: supplyLineFn({
						uid: "demo-lumber-supply",
						title: "Politely ask a tree for wood",
						description: "Three seconds of forestry. The tree would like a word.",
						itemUid: "wood",
						runtimeMs: 3000,
					}),
				}),
				"stone-plan": supplyItemFn({
					item: production.items["stone-plan"],
					title: "Stonemason Camp",
					artwork: "stonemason-camp",
					line: supplyLineFn({
						uid: "demo-stone-supply",
						title: "Find a rock with ambition",
						description: "A small, determined stone. Ready for its next career.",
						itemUid: "stone",
						runtimeMs: 4000,
					}),
				}),
				"house-plan": supplyItemFn({
					item: production.items["house-plan"],
					title: "House of Unfinished Ideas",
					artwork: "house",
					line: supplyLineFn({
						uid: "demo-paper-supply",
						title: "Put another idea on paper",
						description: "There is always room for one more questionable plan.",
						itemUid: "paper",
						runtimeMs: 5000,
					}),
				}),
			};
			const config = GameConfigSchema.parse({
				meta: {
					runtime: "mini",
					id: projectId,
					title: projectTitle,
					board: {
						width: 8,
						height: 6,
					},
				},
				resources: {
					hero: "hero-image",
				},
				items: Object.fromEntries(
					Object.values(items).map((item) => [
						item.uid,
						{
							...item,
							maxQueueSize: 3,
						},
					]),
				),
				templates: [
					{
						uid: "editor-playground",
						title: "A workshop, a spark, a suspicious pair of scissors",
						width: 8,
						height: 6,
						board: [
							{
								x: 0,
								y: 0,
								itemUid: "lumber-plan",
							},
							{
								x: 2,
								y: 0,
								itemUid: "stone-plan",
							},
							{
								x: 4,
								y: 0,
								itemUid: "house-plan",
							},
							{
								x: 1,
								y: 2,
								itemUid: "workshop",
							},
							{
								x: 0,
								y: 2,
								itemUid: "wood",
							},
							{
								x: 0,
								y: 3,
								itemUid: "wood",
							},
							{
								x: 0,
								y: 4,
								itemUid: "wood",
							},
							{
								x: 2,
								y: 2,
								itemUid: "paper",
							},
							{
								x: 2,
								y: 3,
								itemUid: "paper",
							},
							{
								x: 2,
								y: 4,
								itemUid: "paper",
							},
							{
								x: 1,
								y: 3,
								itemUid: "stone",
							},
							{
								x: 1,
								y: 4,
								itemUid: "stone",
							},
							{
								x: 6,
								y: 1,
								itemUid: "flint-and-steel",
							},
							{
								x: 5,
								y: 2,
								itemUid: "firewood",
							},
							{
								x: 6,
								y: 2,
								itemUid: "embers",
							},
							{
								x: 6,
								y: 3,
								itemUid: "paper",
							},
							{
								x: 4,
								y: 5,
								itemUid: "scissors",
							},
							{
								x: 5,
								y: 5,
								itemUid: "dirty-brush",
							},
							{
								x: 6,
								y: 5,
								itemUid: "bristles",
							},
						],
					},
					...(fire.templates ?? []),
					...(cutting.templates ?? []),
				],
				start: {
					currentSpace: 0,
					spaces: [
						{
							space: 0,
							templateUid: "editor-playground",
						},
					],
				},
			});
			return {
				config,
				resources: ProjectResourceSchema.array().parse(resources),
			};
		},
		catch: (cause) =>
			new ProjectRepositoryError({
				operation: "create-project",
				message: "The Editor playground could not be admitted.",
				cause,
			}),
	});
	const provenance = {
		items: {},
	};
	const diagnostics = [
		...(yield* validateGameConfigFx({
			config: admitted.config,
			provenance,
		})),
		...validateGameResourcesFn({
			config: prepareGameConfigFn(admitted.config),
			provenance: prepareGameSourceProvenanceFn(provenance),
			resources: admitted.resources.map((resource) => ({
				...resource,
				path: readDemoResourceUrlFn(resource),
			})),
		}),
	];
	if (diagnostics.some(({ severity }) => severity === DiagnosticSeverityEnumSchema.enum.Error)) {
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "create-project",
				message: "The Editor playground has invalid authored references.",
				diagnostics,
			}),
		);
	}
	const project = yield* Effect.try({
		try: () =>
			ProjectPayloadSchema.parse({
				projectId,
				title: projectTitle,
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 0,
				updatedAtMs: 0,
				revision: 0,
				config: admitted.config,
				resources: admitted.resources,
			}),
		catch: (cause) =>
			new ProjectRepositoryError({
				operation: "create-project",
				message: "The Editor playground project could not be admitted.",
				cause,
			}),
	});
	return {
		projects: [
			project,
		],
		resources: project.resources.map((resource) => ({
			identity: {
				projectId,
				resourceUid: resource.uid,
				version: resource.version,
			},
			source: {
				url: readDemoResourceUrlFn(resource),
			},
		})),
	} satisfies createMemoryProjectRepositoryFx.Props;
});
