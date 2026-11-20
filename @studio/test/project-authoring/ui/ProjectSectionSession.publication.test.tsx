// @vitest-environment jsdom
import { roots, state, StudioProjectForm } from "./ProjectSectionSession.test/fixture";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ProjectBoardSection } from "~studio/project-authoring/ui/ProjectBoardSection";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";
import { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

describe("project section form session", () => {
	it("settles an unchanged normalized save before its awaited terminal callback and stays pristine on publication", async () => {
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
		let releaseTerminalFn = () => {};
		const terminalGate = new Promise<void>((resolveFn) => {
			releaseTerminalFn = resolveFn;
		});
		const onSavedFn = vi.fn(async () => {
			await terminalGate;
		});
		let controller: useProjectFormController.Output | undefined;
		const Probe = () => {
			controller = useProjectFormController({
				canActFn: () => true,
				onInvalidDestinationFn: () => undefined,
				onSavedFn,
			});
			return null;
		};
		const root = createRoot(document.createElement("div"));
		roots.push(root);
		const renderFn = () =>
			root.render(
				<StudioEntryProvider value="/studio/$projectId">
					<Probe />
				</StudioEntryProvider>,
			);
		const readFn = () => {
			if (controller === undefined) throw new Error("Missing normalized save controller.");
			return controller;
		};
		try {
			await act(async () => renderFn());
			const form = readFn().form;
			await act(async () => form.setFieldValue("title", " Original "));
			expect(readFn().isDirty).toBe(true);
			let saving: Promise<boolean> | undefined;
			await act(async () => {
				saving = readFn().saveFn();
			});
			expect(onSavedFn).toHaveBeenCalledOnce();
			expect(state.saveConfig).toHaveBeenCalledOnce();
			expect(state.saveConfig.mock.calls[0]?.[0].config.meta.title).toBe("Original");
			expect(readFn().form).toBe(form);
			expect(form.state.values.title).toBe("Original");
			expect(readFn().isDirty).toBe(false);
			expect(state.unsavedSession?.isDirtyFn()).toBe(false);
			state.project = {
				...original,
				revision: original.revision + 1,
			};
			await act(async () => renderFn());
			expect(readFn().isDirty).toBe(false);
			expect(state.unsavedSession?.isDirtyFn()).toBe(false);
			await act(async () => {
				releaseTerminalFn();
				await expect(saving).resolves.toBe(true);
			});
			expect(state.saveConfig).toHaveBeenCalledOnce();
		} finally {
			releaseTerminalFn();
		}
	});

	it("pins a direct Board edit before a same-turn canonical publication and confirms its original token", async () => {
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
		const renderFn = () =>
			root.render(
				createElement(
					StudioEntryProvider,
					{
						value: "/studio/$projectId",
					},
					createElement(StudioProjectForm),
				),
			);
		const readSessionFn = () => {
			if (session === undefined) throw new Error("Missing Board form session.");
			return session;
		};
		await act(async () => renderFn());
		const initialForm = readSessionFn().form;
		const edit = container.querySelector<HTMLButtonElement>('[data-ui="StudioBoardGrid"]');
		if (edit === null) throw new Error("Missing Board edit.");
		await act(async () => {
			edit.click();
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
		expect(readSessionFn().form).toBe(initialForm);
		expect(
			readSessionFn().form.state.values.spaces.find(({ uid }) => uid === U.second)?.board[0]
				?.x,
		).toBe(0);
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
		expect(
			state.saveConfig.mock.calls[0]?.[0].config.spaces?.find(({ uid }) => uid === U.second)
				?.board[0]?.x,
		).toBe(0);
	});
});
