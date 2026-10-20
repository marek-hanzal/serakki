// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const resources: ReadonlyArray<ProjectResourceSchema.Type> = [
	{
		uid: "selected",
		title: "Night music",
		type: "music",
		size: 1,
		version: "1",
	},
	{
		uid: "noise",
		title: "Night storm",
		type: "sfx",
		size: 1,
		version: "1",
	},
];
let project = {
	config: prepareGameConfigFn(editorTestConfig),
	resources,
};
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => project,
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () => useTestEditorProjectSearch(project),
}));
vi.mock("~/authoring-form/ui/EditorResourceThumbnail", () => ({
	EditorResourceThumbnail: ({ resourceUid, size }: { resourceUid?: string; size: string }) => (
		<span
			data-preview={size}
			data-resource={resourceUid}
		/>
	),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("projects the current type, predicate and project into an open search and selected preview without rewriting its UID", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn();
	const renderFn = (
		resourceType?: ResourceTypeSchema.Type,
		includeResourceFn?: (resource: ProjectResourceSchema.Type) => boolean,
	) =>
		root.render(
			<TranslationTestProvider>
				<ResourceReferenceControl
					label="Resource"
					emptyLabel="Empty"
					value="selected"
					resourceType={resourceType}
					includeResourceFn={includeResourceFn}
					onChangeFn={onChangeFn}
				/>
			</TranslationTestProvider>,
		);
	const optionLabelsFn = () =>
		[
			...document.querySelectorAll('[data-ui="EditorSearchComboboxOption"]'),
		].map((option) => option.textContent);
	const previewUidFn = () =>
		container.querySelector('[data-preview="input"]')?.getAttribute("data-resource");
	try {
		await act(async () => renderFn("music"));
		const input = container.querySelector<HTMLInputElement>(
			'[data-ui="EditorSearchComboboxInput"]',
		);
		if (input === null) throw new Error("Missing resource search input.");
		expect(input.value).toBe("Night music");
		expect(previewUidFn()).toBe("selected");
		await act(async () => input.click());
		await act(async () => {
			Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
				input,
				"Night",
			);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await act(async () => renderFn("sfx"));
		expect(input.value).toBe("Night");
		expect(previewUidFn()).toBeNull();
		await vi.waitFor(() =>
			expect(optionLabelsFn()).toEqual([
				expect.stringContaining("Night storm"),
			]),
		);
		project = {
			config: project.config,
			resources: [
				{
					...resources[0]!,
					title: "Night replacement",
					version: "2",
				},
				{
					...resources[1]!,
					uid: "replacement-noise",
					title: "Night rain",
				},
			],
		};
		await act(async () => renderFn("sfx"));
		expect(optionLabelsFn()).toEqual([
			expect.stringContaining("replacement-noise"),
		]);
		await act(async () => renderFn("music"));
		expect(input.value).toBe("Night");
		expect(previewUidFn()).toBe("selected");
		expect(optionLabelsFn()).toEqual([
			expect.stringContaining("Night replacement"),
		]);
		await act(async () => renderFn("music", () => false));
		expect(optionLabelsFn()).toEqual([]);
		expect(previewUidFn()).toBeNull();
		await act(async () =>
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(input.value).toBe("selected");
		await act(async () => renderFn());
		expect(input.value).toBe("Night replacement");
		expect(previewUidFn()).toBe("selected");
		expect(onChangeFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
