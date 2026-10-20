// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import { act, createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from "vitest";

type MockButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
	readonly cursorIntent?: string;
};

// Routed help has its own real-Router lifecycle proof; this fixture owns the domain state.
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));

// Local draft/section wiring borrows open Shell admission; the actual-Shell suite owns command exclusion.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

vi.mock("@effect/atom-react", () => ({
	scheduleTask: vi.fn(),
	useAtomSet: () => state.saveConfig,
	useAtomValue: () => undefined,
}));

vi.mock("~/authoring-session/ui/useEditorUnsavedChangesRegistration", () => ({
	useEditorUnsavedChangesRegistration: (session: typeof state.unsavedSession) => {
		state.unsavedSession = session;
	},
}));
vi.mock("~/authoring-session/ui/useEditorUnsavedChangesOwner", () => ({
	useEditorUnsavedChangesOwner: () => ({
		requestLeaveFn: async () => {
			const allowed = await state.requestLeave();
			if (allowed && state.unsavedSession?.isDirtyFn()) state.unsavedSession.discardFn();
			return allowed;
		},
	}),
}));

// This suite owns native draft retention and Project target wiring; real Shell races have a routed suite.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: (target: object, replace = false) =>
			state.navigate({
				...target,
				...(replace
					? {
							replace: true,
						}
					: {}),
			}),
		discardFn: async (target: object) => {
			const allowed = await state.requestLeave();
			if (!allowed) return;
			if (state.unsavedSession?.isDirtyFn()) state.unsavedSession.discardFn();
			await state.navigate({
				...target,
				replace: true,
			});
		},
	}),
}));

vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => createElement("span"),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => {
	const original = await importOriginal<typeof import("@tanstack/react-router")>();
	return {
		...original,
		Outlet: () => state.section,
		useNavigate: () => state.navigate,
		useRouter: () => sectionRouter,
		useParams: () => ({
			sectionId: state.sectionId,
		}),
	};
});

vi.mock("~/ui/ui/LinkButton", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/ui/ui/LinkButton")>()),
}));
vi.mock("~/ui/ui/LinkButtonLink", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/ui/ui/LinkButtonLink")>()),
	LinkButtonLink: ({ children }: { readonly children?: ReactNode }) =>
		createElement("a", null, children),
}));

vi.mock("~/ui/ui/Button", () => ({
	Button: ({
		children,
		cursorIntent: _cursorIntent,
		type = "button",
		...props
	}: MockButtonProps) =>
		createElement(
			"button",
			{
				...props,
				type,
			},
			children,
		),
}));
vi.mock("~/ui/ui/PrimaryButton", () => ({
	PrimaryButton: ({
		children,
		cursorIntent: _cursorIntent,
		type = "button",
		...props
	}: MockButtonProps) =>
		createElement(
			"button",
			{
				...props,
				type,
			},
			children,
		),
}));

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	let section: ReactNode;
	let unsavedSession:
		| {
				readonly saveFn: () => Promise<boolean>;
				readonly discardFn: () => void;
				readonly isDirtyFn: () => boolean;
		  }
		| undefined;
	return {
		navigate: vi.fn().mockResolvedValue(undefined),
		project,
		requestLeave: vi.fn().mockResolvedValue(true),
		saveConfig: vi.fn(
			async ({
				config,
			}: {
				readonly config: GameConfigSchema.Type;
				readonly expectedRevision: number;
			}) => config,
		),
		section,
		sectionId: "general",
		unsavedSession,
	};
});

interface TestStartGridCell {
	readonly itemUid: string;
	readonly x: number;
	readonly y: number;
}

const sectionRouter = {
	buildLocation: (options: object) => options,
	state: {
		location: {},
	},
	matchRoutes: () => [
		{
			routeId: "/desktop/studio/$projectId/project/form",
			params: {
				projectId: state.project?.projectId,
			},
			search: {},
		},
	],
};

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () => useTestEditorProjectSearch(state.project),
}));

vi.mock("~/ui/fx/readSettledAsyncResultErrorFx", () => ({
	readSettledAsyncResultErrorFx: () => Effect.succeed(undefined),
}));

