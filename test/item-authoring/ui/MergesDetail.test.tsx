// @vitest-environment jsdom

import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { MergesDetail } from "~/item-authoring/ui/MergesDetail";

const project = {
	config: editorTestConfig,
	projectId: "project-one",
};

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => project,
}));

vi.mock("~/editor-control/ui/EditorInfoTooltip", () => ({
	EditorInfoTooltip: () => createElement("span"),
}));

vi.mock("~/item-authoring/ui/DetailReference", () => ({
	DetailReference: ({ itemUid }: { readonly itemUid: string }) =>
		createElement("span", null, itemUid),
}));

vi.mock("~/item-authoring/ui/SelectorDetail", () => ({
	SelectorDetail: () => createElement("span"),
}));

vi.mock("~/item-authoring/ui/OutcomeDetail", () => ({
	OutcomeDetail: () => createElement("span"),
}));

vi.mock("~/ui/ui/ButtonLink", () => ({
	ButtonLink: ({
		children,
		params,
		search,
		to,
		...props
	}: {
		readonly children?: ReactNode;
		readonly params?: unknown;
		readonly search?: unknown;
		readonly to?: unknown;
	}) =>
		createElement(
			"a",
			{
				...props,
				"data-params": JSON.stringify(params),
				"data-search": JSON.stringify(search),
				"data-to": to,
			},
			children,
		),
}));
vi.mock("~/ui/ui/PrimaryButtonLink", () => ({
	PrimaryButtonLink: ({ children }: { readonly children?: ReactNode }) =>
		createElement("a", null, children),
}));

vi.mock("~/ui/ui/LinkButtonLink", async () => {
	const { ButtonLink } = await import("~/ui/ui/ButtonLink");
	return {
		LinkButtonLink: ButtonLink,
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("MergesDetail", () => {
	it("opens an inventory destination at its board-template detail", async () => {
		const item: ItemSchema.Type = {
			...editorTestConfig.items.water,
			merge: [
				{
					action: "space",
					effect: "keep",
					space: {
						type: "inventory",
						templateUid: "initial",
					},
				},
			],
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		await act(async () => {
			root.render(<MergesDetail item={item} />);
		});

		const link = container.querySelector<HTMLAnchorElement>(
			'[data-ui="TemplateDetailReference"]',
		);
		expect(link?.dataset.to).toBe("./templates/$templateUid/detail/$sectionId");
		expect(JSON.parse(link?.dataset.params ?? "null")).toEqual({
			projectId: project.projectId,
			templateUid: "initial",
			sectionId: "general",
		});
	});

	it("links preview merges to their authored indices", async () => {
		const item: ItemSchema.Type = {
			...editorTestConfig.items.water,
			merge: [
				{
					action: "consume",
					effect: "keep",
					target: {
						itemUid: "water",
						type: "item",
					},
				},
				{
					action: "use",
					effect: "remove",
					target: {
						itemUid: "water",
						type: "item",
					},
				},
			],
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		await act(async () => {
			root.render(<MergesDetail item={item} />);
		});

		const links = Array.from(
			container.querySelectorAll<HTMLAnchorElement>(
				'[data-ui="EditorItemMergeDetailEditLink"]',
			),
		);
		expect(links).toHaveLength(1);
		for (const [index, link] of links.entries()) {
			expect(link.dataset.to).toBe("./editor/items/$itemUid/form/$sectionId");
			expect(JSON.parse(link.dataset.params ?? "null")).toEqual({
				itemUid: item.uid,
				projectId: project.projectId,
				sectionId: "merges",
			});
			expect(JSON.parse(link.dataset.search ?? "null")).toEqual({
				merge: index,
			});
		}
	});
});

vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (key: string) => key,
	}),
}));
