import { describe, expect, it } from "vitest";

import { selectItemCollectionFn } from "~/item-authoring/fn/selectItemCollectionFn";
import { createSimpleItem } from "~test/game-config-validation/support/gameValidationTestSource";
import { Effect } from "effect";
import { createEditorProjectSearchFx } from "~/project-search/fx/createEditorProjectSearchFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";

const itemFn = (id: string, title: string) => ({
	...createSimpleItem(id),
	title,
});
const alpha = itemFn("alpha", "Alpha ore");
const beta = itemFn("beta", "Beta ore");
const gamma = itemFn("gamma", "Gamma ore");
const fresh = itemFn("fresh", "Fresh");
const items = [
	fresh,
	gamma,
	alpha,
	beta,
];

describe("selectItemCollectionFn", () => {
	it("keeps whole-catalog token relevance when Notes exclude other candidates before pagination", () => {
		const titles = [
			"silvr coper",
			"silverx coper silvr coper",
			"coper coper coper coper",
			"coper coppr silverx coppr copper",
			"silvr silver silver",
			"silber copperx copper",
			"copperx copper copper silvr silverx",
			"coppr coppr silverx coper",
			"silverx silber copper coppr copper silber",
			"silber silvr coper silber copperx",
		];
		const catalog = titles.map((title, index) => itemFn(`candidate-${index}`, title));
		const search = Effect.runSync(
			createEditorProjectSearchFx({
				config: prepareGameConfigFn({
					...editorTestConfig,
					items: Object.fromEntries(
						catalog.map((item) => [
							item.uid,
							item,
						]),
					),
				}),
				resources: [],
			}),
		);
		const selected = selectItemCollectionFn({
			items: search.searchItemsFn("copper silver"),
			notedItemUids: new Set([
				"candidate-0",
				"candidate-1",
				"candidate-2",
			]),
			view: "with-note",
		});
		// A prefiltered index reverses these matches because it changes token statistics.
		expect(selected.map(({ uid }) => uid)).toEqual([
			"candidate-1",
			"candidate-0",
		]);
		expect(selected.slice(0, 1)[0]?.uid).toBe("candidate-1");
	});

	it("filters notes by stable item UID and combines them with search", () => {
		const search = Effect.runSync(
			createEditorProjectSearchFx({
				config: prepareGameConfigFn({
					...editorTestConfig,
					items: Object.fromEntries(
						items.map((item) => [
							item.uid,
							item,
						]),
					),
				}),
				resources: [],
			}),
		);
		const notedItemUids = new Set([
			beta.uid,
			gamma.uid,
			fresh.uid,
		]);
		expect(
			selectItemCollectionFn({
				items: search.searchItemsFn(""),
				notedItemUids,
				view: "with-note",
			}),
		).toEqual([
			beta,
			fresh,
			gamma,
		]);
		expect(
			selectItemCollectionFn({
				items: search.searchItemsFn("ore"),
				notedItemUids,
				view: "with-note",
			}),
		).toEqual([
			beta,
			gamma,
		]);
	});
});
