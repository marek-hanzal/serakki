// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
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
vi.mock("~/authoring-shell/ui/StudioPageHelp", () => ({
	StudioPageHelp: () => null,
}));

// Local draft/section wiring borrows open Shell admission; the actual-Shell suite owns command exclusion.
vi.mock("~/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

vi.mock("@effect/atom-react", () => ({
	scheduleTask: vi.fn(),
	useAtomSet: () => state.saveConfig,
	useAtomValue: () => undefined,
}));

vi.mock("~/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: (session: typeof state.unsavedSession) => {
		state.unsavedSession = session;
	},
}));
vi.mock("~/authoring-session/ui/useStudioUnsavedChangesOwner", () => ({
	useStudioUnsavedChangesOwner: () => ({
		requestLeaveFn: async () => {
			const allowed = await state.requestLeave();
			if (allowed && state.unsavedSession?.isDirtyFn()) state.unsavedSession.discardFn();
			return allowed;
		},
	}),
}));

// This suite owns native draft retention and Project target wiring; real Shell races have a routed suite.
vi.mock("~/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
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

vi.mock("~/authoring-shell/ui/StudioHistoryBackButton", () => ({
	StudioHistoryBackButton: () => createElement("span"),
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

// This suite proves retained Project drafts; the shared searchable selector owns its own interaction.
vi.mock("~/space-authoring/ui/SpaceSelector", () => ({
	SpaceSelector: ({
		spaces,
		value,
		onChangeFn,
		label = "Space",
	}: {
		readonly spaces: readonly {
			readonly uid: string;
			readonly title: string;
		}[];
		readonly value: string;
		readonly onChangeFn: (uid: string) => void;
		readonly label?: string;
	}) =>
		createElement(
			"select",
			{
				"data-label": label,
				value,
				onChange: (event: {
					target: {
						value: string;
					};
				}) => onChangeFn(event.target.value),
			},
			spaces.map((space) =>
				createElement(
					"option",
					{
						key: space.uid,
						value: space.uid,
					},
					space.title,
				),
			),
		),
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

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => state.project,
}));
vi.mock("~/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(state.project),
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

vi.mock("~/authoring-form/ui/StudioItemAutocompleteField", () => ({
	StudioItemAutocompleteField: ({ label }: { readonly label: string }) =>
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
				"data-ui": "StudioBoardGrid",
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

import { StudioProjectIdProjectFormView } from "~/studio-entry/ui/StudioProjectIdProjectFormView";
import { ProjectGeneralSection } from "~/project-authoring/ui/ProjectGeneralSection";
import { ProjectBoardSection } from "~/project-authoring/ui/ProjectBoardSection";

import { ProjectImagesSection } from "~/project-authoring/ui/ProjectImagesSection";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { useProjectFormController } from "~/project-authoring/ui/useProjectFormController";

import { boardSpaceProject } from "~test/project-authoring/support/BoardSpaceProject";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const StudioProjectForm = StudioProjectIdProjectFormView.component;
if (StudioProjectForm === undefined)
	throw new Error("Studio project form route component is missing.");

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
			root.render(<>{createElement(StudioProjectForm)}</>);
		});
		expect(session?.form.state.values.avatars["avatar-03"]).toBe("avatar-three");
		expect(session?.form.state.values.avatars["avatar-01"]).toBe("");
		const selectSlotFn = async (slot: string) => {
			const button = container.querySelector<HTMLButtonElement>(
				`[data-ui="StudioProjectAvatarSelect"][data-avatar-slot="${slot}"]`,
			);
			if (button === null) throw new Error(`Missing ${slot} box.`);
			await act(async () => button.click());
		};
		await selectSlotFn("avatar-03");
		expect(document.querySelector('[data-ui="StudioProjectAvatarPicker"]')).not.toBeNull();
		const newImage = document.querySelector<HTMLButtonElement>(
			'[data-ui="ItemSpotlightOption"][data-item-uid="avatar-four"]',
		);
		if (newImage === null) throw new Error("Missing Image picker option.");
		await act(async () => newImage.click());
		expect(document.querySelector('[data-ui="StudioProjectAvatarPicker"]')).toBeNull();
		expect(session?.form.state.values.avatars["avatar-03"]).toBe("avatar-four");

		expect(session?.form.state.values.avatars["avatar-01"]).toBe("");
		await act(async () => {
			await session?.saveFn();
		});
		expect(state.saveConfig).toHaveBeenCalledOnce();
		expect(state.saveConfig.mock.calls[0]?.[0].config.resources).toEqual({
			hero: "hero",
			"avatar-03": "avatar-four",
		});
	});

	it("retains a named Space draft across selection changes and saves it with the project", async () => {
		state.project = {
			...boardSpaceProject,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(boardSpaceProject.config),
				start: {
					...boardSpaceProject.config.start,
					initialSpaceUids: [
						"first",
						"second",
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
		await act(async () => root.render(createElement(StudioProjectForm)));
		const spaceInput = container.querySelector<HTMLSelectElement>('select[data-label="Space"]');
		if (spaceInput === null) throw new Error("Missing named Space selector.");
		const selectSpaceFn = async (uid: string) =>
			act(async () => {
				spaceInput.value = uid;
				spaceInput.dispatchEvent(
					new Event("change", {
						bubbles: true,
					}),
				);
			});
		expect(spaceInput.value).toBe("first");
		const readGridCells = () =>
			container.querySelector<HTMLElement>('[data-ui="StudioBoardGrid"]')?.dataset.cells;
		expect(readGridCells()).toBe("water:0:0");
		await selectSpaceFn("second");
		expect(readGridCells()).toBe("water:1:1");

		const gridButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioBoardGrid"]',
		);
		if (gridButton === null) throw new Error("Missing test grid action.");
		await act(async () => gridButton.click());
		expect(readGridCells()).toBe("water:0:1");
		await selectSpaceFn("first");
		await selectSpaceFn("second");
		expect(readGridCells()).toBe("water:0:1");

		await saveFocusedFormFn();
		expect(state.saveConfig).toHaveBeenCalledOnce();
		const saved = state.saveConfig.mock.calls[0]![0].config;
		expect(saved.start.time).toBe(360);
		expect(
			saved.spaces?.find((entry: { uid: string }) => entry.uid === "second")?.board,
		).toEqual([
			{
				itemUid: "water",
				x: 0,
				y: 1,
			},
		]);
		expect(saved.start.initialSpaceUids.filter((uid: string) => uid === "second")).toHaveLength(
			1,
		);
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
		const renderFn = () => root.render(<Probe />);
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
			return <ProjectBoardSection initialSpace="second" />;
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
			readSessionFn().form.state.values.spaces.find(({ uid }) => uid === "second")?.board[0]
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
			state.saveConfig.mock.calls[0]?.[0].config.spaces?.find(({ uid }) => uid === "second")
				?.board[0]?.x,
		).toBe(0);
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
