// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createStudioUnsavedChangesOwnerFx } from "~/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import type { StudioUnsavedChangesService } from "~/authoring-session/type/StudioUnsavedChangesService";
import type { StudioUnsavedChangesSession } from "~/authoring-session/type/StudioUnsavedChangesSession";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";

const state = vi.hoisted(() => {
	const project: {
		current: ReturnType<typeof projectFn> | undefined;
	} = {
		current: undefined,
	};
	const unsaved: {
		current: StudioUnsavedChangesSession | undefined;
	} = {
		current: undefined,
	};
	let owner: StudioUnsavedChangesService | undefined;
	return {
		project,
		get owner() {
			if (!owner) throw new Error("Missing unsaved changes owner.");
			return owner;
		},
		set owner(value: StudioUnsavedChangesService) {
			owner = value;
		},
		save: vi.fn<(input: saveProjectConfigFx.Props) => Promise<void>>(),
		unsaved,
	};
});

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => state.project.current,
}));
vi.mock("~/authoring-session/ui/useStudioUnsavedChangesOwner", () => ({
	useStudioUnsavedChangesOwner: () => state.owner,
}));
vi.mock("~/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: (session: StudioUnsavedChangesSession | undefined) => {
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

const template: TemplateSchema.Type = {
	atmosphereUid: "atmosphere:default",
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
		...studioTestConfig,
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
	state.owner = Effect.runSync(createStudioUnsavedChangesOwnerFx());
	state.save.mockReset().mockResolvedValue(undefined);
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
				atmosphereUid: "atmosphere:default",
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
});

vi.mock("~/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
