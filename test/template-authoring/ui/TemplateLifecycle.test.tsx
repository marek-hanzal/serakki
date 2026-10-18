import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProducerItem } from "~test/game-config-validation/support/gameValidationTestSource";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
// @vitest-environment jsdom
import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import type {
	EditorUnsavedChangesService,
	EditorUnsavedChangesSession,
} from "~/authoring-session/service/EditorUnsavedChanges";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";
import { act, createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
import { TemplateDetail } from "~/template-authoring/ui/TemplateDetail";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

const state = vi.hoisted(() => {
	const project: {
		current: ReturnType<typeof projectFn> | undefined;
	} = {
		current: undefined,
	};
	const unsaved: {
		current: EditorUnsavedChangesSession | undefined;
	} = {
		current: undefined,
	};
	let owner: EditorUnsavedChangesService | undefined;
	let page:
		| {
				discardFn: () => Promise<void>;
				saveFn: () => Promise<boolean>;
		  }
		| undefined;
	let changeWidth: ((value: number) => void) | undefined;
	let titleControl:
		| {
				readonly error?: string;
				readonly onChangeFn: (value: string) => void;
		  }
		| undefined;
	return {
		project,
		get owner() {
			if (!owner) throw new Error("Missing unsaved changes owner.");
			return owner;
		},
		set owner(value: EditorUnsavedChangesService) {
			owner = value;
		},
		get page() {
			if (!page) throw new Error("Missing form page.");
			return page;
		},
		set page(value: NonNullable<typeof page>) {
			page = value;
		},
		get changeWidth() {
			if (!changeWidth) throw new Error("Missing width control.");
			return changeWidth;
		},
		set changeWidth(value: (value: number) => void) {
			changeWidth = value;
		},
		get titleControl() {
			if (!titleControl) throw new Error("Missing title control.");
			return titleControl;
		},
		set titleControl(value: NonNullable<typeof titleControl>) {
			titleControl = value;
		},
		save: vi.fn<(input: saveProjectConfigFx.Props) => Promise<void>>(),
		unsaved,
		navigate: vi.fn().mockResolvedValue(undefined),
	};
});
vi.mock("~/authoring-shell/ui/EditorShell", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

vi.mock("~/ui/ui/LinkButton", () => ({
	LinkButton: (props: ButtonHTMLAttributes<HTMLButtonElement>) => createElement("button", props),
	LinkButtonLink: ({ children }: { children: ReactNode }) =>
		createElement("span", null, children),
}));
vi.mock("~/template-authoring/ui/TemplateSectionBar", () => ({
	TemplateSectionBar: ({ actions }: { actions?: ReactNode }) => actions,
}));

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project.current,
}));
vi.mock("~/authoring-session/ui/useEditorUnsavedChangesRegistration", () => ({
	useEditorUnsavedChangesOwner: () => state.owner,
	useEditorUnsavedChangesRegistration: (session: EditorUnsavedChangesSession | undefined) => {
		state.unsaved.current = session;
		if (session) state.owner.registerFn("template", session);
	},
}));
vi.mock("~/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (input: saveProjectConfigFx.Props) =>
		Effect.tryPromise({
			try: () => state.save(input),
			catch: (cause) => cause,
		}),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: () => "template:new",
		runPromiseExit: (
			effect: Effect.Effect<unknown, unknown, never>,
			options?: Effect.RunOptions,
		) =>
			Effect.runPromiseExit(
				Effect.provideService(effect, RuntimeIdentityFx, Effect.succeed("template:new")),
				options,
			),
	},
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useNavigate: () => state.navigate,
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (text: string) => text,
	}),
}));
vi.mock("~/board-authoring/ui/BoardGrid", () => ({
	BoardGrid: () => null,
}));
vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));
vi.mock("~/ui/ui/Button", () => ({
	Button: (props: ButtonHTMLAttributes<HTMLButtonElement>) => createElement("button", props),
	ButtonLink: ({ children, ...destination }: { children: ReactNode }) =>
		createElement(
			"a",
			{
				onClick: () => state.navigate(destination),
			},
			children,
		),
	DangerButton: (props: ButtonHTMLAttributes<HTMLButtonElement>) =>
		createElement("button", props),
	PrimaryButtonLink: ({
		children,
		ref,
		...destination
	}: {
		children: ReactNode;
		ref: import("react").Ref<HTMLAnchorElement>;
	}) =>
		createElement(
			"a",
			{
				ref,
				onClick: () => state.navigate(destination),
			},
			children,
		),
}));

