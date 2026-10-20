// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import type { EditorUnsavedChangesService } from "~/authoring-session/type/EditorUnsavedChangesService";
import type { EditorUnsavedChangesSession } from "~/authoring-session/type/EditorUnsavedChangesSession";
import { TemplateForm } from "~/template-authoring/ui/TemplateForm";
import { act, createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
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
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

vi.mock("~/ui/ui/LinkButton", () => ({
	LinkButton: (props: ButtonHTMLAttributes<HTMLButtonElement>) => createElement("button", props),
}));
vi.mock("~/ui/ui/LinkButtonLink", () => ({
	LinkButtonLink: ({ children }: { children: ReactNode }) =>
		createElement("span", null, children),
}));
vi.mock("~/template-authoring/ui/TemplateSectionBar", () => ({
	TemplateSectionBar: ({ actions }: { actions?: ReactNode }) => actions,
}));

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project.current,
}));
vi.mock("~/authoring-session/ui/useEditorUnsavedChangesOwner", () => ({
	useEditorUnsavedChangesOwner: () => state.owner,
}));
vi.mock("~/authoring-session/ui/useEditorUnsavedChangesRegistration", () => ({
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
	BoardGrid: ({ width, height }: { readonly width: number; readonly height: number }) => (
		<div
			data-ui="BoardGrid"
			data-width={width}
			data-height={height}
		/>
	),
}));
vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));
vi.mock("~/ui/ui/Button", () => ({
	Button: (props: ButtonHTMLAttributes<HTMLButtonElement>) => createElement("button", props),
}));
vi.mock("~/ui/ui/ButtonLink", () => ({
	ButtonLink: ({ children, ...destination }: { children: ReactNode }) =>
		createElement(
			"a",
			{
				onClick: () => state.navigate(destination),
			},
			children,
		),
}));
vi.mock("~/ui/ui/DangerButton", () => ({
	DangerButton: (props: ButtonHTMLAttributes<HTMLButtonElement>) =>
		createElement("button", props),
}));
vi.mock("~/ui/ui/PrimaryButtonLink", () => ({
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
vi.mock("~/editor-control/ui/EditorTextControl", () => ({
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
}));

vi.mock("~/editor-control/ui/EditorNumberControl", () => ({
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

describe("template draft settlement", () => {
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

	it("keeps the board draft available across tabs with an invalid title and guards discarding", async () => {
		await act(async () =>
			root.render(
				<TemplateForm
					template={template}
					section="general"
				/>,
			),
		);
		await act(async () => state.titleControl.onChangeFn(""));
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
		const board = container.querySelector('[data-ui="BoardGrid"]');
		expect(board?.getAttribute("data-width")).toBe("4");
		expect(board?.getAttribute("data-height")).toBe("2");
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
});

vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
vi.mock("~/template-authoring/ui/useTemplateFormNavigation", () => ({
	useTemplateFormNavigation: ({
		template,
		section,
	}: {
		template?: TemplateSchema.Type;
		section: string;
	}) => ({
		onSavedFn: state.navigate,
		discardFn: async (missing: boolean) => {
			if (await state.owner.requestLeaveFn())
				await state.navigate({
					from: "/desktop/studio/$projectId",
					to:
						template === undefined || missing
							? "./templates"
							: "./templates/$templateUid/detail/$sectionId",
					params: {
						projectId: "project",
						...(template === undefined || missing
							? {}
							: {
									templateUid: template.uid,
									sectionId: section,
								}),
					},
					replace: true,
				});
		},
	}),
}));
