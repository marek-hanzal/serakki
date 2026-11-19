import type { z } from "zod";
// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import type { StudioUnsavedChangesService } from "~studio/authoring-session/type/StudioUnsavedChangesService";
import type { StudioUnsavedChangesSession } from "~studio/authoring-session/type/StudioUnsavedChangesSession";

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { useSpaceFormController } from "~studio/space-authoring/ui/useSpaceFormController";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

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

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => state.project.current,
}));
vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesOwner", () => ({
	useStudioUnsavedChangesOwner: () => state.owner,
}));
vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: (session: StudioUnsavedChangesSession | undefined) => {
		state.unsaved.current = session;
		if (session) state.owner.registerFn("space", session);
	},
}));
vi.mock("~studio/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (input: saveProjectConfigFx.Props) =>
		Effect.tryPromise({
			try: () => state.save(input),
			catch: (cause) => cause,
		}),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: () => "space:new",
		runPromiseExit: (
			effect: Effect.Effect<unknown, unknown, never>,
			options?: Effect.RunOptions,
		) =>
			Effect.runPromiseExit(
				Effect.provideService(effect, RuntimeIdentityFx, Effect.succeed("space:new")),
				options,
			),
	},
}));

const space: z.infer<typeof SpaceSchema> = {
	atmosphereUid: 301,
	mask: [],
	uid: 12001,
	title: "Space",
	width: 3,
	height: 2,
	board: [
		{
			itemUid: 101,
			x: 0,
			y: 0,
		},
	],
};
const projectFn = (
	revision: number,
	spaces = [
		space,
	],
) => ({
	projectId: "project",
	revision,
	config: prepareGameConfigFn({
		...studioTestConfig,
		spaces,
	}),
});
let root: Root;
let container: HTMLDivElement;
let controller: ReturnType<typeof useSpaceFormController>;
const savedFn = vi.fn();
const Form = ({ value }: { value?: z.infer<typeof SpaceSchema> }) => {
	controller = useSpaceFormController({
		space: value,
		newUid: 12009,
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

describe("space draft settlement", () => {
	it("rebases a pristine draft before a title edit so save preserves the newer board", async () => {
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Form value={space} />
				</StudioEntryProvider>,
			),
		);
		const changed = {
			...space,
			board: [
				{
					itemUid: 101,
					x: 2,
					y: 1,
				},
			],
		};
		state.project.current = projectFn(2, [
			changed,
		]);
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Form value={changed} />
				</StudioEntryProvider>,
			),
		);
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
					spaces: [
						{
							...changed,
							title: "Renamed",
						},
					],
				}),
			}),
		);
	});

	it("keeps an accepted new space canonical while its saved navigation is pending", async () => {
		state.project.current = projectFn(1, []);
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Form />
				</StudioEntryProvider>,
			),
		);
		await act(async () =>
			controller.setValueFn((current) => ({
				...current,
				title: " New board ",
				atmosphereUid: 301,
				mask: [],
				board: [
					{
						itemUid: 101,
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
			if (!input.config.spaces) throw new Error("Saved spaces are missing.");
			state.project.current = projectFn(2, input.config.spaces);
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Form />
				</StudioEntryProvider>,
			);
		});
		let saving!: Promise<boolean>;
		await act(async () => {
			saving = controller.saveFn();
		});
		expect(savedFn).toHaveBeenCalledWith(12009);
		expect(controller.value).toEqual({
			...state.project.current?.config.spaces[0],
			title: "New board",
			board: [
				{
					itemUid: 101,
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

	it("keeps a same-turn first edit pinned to its source when a newer space is published", async () => {
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Form value={space} />
				</StudioEntryProvider>,
			),
		);
		const initial = controller.value;
		const changed = {
			...space,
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
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Form value={changed} />
				</StudioEntryProvider>,
			);
		});
		expect(controller.value).toEqual({
			...initial,
			title: "Local title",
			width: 4,
		});
		expect(controller.dirty).toBe(true);
		expect(controller.confirmation).toBeUndefined();
	});
});

vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