vi.mock("~/project-authoring/fx/readProjectFx", () => ({
	readProjectFx: () => Effect.succeed(state.project),
}));

vi.mock("~/authoring-form/ui/ResourceAutocompleteField", () => ({
	ResourceAutocompleteField: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));

vi.mock("~/authoring-form/ui/EditorItemAutocompleteField", () => ({
	EditorItemAutocompleteField: ({ label }: { readonly label: string }) =>
		createElement("span", null, label),
}));

vi.mock("~/board-authoring/ui/BoardGrid", () => ({
	BoardGrid: ({
		cells,
		invalidCells = [],
		onCellsChangeFn,
		width,
	}: {
		readonly cells: ReadonlyArray<TestStartGridCell>;
		readonly invalidCells?: ReadonlyArray<{
			readonly x: number;
			readonly y: number;
		}>;
		readonly onCellsChangeFn: (cells: ReadonlyArray<TestStartGridCell>) => void;
		readonly width: number;
	}) =>
		createElement(
			"button",
			{
				"data-cells": cells.map(({ itemUid, x, y }) => `${itemUid}:${x}:${y}`).join("|"),
				"data-invalid-cells": invalidCells.map(({ x, y }) => `${x}:${y}`).join("|"),
				"data-ui": "EditorBoardGrid",
				"data-width": width,
				onClick: () =>
					onCellsChangeFn(
						cells.map((cell) => ({
							...cell,
							x: 0,
						})),
					),
				type: "button",
			},
			"Edit selected space",
		),
}));

import { StudioProjectIdProjectFormView } from "~/editor-entry/ui/StudioProjectIdProjectFormView";
import { ProjectBoardSection } from "~/project-authoring/ui/ProjectBoardSection";
import { ProjectGeneralSection } from "~/project-authoring/ui/ProjectGeneralSection";
import { ProjectImagesSection } from "~/project-authoring/ui/ProjectImagesSection";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const EditorProjectForm = StudioProjectIdProjectFormView.component;
if (EditorProjectForm === undefined)
	throw new Error("Editor project form route component is missing.");

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	state.navigate.mockClear();
	state.requestLeave.mockReset().mockResolvedValue(true);
	state.saveConfig.mockReset().mockImplementation(async ({ config }) => config);
	state.sectionId = "general";
	state.unsavedSession = undefined;
});

