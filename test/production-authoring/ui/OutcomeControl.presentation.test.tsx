import { createSimpleItem } from "~test/game-config-validation/support/gameValidationTestSource";
// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";

vi.mock("~/item-authoring/ui/useFormSession", () => ({
	useFormSession: () => ({}),
}));
vi.mock("~/item-authoring/ui/useFormValidationFocus", () => ({
	useFormValidationFocus: () => undefined,
}));
vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (key: string) => key,
	}),
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		config: {
			itemById: new Map(
				Object.entries({
					first: {
						...createSimpleItem("first"),
						artwork: {
							default: [
								"first-art",
							],
						},
					},
					second: {
						...createSimpleItem("second"),
						artwork: {
							default: [
								"second-art",
							],
						},
					},
				}),
			),
			templates: [
				{
					uid: "room",
					title: "Room identity",
				},
			],
		},
	}),
}));
vi.mock("~/authoring-form/ui/useEditorItemOptionLabel", () => ({
	useEditorItemOptionLabel: () => (id: string, fallback: string) => id || fallback,
}));
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: ({ resourceUids }: { resourceUids: string[] }) =>
		createElement("i", {
			"data-artwork": resourceUids.join(","),
		}),
}));
vi.mock("~/authoring-form/ui/EditorItemSearchThumbnail", () => ({
	EditorItemSearchThumbnail: () => null,
}));
vi.mock("~/editor-control/ui/EditorCollectionSelector", () => ({
	EditorCollectionSelector: (props: {
		itemLabelFn: (index: number) => string;
		itemSearchTermsFn: (index: number) => readonly string[];
		renderItemContentFn: (index: number, label: string) => ReactNode;
	}) =>
		createElement(
			"div",
			{
				"data-heading": props.itemLabelFn(0),
				"data-search": JSON.stringify(props.itemSearchTermsFn(0)),
			},
			props.renderItemContentFn(0, props.itemLabelFn(0)),
		),
}));

import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps later-roll identities searchable and visible when only the first roll supplies the set heading", async () => {
	const first = {
		type: "item",
		itemUid: "first",
		placement: "drop",
		quantity: {
			min: 1,
			max: 1,
		},
		rules: [],
	};
	const value = OutcomeTableSchema.parse([
		{
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						first,
					],
				},
				{
					type: "chance",
					chance: 0.5,
					outcome: [
						{
							...first,
							itemUid: "second",
						},
						first,
						{
							type: "template",
							templateUid: "room",
							space: 0,
							rules: [],
						},
					],
				},
			],
		},
	]);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () =>
			root.render(
				<OutcomeControl
					value={value}
					onChangeFn={() => {}}
				/>,
			),
		);
		const option = container.querySelector("[data-heading]");
		expect(option?.getAttribute("data-heading")).toContain("first");
		expect(option?.getAttribute("data-heading")).not.toContain("second");
		expect(JSON.parse(option?.getAttribute("data-search") ?? "[]")).toEqual(
			expect.arrayContaining([
				"first",
				"second",
				"room",
			]),
		);
		expect(
			Array.from(container.querySelectorAll("[data-artwork]"), (node) =>
				node.getAttribute("data-artwork"),
			),
		).toEqual([
			"first-art",
			"second-art",
		]);
		expect(option?.textContent).toContain("Room identity");
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
