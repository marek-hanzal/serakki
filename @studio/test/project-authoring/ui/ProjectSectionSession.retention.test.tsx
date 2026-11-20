// @vitest-environment jsdom
import { changeInput, roots, state, StudioProjectForm } from "./ProjectSectionSession.test/fixture";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ProjectGeneralSection } from "~studio/project-authoring/ui/ProjectGeneralSection";
import { ProjectBoardSection } from "~studio/project-authoring/ui/ProjectBoardSection";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

describe("project section form session", () => {
	it("retains a named Space draft across selection changes and saves it with the project", async () => {
		state.project = {
			...boardSpaceProject,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(boardSpaceProject.config),
				start: {
					...boardSpaceProject.config.start,
					initialSpaceUids: [
						U.initial,
						U.second,
					],
				},
			}),
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		state.section = <ProjectGeneralSection />;
		await act(async () => {
			root.render(
				createElement(
					StudioEntryProvider,
					{
						value: "/studio/$projectId",
					},
					createElement(StudioProjectForm),
				),
			);
		});

		const timeInput = container.querySelector<HTMLInputElement>('input[name="start.time"]');
		if (timeInput === null) throw new Error("Missing initial time field.");
		const saveFocusedFormFn = async () => {
			await act(async () => {
				const field = container.querySelector<HTMLElement>("input, select, button");
				if (field === null) throw new Error("Missing focused form field.");
				field.focus();
				field.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "s",
						code: "KeyS",
						ctrlKey: true,
						bubbles: true,
						cancelable: true,
					}),
				);
			});
		};
		await changeInput(timeInput, "invalid");
		expect(state.unsavedSession?.isDirtyFn()).toBe(true);
		await saveFocusedFormFn();
		expect(state.saveConfig).not.toHaveBeenCalled();
		expect(state.navigate).toHaveBeenLastCalledWith(
			expect.objectContaining({
				params: expect.objectContaining({
					sectionId: "general",
				}),
			}),
		);
		await act(async () => state.unsavedSession?.discardFn());
		expect(timeInput.value).toBe("12:00");
		await changeInput(timeInput, "6");
		expect(state.unsavedSession?.isDirtyFn()).toBe(true);
		state.sectionId = "board";
		state.section = <ProjectBoardSection />;
		await act(async () =>
			root.render(
				createElement(
					StudioEntryProvider,
					{
						value: "/studio/$projectId",
					},
					createElement(StudioProjectForm),
				),
			),
		);
		const spaceInput = container.querySelector<HTMLSelectElement>('select[data-label="Space"]');
		if (spaceInput === null) throw new Error("Missing named Space selector.");
		const selectSpaceFn = async (uid: number) =>
			act(async () => {
				spaceInput.value = String(uid);
				spaceInput.dispatchEvent(
					new Event("change", {
						bubbles: true,
					}),
				);
			});
		expect(spaceInput.value).toBe(String(U.initial));
		const readGridCells = () =>
			container.querySelector<HTMLElement>('[data-ui="StudioBoardGrid"]')?.dataset.cells;
		expect(readGridCells()).toBe("101:0:0");
		await selectSpaceFn(U.second);
		expect(readGridCells()).toBe("101:1:1");

		const gridButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioBoardGrid"]',
		);
		if (gridButton === null) throw new Error("Missing test grid action.");
		await act(async () => gridButton.click());
		expect(readGridCells()).toBe("101:0:1");
		await selectSpaceFn(U.initial);
		await selectSpaceFn(U.second);
		expect(readGridCells()).toBe("101:0:1");

		await saveFocusedFormFn();
		expect(state.saveConfig).toHaveBeenCalledOnce();
		const saved = state.saveConfig.mock.calls[0]![0].config;
		expect(saved.start.time).toBe(360);
		expect(
			saved.spaces?.find((entry: { uid: number }) => entry.uid === U.second)?.board,
		).toEqual([
			{
				itemUid: U.water,
				x: 0,
				y: 1,
			},
		]);
		expect(saved.start.initialSpaceUids.filter((uid: number) => uid === U.second)).toHaveLength(
			1,
		);
	});
});