const changeInput = async (input: HTMLInputElement, value: string) => {
	const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (valueSetter === undefined) throw new Error("Expected native input value setter.");
	await act(async () => {
		valueSetter.call(input, value);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

describe("project section form session", () => {
	it("locks project editing until the pending snapshot is saved", async () => {
		state.project = boardSpaceProject;
		state.section = <ProjectGeneralSection />;
		state.navigate.mockImplementationOnce(() => new Promise<void>(() => undefined));
		let completeSave!: () => void;
		state.saveConfig.mockImplementationOnce(
			({ config }) =>
				new Promise<GameConfigSchema.Type>((resolve) => {
					completeSave = () => resolve(config);
				}),
		);
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () =>
			root.render(
				<TranslationTestProvider>
					{createElement(TranslationTestProvider, null, createElement(EditorProjectForm))}
				</TranslationTestProvider>,
			),
		);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing project title input.");
		await changeInput(title, "Pending project title");
		const save = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Save");
		await act(async () => save?.click());
		expect(state.saveConfig).toHaveBeenCalledOnce();
		expect(title.matches(":disabled")).toBe(true);
		expect(state.navigate).not.toHaveBeenCalled();
		state.project = {
			...boardSpaceProject,
			config: prepareGameConfigFn(state.saveConfig.mock.calls[0]?.[0].config),
			revision: boardSpaceProject.revision + 1,
		};
		await act(async () =>
			root.render(
				<TranslationTestProvider>
					{createElement(TranslationTestProvider, null, createElement(EditorProjectForm))}
				</TranslationTestProvider>,
			),
		);
		await act(async () => completeSave());
		expect(title.value).toBe("Pending project title");
		expect(title.matches(":disabled")).toBe(false);
		expect(state.navigate).toHaveBeenCalledOnce();
	});

	it("preserves one local project draft while routed section content changes", async () => {
		state.project = {
			projectId: "project",
			title: editorTestPayload.config.meta.title,
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 2,
			revision: 0,
			config: prepareGameConfigFn(editorTestPayload.config),
			resources: editorTestResources,
		} satisfies ProjectPayloadSchema.Type;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderSection = async (section: ReactNode) => {
			state.section = section;
			await act(async () => {
				root.render(
					createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
				);
			});
		};

		await renderSection(<ProjectGeneralSection />);
		const navigation = container.querySelector('[data-ui="EditorSectionNavigation"]');
		expect(container.querySelector('[data-ui="EditorCompatibilityNotice"]')).toBeNull();
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing project title input.");
		await changeInput(title, "Changed project");
		await act(async () =>
			document.body.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "b",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(state.navigate).toHaveBeenLastCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./project/form/$sectionId",
			params: {
				projectId: "project",
				sectionId: "board",
			},
		});
		expect(state.saveConfig).not.toHaveBeenCalled();
		expect(state.requestLeave).not.toHaveBeenCalled();
		expect(container.querySelector('[data-ui="EditorCompatibilityNotice"]')).toBeNull();
		await renderSection(<div data-ui="BoardSection">Board</div>);
		await renderSection(<ProjectGeneralSection />);

		expect(container.querySelector('[data-ui="EditorSectionNavigation"]')).toBe(navigation);
		expect(container.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe(
			"Changed project",
		);
	});

	it("submits one complete config without renumbering sparse avatar roles or start stacks", async () => {
		const project = {
			...boardSpaceProject,
			resources: [
				...boardSpaceProject.resources,
				{
					uid: "avatar-three",
					title: "avatar-three",
					type: "image",
					size: 1,
					version: "1",
				},
			],
			config: prepareGameConfigFn({
				...serializeGameConfigFn(boardSpaceProject.config),
				meta: {
					...boardSpaceProject.config.meta,
				},
				resources: {
					hero: "hero",
					"avatar-03": "avatar-three",
				},
				start: {
					...boardSpaceProject.config.start,
				},
			}),
		} satisfies ProjectPayloadSchema.Type;
		state.project = project;
		state.section = <ProjectGeneralSection />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			);
		});

		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		const form = container.querySelector("form");
		if (title === null || form === null) throw new Error("Missing project form controls.");
		await changeInput(title, "Updated project");
		await act(async () => {
			form.dispatchEvent(
				new SubmitEvent("submit", {
					bubbles: true,
					cancelable: true,
				}),
			);
			await Promise.resolve();
		});

		expect(state.saveConfig).toHaveBeenCalledTimes(1);
		const [{ config, expectedRevision }] = state.saveConfig.mock.calls[0] ?? [];
		expect(expectedRevision).toBe(project.revision);
		expect(config.meta).toEqual({
			...project.config.meta,
			title: "Updated project",
		});
		expect(config.items).toEqual(Object.fromEntries(project.config.itemById));
		expect(config.resources).toEqual({
			hero: "hero",
			"avatar-03": "avatar-three",
		});
		expect(config.start).toEqual(project.config.start);
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./project/detail/$sectionId",
			params: {
				projectId: project.projectId,
				sectionId: "general",
			},
			replace: true,
		});
	});

	it("edits one of eight named avatars through Spotlight without shifting other roles", async () => {
		const project = {
			...boardSpaceProject,
			resources: [
				...boardSpaceProject.resources,
				{
					uid: "avatar-three",
					title: "Avatar three",
					type: "image",
					size: 1,
					version: "1",
				},
				{
					uid: "avatar-four",
					title: "Avatar four",
					type: "image",
					size: 1,
					version: "1",
				},
			],
			config: prepareGameConfigFn({
				...serializeGameConfigFn(boardSpaceProject.config),
				resources: {
					hero: "hero",
					"avatar-03": "avatar-three",
				},
			}),
		} satisfies ProjectPayloadSchema.Type;
		state.project = project;
		state.sectionId = "images";
		let session: ReturnType<typeof useProjectFormSession> | undefined;
		const Probe = () => {
			session = useProjectFormSession();
			return null;
		};
		state.section = (
			<>
				<ProjectImagesSection />
				<Probe />
			</>
		);
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				<TranslationTestProvider>
					{createElement(EditorProjectForm)}
				</TranslationTestProvider>,
			);
		});
		expect(session?.form.state.values.avatars["avatar-03"]).toBe("avatar-three");
		expect(session?.form.state.values.avatars["avatar-01"]).toBe("");
		const selectSlotFn = async (slot: string) => {
			const button = container.querySelector<HTMLButtonElement>(
				`[data-ui="EditorProjectAvatarSelect"][data-avatar-slot="${slot}"]`,
			);
			if (button === null) throw new Error(`Missing ${slot} box.`);
			await act(async () => button.click());
		};
		await selectSlotFn("avatar-03");
		expect(container.querySelector('[data-ui="EditorProjectAvatarPicker"]')).not.toBeNull();
		const newImage = container.querySelector<HTMLButtonElement>(
			'[data-ui="ItemSpotlightOption"][data-item-uid="avatar-four"]',
		);
		if (newImage === null) throw new Error("Missing Image picker option.");
		await act(async () => newImage.click());
		expect(container.querySelector('[data-ui="EditorProjectAvatarPicker"]')).toBeNull();
		expect(session?.form.state.values.avatars["avatar-03"]).toBe("avatar-four");

		await selectSlotFn("avatar-01");
		const backdrop = container.querySelector('[data-ui="EditorProjectAvatarPickerBackdrop"]');
		if (backdrop === null) throw new Error("Missing Image picker backdrop.");
		await act(async () =>
			backdrop.dispatchEvent(
				new Event("pointerdown", {
					bubbles: true,
				}),
			),
		);
		expect(container.querySelector('[data-ui="EditorProjectAvatarPicker"]')).toBeNull();
		expect(session?.form.state.values.avatars["avatar-01"]).toBe("");

		await selectSlotFn("avatar-01");
		const heroOption = container.querySelector<HTMLButtonElement>(
			'[data-ui="ItemSpotlightOption"][data-item-uid="hero"]',
		);
		if (heroOption === null) throw new Error("Missing Hero Image option.");
		await act(async () => heroOption.click());
		expect(session?.form.state.values.avatars["avatar-01"]).toBe("hero");
		const clear = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorProjectAvatarClear"][data-avatar-slot="avatar-01"]',
		);
		if (clear === null) throw new Error("Missing Clear avatar action.");
		await act(async () => clear.click());
		expect(session?.form.state.values.avatars["avatar-01"]).toBe("");
		expect(session?.form.state.values.avatars["avatar-03"]).toBe("avatar-four");
		await act(async () => {
			await session?.saveFn();
		});
		expect(state.saveConfig).toHaveBeenCalledOnce();
		expect(state.saveConfig.mock.calls[0]?.[0].config.resources).toEqual({
			hero: "hero",
			"avatar-03": "avatar-four",
		});
	});

	it("revalidates published resource changes through the live form errors without replacing its local draft", async () => {
		const project = boardSpaceProject;
		state.project = project;
		let session: ReturnType<typeof useProjectFormSession> | undefined;
		const Probe = () => {
			session = useProjectFormSession();
			return <ProjectGeneralSection />;
		};
		state.section = <Probe />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = async () => {
			await act(async () =>
				root.render(
					createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
				),
			);
		};
		const readSessionFn = () => {
			if (session === undefined) throw new Error("Missing project form session.");
			return session;
		};
		await renderFn();
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing project title input.");
		await changeInput(title, "");
		expect(readSessionFn().validationIssues).toEqual([]);
		await act(async () => readSessionFn().saveFn());
		expect(readSessionFn().validationIssues[0]?.path).toEqual([
			"title",
		]);
		await changeInput(title, "Unsaved project title");
		expect(readSessionFn().validationIssues).toEqual([]);
		state.project = {
			...project,
			resources: project.resources.filter(({ uid }) => uid !== project.config.resources.hero),
		};
		await renderFn();
		expect(readSessionFn().form.state.isValid).toBe(false);
		expect(readSessionFn().validationIssues).toContainEqual(
			expect.objectContaining({
				path: [
					"hero",
				],
			}),
		);
		expect(title.value).toBe("Unsaved project title");
		expect(state.saveConfig).not.toHaveBeenCalled();
		state.project = project;
		await renderFn();
		expect(readSessionFn().form.state.isValid).toBe(true);
		expect(readSessionFn().validationIssues).toEqual([]);
		expect(title.value).toBe("Unsaved project title");
	});

	it("opens the exact invalid avatar in Images after cross-section validation", async () => {
		const project = {
			...boardSpaceProject,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(boardSpaceProject.config),
				resources: {
					hero: "hero",
					"avatar-01": "hero",
					"avatar-02": "hero",
				},
			}),
		} satisfies ProjectPayloadSchema.Type;
		state.project = project;
		state.section = <ProjectGeneralSection />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			),
		);

		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing project title input.");
		await changeInput(title, "Project with duplicate avatar");
		const saveButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent?.trim() === "Save");
		if (saveButton === undefined) throw new Error("Missing project Save action.");
		await act(async () => {
			saveButton.click();
			await Promise.resolve();
		});

		expect(state.saveConfig).not.toHaveBeenCalled();
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./project/form/$sectionId",
			params: {
				projectId: project.projectId,
				sectionId: "images",
			},
			search: {
				avatar: 1,
			},
		});
	});

	it("keeps unsaved-leave Save persistence-only", async () => {
		state.project = boardSpaceProject;
		state.section = <ProjectGeneralSection />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			),
		);

		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null || state.unsavedSession === undefined)
			throw new Error("Missing project form session.");
		await changeInput(title, "Saved without navigation");
		await act(async () => {
			await state.unsavedSession?.saveFn();
		});

		expect(state.saveConfig).toHaveBeenCalledOnce();
		expect(state.navigate).not.toHaveBeenCalled();
	});

	it("discards the local project draft and returns to detail without saving", async () => {
		state.project = boardSpaceProject;
		state.section = <ProjectGeneralSection />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			),
		);

		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing project title input.");
		await changeInput(title, "Discarded project title");
		const discardButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Discard");
		if (discardButton === undefined) throw new Error("Missing project Discard action.");
		await act(async () => {
			discardButton.click();
			await Promise.resolve();
		});

		expect(title.value).toBe(boardSpaceProject.config.meta.title);
		expect(state.saveConfig).not.toHaveBeenCalled();
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./project/detail/$sectionId",
			params: {
				projectId: boardSpaceProject.projectId,
				sectionId: "general",
			},
			replace: true,
		});
	});

	it("keeps a dirty project form mounted when Discard is canceled", async () => {
		state.project = boardSpaceProject;
		state.section = <ProjectGeneralSection />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			),
		);
		const title = container.querySelector<HTMLInputElement>('input[name="title"]');
		if (title === null) throw new Error("Missing project title input.");
		await changeInput(title, "Keep this project title");
		state.requestLeave.mockResolvedValueOnce(false);

		await act(async () => {
			[
				...container.querySelectorAll("button"),
			]
				.find((button) => button.textContent === "Discard")
				?.click();
			await Promise.resolve();
		});

		expect(state.requestLeave).toHaveBeenCalledWith();
		expect(title.value).toBe("Keep this project title");
		expect(state.navigate).not.toHaveBeenCalled();
	});

	it("edits one shared template through multiple spaces and saves it with the project", async () => {
		state.project = {
			...boardSpaceProject,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(boardSpaceProject.config),
				start: {
					...boardSpaceProject.config.start,
					spaces: [
						...boardSpaceProject.config.start.spaces,
						{
							space: 2,
							templateUid: "second",
						},
					],
				},
			}),
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		state.section = <ProjectBoardSection />;
		await act(async () => {
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			);
		});

		const spaceInput = container.querySelector<HTMLInputElement>(
			'input[type="number"][min="0"]',
		);
		const readGridCells = () =>
			container.querySelector<HTMLElement>('[data-ui="EditorBoardGrid"]')?.dataset.cells;
		if (spaceInput === null) throw new Error("Missing initial Board space selector.");

		expect(spaceInput.value).toBe("0");
		expect(readGridCells()).toBe("water:0:0");
		await changeInput(spaceInput, "1");
		expect(readGridCells()).toBe("water:1:1");

		const gridButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorBoardGrid"]',
		);
		if (gridButton === null) throw new Error("Missing test grid action.");
		await act(async () => gridButton.click());
		expect(readGridCells()).toBe("water:0:1");
		await changeInput(spaceInput, "2");
		expect(readGridCells()).toBe("water:0:1");

		await changeInput(spaceInput, "0");
		expect(readGridCells()).toBe("water:0:0");
		await changeInput(spaceInput, "1");
		expect(readGridCells()).toBe("water:0:1");

		state.section = <ProjectGeneralSection />;
		await act(async () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			),
		);
		state.section = <ProjectBoardSection />;
		await act(async () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			),
		);
		expect(
			container.querySelector<HTMLInputElement>('input[type="number"][min="0"]')?.value,
		).toBe("0");
		expect(readGridCells()).toBe("water:0:0");
		await act(async () => {
			container.querySelector("form")!.dispatchEvent(
				new SubmitEvent("submit", {
					bubbles: true,
					cancelable: true,
				}),
			);
		});
		expect(state.saveConfig).toHaveBeenCalledOnce();
		const saved = state.saveConfig.mock.calls[0]![0].config;
		expect(
			saved.templates?.find((entry: { uid: string }) => entry.uid === "second")?.board,
		).toEqual([
			{
				itemUid: "water",
				x: 0,
				y: 1,
			},
		]);
		expect(
			saved.start.spaces.filter(
				(entry: { templateUid: string }) => entry.templateUid === "second",
			),
		).toHaveLength(2);
	});

	it("retires a captured source across committed project changes without resurrecting an earlier draft", async () => {
		const original = {
			...boardSpaceProject,
			revision: 1,
		};
		state.project = original;
		let controller: useProjectFormController.Output | undefined;
		const Probe = () => {
			controller = useProjectFormController({
				canActFn: () => true,
				onInvalidDestinationFn: () => undefined,
			});
			return null;
		};
		const root = createRoot(document.createElement("div"));
		roots.push(root);
		const renderFn = () =>
			root.render(
				<TranslationTestProvider>
					<Probe />
				</TranslationTestProvider>,
			);
		const readFn = () => {
			if (controller === undefined) throw new Error("Missing current project controller.");
			return controller;
		};
		await act(async () => renderFn());
		await act(async () => readFn().form.setFieldValue("title", "Retired first draft"));
		const retiredSaveFn = readFn().saveFn;
		const retiredDiscardFn = readFn().discardFn;
		const successor = {
			...original,
			projectId: "successor",
			config: prepareGameConfigFn({
				...serializeGameConfigFn(original.config),
				meta: {
					...original.config.meta,
					id: "successor",
					title: "Successor title",
				},
			}),
		};
		state.project = successor;
		await act(async () => renderFn());
		expect(readFn().form.state.values.title).toBe("Successor title");
		expect(readFn().isDirty).toBe(false);
		await act(async () => readFn().form.setFieldValue("title", "Successor draft"));
		state.project = {
			...successor,
			revision: 2,
			config: {
				...successor.config,
				meta: {
					...successor.config.meta,
					title: "Published successor",
				},
			},
		};
		await act(async () => renderFn());
		expect(readFn().form.state.values.title).toBe("Successor draft");
		await act(async () => {
			await expect(retiredSaveFn()).resolves.toBe(false);
			retiredDiscardFn();
		});
		expect(readFn().form.state.values.title).toBe("Successor draft");
		expect(state.saveConfig).not.toHaveBeenCalled();
		state.project = {
			...original,
			revision: 2,
			config: {
				...original.config,
				meta: {
					...original.config.meta,
					title: "Current original",
				},
			},
		};
		await act(async () => renderFn());
		expect(readFn().form.state.values.title).toBe("Current original");
		expect(readFn().isDirty).toBe(false);
		await act(async () => readFn().form.setFieldValue("title", "Current first draft"));
		await act(async () => {
			await expect(retiredSaveFn()).resolves.toBe(false);
			retiredDiscardFn();
		});
		expect(readFn().form.state.values.title).toBe("Current first draft");
		expect(state.saveConfig).not.toHaveBeenCalled();
	});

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
				<TranslationTestProvider>
					<Probe />
				</TranslationTestProvider>,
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
			return <ProjectBoardSection initialSpace={1} />;
		};
		state.section = <Probe />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			);
		const readSessionFn = () => {
			if (session === undefined) throw new Error("Missing Board form session.");
			return session;
		};
		await act(async () => renderFn());
		const initialForm = readSessionFn().form;
		const edit = container.querySelector<HTMLButtonElement>('[data-ui="EditorBoardGrid"]');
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
						board: {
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
			readSessionFn().form.state.values.templates.find(({ uid }) => uid === "second")
				?.board[0]?.x,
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
					board: {
						width: 31,
						height: 31,
					},
				},
			},
		});
		expect(
			state.saveConfig.mock.calls[0]?.[0].config.templates?.find(
				({ uid }) => uid === "second",
			)?.board[0]?.x,
		).toBe(0);
	});

	it("releases a manually reverted draft into a same-revision canonical source before the next save", async () => {
		const original = {
			...boardSpaceProject,
			revision: 1,
		};
		state.project = original;
		let session: ReturnType<typeof useProjectFormSession> | undefined;
		const Probe = () => {
			session = useProjectFormSession();
			return <ProjectGeneralSection />;
		};
		state.section = <Probe />;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = () =>
			root.render(
				createElement(TranslationTestProvider, null, createElement(EditorProjectForm)),
			);
		const readSessionFn = () => {
			if (session === undefined) throw new Error("Missing pristine form session.");
			return session;
		};
		const readTitleFn = () => {
			const title = container.querySelector<HTMLInputElement>('input[name="title"]');
			if (title === null) throw new Error("Missing project title.");
			return title;
		};
		await act(async () => renderFn());
		const initialForm = readSessionFn().form;
		await changeInput(readTitleFn(), "Independent draft");
		const retiredSaveFn = readSessionFn().saveFn;
		const retiredDiscardFn = readSessionFn().discardFn;
		state.project = {
			...original,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(original.config),
				meta: {
					...original.config.meta,
					title: "Refreshed title",
					board: {
						width: 31,
						height: 31,
					},
				},
			}),
		};
		await act(async () => renderFn());
		expect(readTitleFn().value).toBe("Independent draft");
		await changeInput(readTitleFn(), original.config.meta.title);
		expect(readSessionFn().form).not.toBe(initialForm);
		expect(readTitleFn().value).toBe("Refreshed title");
		expect(readSessionFn().isDirty).toBe(false);
		expect(state.saveConfig).not.toHaveBeenCalled();
		await changeInput(readTitleFn(), "Latest draft");
		await act(async () => {
			await expect(retiredSaveFn()).resolves.toBe(false);
			retiredDiscardFn();
		});
		expect(readTitleFn().value).toBe("Latest draft");
		expect(state.saveConfig).not.toHaveBeenCalled();
		state.saveConfig.mockImplementation(async ({ config }) => {
			state.project = {
				...state.project!,
				revision: 2,
				config: prepareGameConfigFn(config),
			};
			renderFn();
			return config;
		});
		await act(async () => {
			await expect(readSessionFn().saveFn()).resolves.toBe(true);
		});
		expect(state.saveConfig).toHaveBeenCalledOnce();
		expect(state.saveConfig.mock.calls[0]?.[0]).toMatchObject({
			expectedRevision: 1,
			config: {
				meta: {
					title: "Latest draft",
					board: {
						width: 31,
						height: 31,
					},
				},
			},
		});
	});

	it.each([
		"edited",
		"blurred",
	] as const)(
		"saves a %s project session against the current source, requiring confirmation only for a stale draft",
		async (interaction) => {
			let project: ProjectPayloadSchema.Type = {
				...boardSpaceProject,
				revision: 1,
			};
			state.project = project;
			state.section = <ProjectGeneralSection />;
			const container = document.createElement("div");
			document.body.append(container);
			const root = createRoot(container);
			roots.push(root);
			const renderProject = async () => {
				await act(async () =>
					root.render(
						createElement(
							TranslationTestProvider,
							null,
							createElement(EditorProjectForm),
						),
					),
				);
			};
			const publishConfig = async (config: ProjectPayloadSchema.Type["config"]) => {
				project = {
					...project,
					revision: project.revision + 1,
					config,
				};
				state.project = project;
				await renderProject();
			};
			await renderProject();
			await publishConfig({
				...project.config,
				meta: {
					...project.config.meta,
					title: "First MCP title",
					board: {
						width: 30,
						height: 30,
					},
				},
			});
			const readTitleFn = () => {
				const title = container.querySelector<HTMLInputElement>('input[name="title"]');
				if (title === null) throw new Error("Missing project title input.");
				return title;
			};
			expect(readTitleFn().value).toBe("First MCP title");
			if (interaction === "edited") await changeInput(readTitleFn(), "Local project title");
			else
				await act(async () => {
					readTitleFn().focus();
					readTitleFn().blur();
				});
			await publishConfig({
				...project.config,
				meta: {
					...project.config.meta,
					board: {
						width: 31,
						height: 31,
					},
				},
			});
			if (interaction === "blurred") {
				expect(readTitleFn().value).toBe("First MCP title");
				await changeInput(readTitleFn(), "Local project title");
			}
			state.saveConfig.mockImplementation(async ({ config, expectedRevision }) => {
				if (expectedRevision !== project.revision) throw new Error("Stale draft");
				await publishConfig(prepareGameConfigFn(config));
				return config;
			});
			if (interaction === "edited") {
				let pendingSave: Promise<boolean> | undefined;
				await act(async () => {
					pendingSave = state.unsavedSession?.saveFn();
				});
				const dialog = container.querySelector('[data-ui="EditorDraftConflictDialog"]');
				if (dialog === null) throw new Error("Missing stale draft confirmation.");
				expect(state.saveConfig).not.toHaveBeenCalled();
				await act(async () => {
					const cancel = [
						...dialog.querySelectorAll("button"),
					].find((button) => button.textContent === "Cancel");
					if (cancel === undefined) throw new Error("Missing confirmation Cancel.");
					cancel.click();
					await expect(pendingSave).resolves.toBe(false);
				});
				expect(state.saveConfig).not.toHaveBeenCalled();
				expect(readTitleFn().value).toBe("Local project title");
				expect(state.unsavedSession?.isDirtyFn()).toBe(true);
				expect(container.querySelector('[data-ui="EditorDraftConflictDialog"]')).toBeNull();
				await act(async () => {
					pendingSave = state.unsavedSession?.saveFn();
				});
				await act(async () => {
					const save = [
						...container.querySelectorAll(
							'[data-ui="EditorDraftConflictDialog"] button',
						),
					].find((button) => button.textContent === "Save");
					if (!(save instanceof HTMLButtonElement))
						throw new Error("Missing confirmation Save.");
					save.click();
					await expect(pendingSave).resolves.toBe(true);
				});
			} else
				await act(async () => {
					await expect(state.unsavedSession?.saveFn()).resolves.toBe(true);
				});
			expect(state.saveConfig).toHaveBeenCalledOnce();
			expect(state.saveConfig).toHaveBeenLastCalledWith(
				expect.objectContaining({
					expectedRevision: 3,
					config: expect.objectContaining({
						meta: expect.objectContaining({
							board: {
								width: 31,
								height: 31,
							},
						}),
					}),
				}),
			);
			expect(readTitleFn().value).toBe("Local project title");
			await act(async () => state.unsavedSession?.discardFn());
			await changeInput(readTitleFn(), "Saved project title");
			await act(async () => {
				await state.unsavedSession?.saveFn();
			});
			expect(state.saveConfig).toHaveBeenLastCalledWith(
				expect.objectContaining({
					expectedRevision: 4,
					config: expect.objectContaining({
						meta: expect.objectContaining({
							board: {
								width: 31,
								height: 31,
							},
						}),
					}),
				}),
			);
			await changeInput(readTitleFn(), "Saved again");
			await act(async () => {
				await state.unsavedSession?.saveFn();
			});
			expect(state.saveConfig).toHaveBeenLastCalledWith(
				expect.objectContaining({
					expectedRevision: 5,
				}),
			);
		},
	);
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
