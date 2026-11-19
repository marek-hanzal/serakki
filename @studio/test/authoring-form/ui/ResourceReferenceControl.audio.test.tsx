// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { act, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";

const state = vi.hoisted(() => ({
	useResourceUrlFn: vi.fn((_resourceUid?: number) => undefined),
}));
vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: state.useResourceUrlFn,
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => {
	const useStudioProject = () =>
		useMemo(
			() =>
				({
					config: prepareGameConfigFn(studioTestConfig),
					resources: [
						{
							uid: 7001,
							type: "music",
							title: "Evening",
							size: 12,
							version: "v1",
						},
						{
							uid: 7002,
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
		useStudioProject,
	};
});
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => {
	const useStudioProject = () =>
		useMemo(
			() =>
				({
					config: prepareGameConfigFn(studioTestConfig),
					resources: [
						{
							uid: 7001,
							type: "music",
							title: "Evening",
							size: 12,
							version: "v1",
						},
						{
							uid: 7002,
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
		useStudioProjectSearch: () => useTestStudioProjectSearch(useStudioProject()),
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("selects the exact audio identity among duplicate names without requesting audio bodies", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let selected = 0;
	const Form = () => {
		const [value, setValueFn] = useState(0);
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
		await act(async () => root.render(<Form />));
		const input = container.querySelector<HTMLInputElement>(
			'[data-ui="StudioSearchComboboxInput"]',
		);
		if (input === null) throw new Error("Resource picker missing.");
		await act(async () => input.click());
		const optionsFn = () => [
			...document.querySelectorAll<HTMLButtonElement>(
				'[data-ui="StudioSearchComboboxOption"]',
			),
		];
		await vi.waitFor(() => expect(optionsFn()).toHaveLength(2));
		const target = optionsFn().find((option) => option.textContent?.includes("7002"));
		if (target === undefined) throw new Error("Second audio identity missing.");
		await act(async () => target.click());
		expect(selected).toBe(7002);
		expect(state.useResourceUrlFn.mock.calls.every(([id]) => id === undefined)).toBe(true);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