vi.mock("~/editor-control/ui/EditorFormSectionPage", () => ({
	EditorFormSectionPage: (
		props: typeof state.page & {
			children: ReactNode;
		},
	) => {
		state.page = props;
		return props.children;
	},
}));
vi.mock("~/editor-control/ui/EditorValueControls", () => ({
	EditorTextControl: ({
		error,
		onChangeFn,
	}: {
		readonly error?: string;
		readonly onChangeFn: (value: string) => void;
	}) => {
		state.titleControl = {
			error,
			onChangeFn,
		};
		return null;
	},
	EditorNumberControl: ({
		label,
		onChangeFn,
	}: {
		label: string;
		onChangeFn: (value: number) => void;
	}) => {
		if (label === "Width") state.changeWidth = onChangeFn;
		return null;
	},
}));

const template: TemplateSchema.Type = {
	uid: "template",
	title: "Template",
	width: 3,
	height: 2,
	board: [
		{
			itemUid: "water",
			x: 0,
			y: 0,
		},
	],
};
const projectFn = (
	revision: number,
	templates = [
		template,
	],
) => ({
	projectId: "project",
	revision,
	config: prepareGameConfigFn({
		...editorTestConfig,
		templates,
	}),
});
let root: Root;
let container: HTMLDivElement;
let controller: ReturnType<typeof useTemplateFormController>;
const savedFn = vi.fn();
const Form = ({ value }: { value?: TemplateSchema.Type }) => {
	controller = useTemplateFormController({
		template: value,
		onSavedFn: savedFn,
	});
	return null;
};

beforeEach(() => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	state.project.current = projectFn(1);
	state.owner = Effect.runSync(createEditorUnsavedChangesOwnerFx());
	state.save.mockReset().mockResolvedValue(undefined);
	state.navigate.mockClear();
	savedFn.mockReset();
	state.unsaved.current = undefined;
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});
afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
});

const beginDeleteFn = async () => {
	await act(async () =>
		root.render(
			<TemplateDetail
				templateUid="template"
				section="delete"
			/>,
		),
	);
	await act(async () => {
		const buttons = [
			...container.querySelectorAll("button"),
		];
		buttons.at(-1)!.click();
	});
};

