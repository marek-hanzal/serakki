// @vitest-environment jsdom
import { roots, state, StudioProjectForm } from "./ProjectSectionSession.test/fixture";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ProjectBoardSection } from "~studio/project-authoring/ui/ProjectBoardSection";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";
import { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";

describe("project section form session", () => {
	it("settles an unchanged normalized save and stays pristine on publication", async () => {
		const original = {
			...boardSpaceProject,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(boardSpaceProject.config),
				meta: {
					...boardSpaceProject.config.meta,
					title: "Original",
				},
			}),
		};
		state.project = original;
		let controller: useProjectFormController.Output | undefined;
		const Probe = () => {
			controller = useProjectFormController({
				sectionId: "general",
			});
			return null;
		};
		const root = createRoot(document.createElement("div"));
		roots.push(root);
		const renderFn = () => root.render(<Probe />);
		const readFn = () => {
			if (controller === undefined) throw new Error("Missing normalized save controller.");
			return controller;
		};
		await act(async () => renderFn());
		await act(async () =>
			readFn().editFn({
				title: " Original ",
			}),
		);
		expect(readFn().dirty).toBe(true);
		await act(async () => {
			expect(await readFn().saveFn()).toBe(true);
		});
		expect(state.saveConfig).toHaveBeenCalledOnce();
		expect(state.saveConfig.mock.calls[0]?.[0].config.meta.title).toBe("Original");
		expect(readFn().value.title).toBe("Original");
		expect(readFn().dirty).toBe(false);
		expect(state.unsavedSession?.isDirtyFn()).toBe(false);
		state.project = {
			...original,
			revision: original.revision + 1,
		};
		await act(async () => renderFn());
		expect(readFn().dirty).toBe(false);
		expect(state.unsavedSession?.isDirtyFn()).toBe(false);
		expect(state.saveConfig).toHaveBeenCalledOnce();
	});

	it("pins a direct startup edit before a same-turn canonical publication and confirms its original token", async () => {
		const original = {
			...boardSpaceProject,
			revision: 1,
		};
		state.project = original;
		let session: ReturnType<typeof useProjectFormSession> | undefined;
		const Probe = () => {
			session = useProjectFormSession();
			return <ProjectBoardSection initialSpace={U.second} />;
		};
		state.section = <Probe />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = () => root.render(createElement(StudioProjectForm));
		const readSessionFn = () => {
			if (session === undefined) throw new Error("Missing Board form session.");
			return session;
		};
		await act(async () => renderFn());
		const initialRoot = readSessionFn().rootRef;
		await act(async () => {
			readSessionFn().updateFn((current) => ({
				...current,
				start: {
					...current.start,
					currentSpaceUid: U.second,
				},
			}));
			state.project = {
				...original,
				revision: 2,
				config: prepareGameConfigFn({
					...serializeGameConfigFn(original.config),
					meta: {
						...original.config.meta,
						defaultSpaceSize: {
							width: 31,
							height: 31,
						},
					},
				}),
			};
			renderFn();
		});
		expect(readSessionFn().rootRef).toBe(initialRoot);
		expect(readSessionFn().value.start.currentSpaceUid).toBe(U.second);
		state.saveConfig.mockImplementation(async ({ config }) => {
			state.project = {
				...state.project!,
				revision: 3,
				config: prepareGameConfigFn(config),
			};
			renderFn();
			return config;
		});
		let saving: Promise<boolean> | undefined;
		await act(async () => {
			saving = readSessionFn().saveFn();
		});
		expect(readSessionFn().confirmation).toBeDefined();
		expect(state.saveConfig).not.toHaveBeenCalled();
		await act(async () => {
			readSessionFn().confirmation?.saveFn();
			await expect(saving).resolves.toBe(true);
		});
		expect(state.saveConfig).toHaveBeenCalledOnce();
		expect(state.saveConfig.mock.calls[0]?.[0]).toMatchObject({
			expectedRevision: 2,
			config: {
				meta: {
					defaultSpaceSize: {
						width: 31,
						height: 31,
					},
				},
			},
		});
		expect(state.saveConfig.mock.calls[0]?.[0].config.start.currentSpaceUid).toBe(U.second);
	});
});
