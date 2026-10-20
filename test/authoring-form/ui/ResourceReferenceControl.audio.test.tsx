// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { act, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ResourceReferenceControl } from "~/authoring-form/ui/ResourceReferenceControl";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const state = vi.hoisted(() => ({
	useResourceUrlFn: vi.fn((_resourceUid?: string) => undefined),
}));
vi.mock("~/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: state.useResourceUrlFn,
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => {
	const useEditorProject = () =>
		useMemo(
			() =>
				({
					config: prepareGameConfigFn(editorTestConfig),
					resources: [
						{
							uid: "track-one",
							type: "music",
							title: "Evening",
							size: 12,
							version: "v1",
						},
						{
							uid: "track-two",
							type: "music",
							title: "Evening",
							size: 12,
							version: "v2",
						},
					],
				}) as const,
			[],
		);
	return {
		useEditorProject,
	};
});
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => {
	const useEditorProject = () =>
		useMemo(
			() =>
				({
					config: prepareGameConfigFn(editorTestConfig),
					resources: [
						{
							uid: "track-one",
							type: "music",
							title: "Evening",
							size: 12,
							version: "v1",
						},
						{
							uid: "track-two",
							type: "music",
							title: "Evening",
							size: 12,
							version: "v2",
						},
					],
				}) as const,
			[],
		);
	return {
		useEditorProjectSearch: () => useTestEditorProjectSearch(useEditorProject()),
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("selects the exact audio identity among duplicate names without requesting audio bodies", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let selected = "";
	const Form = () => {
		const [value, setValueFn] = useState("");
		selected = value;
		return (
			<ResourceReferenceControl
				label="Music"
				emptyLabel="Empty"
				resourceType="music"
				value={value}
				onChangeFn={setValueFn}
			/>
		);
	};
	try {
		await act(async () =>
			root.render(
				<TranslationTestProvider>
					<Form />
				</TranslationTestProvider>,
			),
		);
		const input = container.querySelector<HTMLInputElement>(
			'[data-ui="EditorSearchComboboxInput"]',
		);
		if (input === null) throw new Error("Resource picker missing.");
		await act(async () => input.click());
		const optionsFn = () => [
			...document.querySelectorAll<HTMLButtonElement>(
				'[data-ui="EditorSearchComboboxOption"]',
			),
		];
		await vi.waitFor(() => expect(optionsFn()).toHaveLength(2));
		const target = optionsFn().find((option) => option.textContent?.includes("track-two"));
		if (target === undefined) throw new Error("Second audio identity missing.");
		expect(target.textContent).toContain("Evening");
		await act(async () => target.click());
		expect(selected).toBe("track-two");
		expect(input.value).toBe("Evening");
		expect(state.useResourceUrlFn.mock.calls.length).toBeGreaterThan(0);
		expect(state.useResourceUrlFn.mock.calls.every(([id]) => id === undefined)).toBe(true);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