describe("template draft and deletion settlement", () => {
	it("keeps a new template quiet until its title is edited or saving is attempted", async () => {
		state.project.current = projectFn(1, []);
		await act(async () => root.render(<TemplateForm section="general" />));
		expect(state.titleControl.error).toBeUndefined();

		await act(async () => state.page.saveFn());
		expect(state.titleControl.error).toBe("Title is required.");
		await act(async () => state.titleControl.onChangeFn("New board"));
		expect(state.titleControl.error).toBeUndefined();
		await act(async () => state.titleControl.onChangeFn(" "));
		expect(state.titleControl.error).toBe("Title is required.");
		expect(state.save).not.toHaveBeenCalled();
	});

	it("duplicates a template under a fresh UID without changing the original or its board", async () => {
		await act(async () =>
			root.render(
				<TemplateDetail
					templateUid="template"
					section="general"
				/>,
			),
		);
		const duplicate = container.querySelector<HTMLButtonElement>(
			'[data-ui="TemplateDuplicate"]',
		);
		await act(async () => duplicate!.click());
		const saved = state.save.mock.lastCall?.[0];
		if (!saved) throw new Error("Template was not saved.");
		if (!saved.config.templates) throw new Error("Saved templates are missing.");
		expect(saved.expectedRevision).toBe(1);
		expect(saved.config.templates[0]).toEqual(template);
		const copy = saved.config.templates[1]!;
		expect(copy.uid).not.toBe(template.uid);
		expect(copy.title).toBe("Template (copy)");
		expect(copy.board).toEqual(template.board);
		expect(copy.board).not.toBe(template.board);
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./templates/$templateUid/form/$sectionId",
			params: {
				projectId: "project",
				templateUid: copy.uid,
				sectionId: "general",
			},
		});
	});

	it("routes the actual E shortcut to the currently displayed board form", async () => {
		await act(async () =>
			root.render(
				<TemplateDetail
					templateUid="template"
					section="board"
				/>,
			),
		);
		await act(async () => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "e",
				}),
			);
		});
		expect(state.navigate).toHaveBeenCalledWith(
			expect.objectContaining({
				from: "/desktop/studio/$projectId",
				to: "./templates/$templateUid/form/$sectionId",
				params: {
					projectId: "project",
					templateUid: "template",
					sectionId: "board",
				},
			}),
		);
	});

	it("exits a clean board form directly and retains its section", async () => {
		await act(async () =>
			root.render(
				<TemplateForm
					template={template}
					section="board"
				/>,
			),
		);
		await act(async () => state.page.discardFn());
		expect(state.owner.getSnapshotFn().promptOpen).toBe(false);
		expect(state.navigate).toHaveBeenCalledWith(
			expect.objectContaining({
				from: "/desktop/studio/$projectId",
				params: {
					projectId: "project",
					templateUid: "template",
					sectionId: "board",
				},
				to: "./templates/$templateUid/detail/$sectionId",
			}),
		);
	});

	it("keeps dimension changes across tabs and asks the shared owner before discarding", async () => {
		await act(async () =>
			root.render(
				<TemplateForm
					template={template}
					section="general"
				/>,
			),
		);
		await act(async () => state.changeWidth(4));
		expect(state.unsaved.current?.isDirtyFn()).toBe(true);
		expect(
			await state.owner.requestLeaveFn({
				routeId: "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId",
				fullPath: "/desktop/studio/$projectId/templates/$templateUid/form/$sectionId",
				params: {
					projectId: "project",
					templateUid: "template",
					sectionId: "board",
				},
				pathname: "/desktop/studio/project/templates/template/form/board",
				search: {},
			}),
		).toBe(true);
		await act(async () =>
			root.render(
				<TemplateForm
					template={template}
					section="board"
				/>,
			),
		);
		expect(state.unsaved.current?.isDirtyFn()).toBe(true);
		let leaving: Promise<void>;
		await act(async () => {
			leaving = state.page.discardFn();
		});
		expect(state.owner.getSnapshotFn().promptOpen).toBe(true);
		await act(async () => {
			await state.owner.decideFn("cancel");
			await leaving;
		});
		expect(state.navigate).not.toHaveBeenCalled();
		expect(state.unsaved.current?.isDirtyFn()).toBe(true);
		await act(async () => {
			leaving = state.page.discardFn();
		});
		await act(async () => {
			await state.owner.decideFn("discard");
			await leaving;
		});
		expect(state.unsaved.current?.isDirtyFn()).toBe(false);
		expect(state.navigate).toHaveBeenCalledWith(
			expect.objectContaining({
				params: {
					projectId: "project",
					templateUid: "template",
					sectionId: "board",
				},
			}),
		);
	});

	it("settles a saved normalized title as the clean draft", async () => {
		await act(async () => root.render(<Form value={template} />));
		await act(async () =>
			controller.setValueFn({
				...controller.value,
				title: " Forest ",
			}),
		);
		expect(controller.dirty).toBe(true);
		expect(state.unsaved.current?.isDirtyFn()).toBe(true);
		savedFn.mockImplementation(() => {
			expect(state.unsaved.current?.isDirtyFn()).toBe(false);
		});
		state.save.mockImplementation(async (input) => {
			if (!input.config.templates?.[0]) throw new Error("Saved template is missing.");
			state.project.current = projectFn(2, input.config.templates);
			root.render(<Form value={input.config.templates[0]} />);
		});
		await act(async () => controller.saveFn());
		expect(state.save).toHaveBeenCalledWith(
			expect.objectContaining({
				config: expect.objectContaining({
					templates: [
						{
							...template,
							title: "Forest",
						},
					],
				}),
			}),
		);
		expect(savedFn).toHaveBeenCalledWith(template.uid);
		expect(controller.value.title).toBe("Forest");
		expect(controller.dirty).toBe(false);
	});

	it("rebases a pristine draft before a title edit so save preserves the newer board", async () => {
		await act(async () => root.render(<Form value={template} />));
		const changed = {
			...template,
			board: [
				{
					itemUid: "water",
					x: 2,
					y: 1,
				},
			],
		};
		state.project.current = projectFn(2, [
			changed,
		]);
		await act(async () => root.render(<Form value={changed} />));
		await act(async () =>
			controller.setValueFn({
				...controller.value,
				title: "Renamed",
			}),
		);
		await act(async () => controller.saveFn());
		expect(state.save).toHaveBeenCalledWith(
			expect.objectContaining({
				expectedRevision: 2,
				config: expect.objectContaining({
					templates: [
						{
							...changed,
							title: "Renamed",
						},
					],
				}),
			}),
		);
	});

	it("keeps an accepted new template canonical while its saved navigation is pending", async () => {
		state.project.current = projectFn(1, []);
		await act(async () => root.render(<Form />));
		await act(async () =>
			controller.setValueFn((current) => ({
				...current,
				title: " New board ",
				board: [
					{
						itemUid: "water",
						x: 0,
						y: 0,
					},
				],
			})),
		);
		let resolveNavigationFn!: () => void;
		savedFn.mockImplementation(
			() =>
				new Promise<void>((resolveFn) => {
					resolveNavigationFn = resolveFn;
				}),
		);
		state.save.mockImplementation(async (input) => {
			if (!input.config.templates) throw new Error("Saved templates are missing.");
			state.project.current = projectFn(2, input.config.templates);
			root.render(<Form />);
		});
		let saving!: Promise<boolean>;
		await act(async () => {
			saving = controller.saveFn();
		});
		expect(savedFn).toHaveBeenCalledWith("template:new");
		expect(controller.value).toEqual({
			...state.project.current?.config.templates?.[0],
			title: "New board",
			board: [
				{
					itemUid: "water",
					x: 0,
					y: 0,
				},
			],
		});
		expect(controller.dirty).toBe(false);
		expect(controller.saving).toBe(false);
		expect(state.unsaved.current?.isDirtyFn()).toBe(false);
		await act(async () => resolveNavigationFn());
		expect(await saving).toBe(true);
	});

	it("releases a reverted draft to the latest canonical template including its board", async () => {
		await act(async () => root.render(<Form value={template} />));
		await act(async () =>
			controller.setValueFn((current) => ({
				...current,
				title: "Local title",
			})),
		);
		const changed = {
			...template,
			title: "Remote title",
			board: [
				{
					itemUid: "water",
					x: 2,
					y: 1,
				},
			],
		};
		state.project.current = projectFn(2, [
			changed,
		]);
		await act(async () => root.render(<Form value={changed} />));
		expect(controller.value.title).toBe("Local title");
		await act(async () =>
			controller.setValueFn((current) => ({
				...current,
				title: template.title,
			})),
		);
		expect(controller.value).toEqual(changed);
		expect(controller.dirty).toBe(false);
		expect(state.unsaved.current?.isDirtyFn()).toBe(false);
	});

	it("retains the exact pristine save snapshot until a rejected write settles", async () => {
		let rejectFn!: (cause: unknown) => void;
		state.save.mockImplementation(
			() =>
				new Promise<void>((_resolveFn, reject) => {
					rejectFn = reject;
				}),
		);
		await act(async () => root.render(<Form value={template} />));
		let saving!: Promise<boolean>;
		await act(async () => {
			saving = controller.saveFn();
		});
		const changed = {
			...template,
			title: "Remote title",
			board: [],
		};
		state.project.current = projectFn(2, [
			changed,
		]);
		await act(async () => root.render(<Form value={changed} />));
		expect(controller.value).toEqual(template);
		expect(controller.saving).toBe(true);
		expect(controller.dirty).toBe(false);
		await act(async () => {
			rejectFn(
				new ProjectOperationError({
					reason: "invalid-config",
					message: "Rejected before admission.",
				}),
			);
			expect(await saving).toBe(false);
		});
		expect(controller.value).toEqual(changed);
		expect(controller.saving).toBe(false);
		expect(savedFn).not.toHaveBeenCalled();
	});

	it("keeps a same-turn first edit pinned to its source when a newer template is published", async () => {
		await act(async () => root.render(<Form value={template} />));
		const changed = {
			...template,
			title: "Remote title",
			board: [],
		};
		await act(async () => {
			controller.setValueFn((current) => ({
				...current,
				title: "Local title",
			}));
			controller.setValueFn((current) => ({
				...current,
				width: 4,
			}));
			state.project.current = projectFn(2, [
				changed,
			]);
			root.render(<Form value={changed} />);
		});
		expect(controller.value).toEqual({
			...template,
			title: "Local title",
			width: 4,
		});
		expect(controller.dirty).toBe(true);
		expect(controller.confirmation).toBeUndefined();
	});

	it("admits one same-turn save and suppresses completion after the template session retires", async () => {
		let resolveFn!: () => void;
		state.save.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveFn = resolve;
				}),
		);
		await act(async () => root.render(<Form value={template} />));
		await act(async () =>
			controller.setValueFn({
				...template,
				title: "Local title",
			}),
		);
		let saving!: Promise<boolean>;
		await act(async () => {
			saving = controller.saveFn();
			expect(await controller.saveFn()).toBe(false);
		});
		expect(state.save).toHaveBeenCalledTimes(1);
		await act(async () => root.render(null));
		await act(async () => resolveFn());
		expect(await saving).toBe(false);
		expect(savedFn).not.toHaveBeenCalled();
	});

	it("navigates after deletion settles even when canonical publication removes the template first", async () => {
		let resolveFn!: () => void;
		state.save.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveFn = resolve;
				}),
		);
		await beginDeleteFn();
		expect(state.save).toHaveBeenCalledWith(
			expect.objectContaining({
				expectedRevision: 1,
				config: expect.objectContaining({
					templates: [],
				}),
			}),
		);
		state.project.current = projectFn(2, []);
		await act(async () =>
			root.render(
				<TemplateDetail
					templateUid="template"
					section="delete"
				/>,
			),
		);
		expect(state.navigate).not.toHaveBeenCalled();
		await act(async () => resolveFn());
		expect(state.navigate).toHaveBeenCalledWith({
			from: "/desktop/studio/$projectId",
			to: "./templates",
			params: {
				projectId: "project",
			},
		});
	});

	it("suppresses deletion navigation after its detail unmounts", async () => {
		let resolveFn!: () => void;
		state.save.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveFn = resolve;
				}),
		);
		await beginDeleteFn();
		await act(async () => root.render(null));
		await act(async () => resolveFn());
		expect(state.navigate).not.toHaveBeenCalled();
	});
});

