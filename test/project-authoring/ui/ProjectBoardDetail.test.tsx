// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~/ui/ui/LinkButtonLink", () => ({
	LinkButtonLink: ({ children }: { children: import("react").ReactNode }) =>
		createElement("span", null, children),
}));

vi.mock("~/board-authoring/ui/BoardGrid", () => ({
	BoardGrid: ({
		cells,
		width,
		height,
	}: {
		readonly cells: ReadonlyArray<{
			readonly itemUid: string;
		}>;
		readonly width: number;
		readonly height: number;
	}) =>
		createElement("div", {
			"data-items": cells.map((cell) => cell.itemUid).join(","),
			"data-size": `${width}x${height}`,
			"data-ui": "EditorBoardGrid",
		}),
}));

vi.mock("~/editor-control/ui/EditorSearchCombobox", () => ({
	EditorSearchCombobox: ({
		onChangeFn,
		options,
		value,
	}: {
		readonly onChangeFn: (value: string) => void;
		readonly options: ReadonlyArray<{
			readonly id: string;
		}>;
		readonly value: string;
	}) =>
		createElement(
			"select",
			{
				onChange: (event: { readonly currentTarget: HTMLSelectElement }) =>
					onChangeFn(event.currentTarget.value),
				value,
			},
			options.map((option) =>
				createElement(
					"option",
					{
						key: option.id,
						value: option.id,
					},
					option.id,
				),
			),
		),
}));

import { ProjectBoardDetail } from "~/project-authoring/ui/ProjectBoardDetail";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("project Board detail", () => {
	it("retains requested Space intent while canonical availability and template dimensions change", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = async (project: ProjectPayloadSchema.Type) => {
			await act(async () =>
				root.render(
					<TranslationTestProvider>
						<ProjectBoardDetail project={project} />
					</TranslationTestProvider>,
				),
			);
		};
		const readSelectFn = () => {
			const select = container.querySelector("select");
			if (select === null) throw new Error("Missing Space selector.");
			return select;
		};
		const readSizeFn = () =>
			container.querySelector<HTMLElement>('[data-ui="EditorBoardGrid"]')?.dataset.size;
		await renderFn(boardSpaceProject);
		await act(async () => {
			readSelectFn().value = "1";
			readSelectFn().dispatchEvent(
				new Event("change", {
					bubbles: true,
				}),
			);
		});
		expect(readSizeFn()).toBe("4x2");
		const missingSpace = {
			...boardSpaceProject,
			config: {
				...boardSpaceProject.config,
				start: {
					...boardSpaceProject.config.start,
					spaces: boardSpaceProject.config.start.spaces.slice(0, 1),
				},
			},
		};
		await renderFn(missingSpace);
		expect(readSelectFn().value).toBe("0");
		expect(readSizeFn()).toBe("3x3");
		await renderFn({
			...boardSpaceProject,
			config: {
				...boardSpaceProject.config,
				templates: boardSpaceProject.config.templates?.map((template) => ({
					...template,
					width: template.width + 1,
				})),
			},
		});
		expect(readSelectFn().value).toBe("1");
		expect(readSizeFn()).toBe("5x2");
	});

	it.each([
		undefined,
		4,
	])(
		"selects the requested Space %s and renders one configured Board preview",
		async (initialSpace) => {
			const project = {
				...boardSpaceProject,
				config: prepareGameConfigFn({
					...serializeGameConfigFn(boardSpaceProject.config),
					start: {
						...boardSpaceProject.config.start,
						spaces: boardSpaceProject.config.start.spaces.map((entry) => ({
							...entry,
							space: entry.space === 1 ? 4 : entry.space,
						})),
					},
				}),
			} satisfies ProjectPayloadSchema.Type;
			const container = document.createElement("div");
			document.body.append(container);
			const root = createRoot(container);
			roots.push(root);
			await act(async () => {
				root.render(
					<TranslationTestProvider>
						<ProjectBoardDetail
							project={project}
							initialSpace={initialSpace}
						/>
					</TranslationTestProvider>,
				);
			});

			const select = container.querySelector("select");
			const preview = () =>
				container.querySelector<HTMLElement>('[data-ui="EditorBoardGrid"]');
			if (select === null) throw new Error("Missing Space selector.");
			expect(Array.from(select.options, (option) => option.value)).toEqual([
				"0",
				"4",
			]);
			expect(select.value).toBe(String(initialSpace ?? 0));
			expect(preview()?.dataset.items).toBe("water");

			await act(async () => {
				select.value = "4";
				select.dispatchEvent(
					new Event("change", {
						bubbles: true,
					}),
				);
			});

			expect(preview()?.dataset.items).toBe("water");
			expect(container.querySelectorAll('[data-ui="EditorBoardGrid"]')).toHaveLength(1);
		},
	);
});
