import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { readWebsitePlaygroundFn } from "../../web/site/src/playground/fn/readWebsitePlaygroundFn";
import { readWebsiteBindingIssueFn } from "../../web/site/src/playground/fn/readWebsiteBindingIssueFn";
import { WebsiteImagesSchema } from "../../web/site/src/playground/schema/WebsiteImagesSchema";
import { WebsitePlaygroundSchema } from "../../web/site/src/playground/schema/WebsitePlaygroundSchema";

const config = GameConfigSchema.parse({
	meta: {
		runtime: "mini",
		id: "website",
		title: "Website",
		board: {
			width: 1,
			height: 1,
		},
	},
	resources: {
		hero: "base",
	},
	start: {
		currentSpace: 0,
		spaces: [
			{
				space: 0,
				templateUid: "board",
			},
		],
	},
	templates: [
		{
			uid: "board",
			title: "home-01",
			width: 1,
			height: 1,
			board: [],
		},
		{
			uid: "workshop",
			title: "line",
			width: 1,
			height: 1,
			board: [
				{
					itemUid: "line",
					x: 0,
					y: 0,
				},
			],
		},
	],
	items: {
		discovery: {
			uid: "discovery",
			title: "discovery-01",
			description: "Authored discovery",
			artwork: {
				default: [
					"base",
					"overlay",
				],
				scale: 0.75,
			},
		},
		line: {
			uid: "line",
			title: "Workshop",
			description: "Authored workshop",
			artwork: {
				default: [
					"base",
				],
				scale: 1,
			},
			lines: [
				{
					uid: "line-start",
					title: "Start",
					runtimeMs: 1000,
					input: [],
					rules: [],
				},
			],
		},
		unused: {
			uid: "unused",
			title: "Unrelated gameplay",
			description: "Not page data",
			artwork: {
				default: [
					"base",
				],
				scale: 1,
			},
		},
	},
});
const pack = GamePackSchema.parse({
	projectId: "website",
	version: "3.2",
	serakki: SerakkiAppVersion,
	projectRevision: 7,
	config,
	resources: [
		{
			uid: "base",
			type: "artwork",
			title: "Base",
			size: 4,
			version: "a".repeat(64),
		},
		{
			uid: "overlay",
			type: "artwork",
			title: "Overlay",
			size: 4,
			version: "b".repeat(64),
		},
	],
});
const input = {
	pack,
	packUrl: "https://public.example.test/site/website/pack.json",
	packHash: "c".repeat(64),
	images: WebsiteImagesSchema.parse(
		Object.fromEntries(
			WebsiteImagesSchema.keyType.options.map((role) => [
				role,
				"base",
			]),
		),
	),
};

it("projects page content and exact runtime identities without embedding gameplay config", () => {
	const page = WebsitePlaygroundSchema.parse(readWebsitePlaygroundFn(input));
	expect(page.projectId).toBe(pack.projectId);
	expect(page.packUrl).toBe(input.packUrl);
	expect(page.packHash).toBe(input.packHash);
	expect(page.boards["home-01"]).toBe("board");
	expect(page.discoveries["discovery-01"]).toEqual({
		description: "Authored discovery",
		artwork: {
			default: [
				"base",
				"overlay",
			],
			scale: 0.75,
		},
	});
	expect(page.production).toEqual({
		boardUid: "workshop",
		itemUid: "line",
		startLineUid: "line-start",
		item: {
			description: "Authored workshop",
			artwork: {
				default: [
					"base",
				],
				scale: 1,
			},
		},
	});
	expect(page.resources.overlay).toBe(
		`https://public.example.test/site/website/assets/${"b".repeat(64)}.avif`,
	);
	const serialized = JSON.stringify(page);
	expect(serialized).not.toContain('"config"');
	expect(serialized).not.toContain("Unrelated gameplay");
	expect(serialized).not.toContain("runtimeMs");
});

it("keeps ambiguous authored slots unavailable instead of projecting replacement bindings", () => {
	const ambiguous = {
		...pack,
		config: {
			...config,
			templates: [
				...(config.templates ?? []),
				{
					uid: "duplicate",
					title: "home-01",
					width: 1,
					height: 1,
					board: [],
				},
			],
			items: {
				...config.items,
				duplicate: {
					...config.items.discovery,
					uid: "duplicate",
				},
				line: {
					...config.items.line,
					lines: [],
				},
			},
		},
	};
	const page = WebsitePlaygroundSchema.parse(
		readWebsitePlaygroundFn({
			...input,
			pack: ambiguous,
		}),
	);
	expect(page.boards["home-01"]).toBeUndefined();
	expect(page.discoveries["discovery-01"]).toBeUndefined();
	expect(page.production).toBeUndefined();
	expect(
		readWebsiteBindingIssueFn(page, {
			kind: "board",
			slot: "home-01",
		}),
	).toBeDefined();
	expect(
		readWebsiteBindingIssueFn(page, {
			kind: "discovery",
			slot: "discovery-01",
		}),
	).toBeDefined();
	expect(
		readWebsiteBindingIssueFn(page, {
			kind: "lines",
		}),
	).toBeDefined();
});