it("blocks template deletion while an authored outcome references its UID", async () => {
	const project = projectFn(1);
	state.project.current = {
		...project,
		config: prepareGameConfigFn({
			...serializeGameConfigFn(project.config),
			items: {
				...Object.fromEntries(project.config.itemById),
				portal: createProducerItem({
					id: "portal",
					outcome: OutcomeTableSchema.parse([
						{
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "template",
											templateUid: "template",
											rules: [],
										},
									],
								},
							],
						},
					]),
				}),
			},
		}),
	};
	await act(async () =>
		root.render(
			<TemplateDetail
				templateUid="template"
				section="delete"
			/>,
		),
	);
	expect(state.save).not.toHaveBeenCalled();
	const blockerLink = container.querySelector<HTMLAnchorElement>(
		"[data-ui='TemplateDeleteBlockers'] a",
	);
	expect(blockerLink).not.toBeNull();
	expect(container.querySelector("button")).toBeNull();
	await act(async () => blockerLink!.click());
	expect(state.navigate).toHaveBeenCalledWith(
		expect.objectContaining({
			from: "/desktop/studio/$projectId",
			to: "./editor/items/$itemUid/form/$sectionId",
			params: {
				projectId: "project",
				itemUid: "portal",
				sectionId: "production",
			},
			search: {
				lineUid: expect.any(String),
				merge: undefined,
				outcomeSet: 0,
				outcomeRoll: 0,
				outcomeIndex: 0,
			},
		}),
	);
});
