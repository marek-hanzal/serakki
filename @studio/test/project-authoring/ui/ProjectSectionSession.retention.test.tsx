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

describe("project section form session", () => {
	it("retains a Project draft across sections and saves the startup choice with it", async () => {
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
			root.render(createElement(StudioProjectForm));
		});

		const timeInput = container.querySelector<HTMLInputElement>(
			'input[name="start.timeOfDayMs"]',
		);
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
		await act(async () => root.render(createElement(StudioProjectForm)));
		const startInput = container.querySelector<HTMLSelectElement>(
			'select[data-label="Starting Space"]',
		);
		if (startInput === null) throw new Error("Missing Starting Space selector.");
		expect(startInput.value).toBe(String(U.initial));
		await act(async () => {
			startInput.value = String(U.second);
			startInput.dispatchEvent(
				new Event("change", {
					bubbles: true,
				}),
			);
		});
		await saveFocusedFormFn();
		expect(state.saveConfig).toHaveBeenCalledOnce();
		const saved = state.saveConfig.mock.calls[0]![0].config;
		expect(saved.start.timeOfDayMs).toBe(21_600_000);
		expect(saved.start.currentSpaceUid).toBe(U.second);
		expect(saved.start.initialSpaceUids.filter((uid: number) => uid === U.second)).toHaveLength(
			1,
		);
	});
});
