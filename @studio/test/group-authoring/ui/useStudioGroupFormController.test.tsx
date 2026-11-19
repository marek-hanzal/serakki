const U = {
	group: 6001,
	other: 6002,
	first: 6101,
	second: 6102,
	deleted: 6199,
} as const;
// @vitest-environment jsdom
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { useStudioGroupFormController } from "~studio/group-authoring/ui/useStudioGroupFormController";
import type { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

let current: ProjectPayloadSchema.Type;
const writes: saveProjectConfigFx.Props[] = [];
const location = createRouter({
	routeTree: createRootRoute(),
	history: createMemoryHistory(),
}).state.location;
vi.mock("@tanstack/react-router", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("@tanstack/react-router")>();
	return {
		...original,
		useRouter: () => ({
			buildLocation: () => location,
		}),
	};
});
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => current,
}));
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: async () => undefined,
	}),
}));
vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: () => undefined,
}));
vi.mock("~studio/authoring-session/ui/useStudioDraftWrite", () => ({
	useStudioDraftWrite: () => Effect.runPromise,
}));
vi.mock("~studio/authoring-session/fx/readStudioProjectSourceFx", () => ({
	readStudioProjectSourceFx: () => Effect.sync(() => current),
}));
vi.mock("~studio/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (props: saveProjectConfigFx.Props) =>
		Effect.sync(() => {
			writes.push(props);
			current = {
				...current,
				revision: current.revision + 1,
				config: prepareGameConfigFn(props.config),
			};
			return current;
		}),
}));

it("discards Group name and membership together and confirms one atomic save over the latest Items", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	writes.length = 0;
	const seed = Object.values(studioTestConfig.items)[0];
	if (seed === undefined) throw new Error("Missing fixture Item.");
	current = {
		projectId: "group-draft",
		title: "Group draft",
		revision: 1,
		createdAtMs: 1,
		updatedAtMs: 1,
		version: {
			major: 1,
			minor: 0,
		},
		resources: studioTestResources,
		config: prepareGameConfigFn({
			...studioTestConfig,
			groups: [
				{
					uid: U.group,
					title: "Original",
				},
				{
					uid: U.other,
					title: "Other",
				},
			],
			items: {
				[U.first]: {
					...seed,
					conditions: [],
					uid: U.first,
					title: "First",
					groups: [
						U.group,
						U.other,
					],
				},
				[U.second]: {
					...seed,
					conditions: [],
					uid: U.second,
					title: "Second",
					groups: [
						U.other,
					],
				},
			},
		}),
	};
	let controller: useStudioGroupFormController.Output | undefined;
	const Probe = () => {
		controller = useStudioGroupFormController({
			groupUid: U.group,
			group: {
				uid: U.group,
				title: "Original",
			},
		});
		return null;
	};
	const readFn = () => {
		if (controller === undefined) throw new Error("Missing Group controller.");
		return controller;
	};
	const root = createRoot(document.createElement("div"));
	const editFn = async () => {
		await act(async () => readFn().setTitleFn("Edited"));
		await act(async () => readFn().removeMemberFn(U.first));
		await act(async () => readFn().addMemberFn(U.second));
	};
	try {
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Probe />
				</StudioEntryProvider>,
			),
		);
		await editFn();
		expect(readFn().members.map(({ uid }) => uid)).toEqual([
			U.second,
		]);
		expect(current.config.itemById.get(U.first)?.groups).toEqual([
			U.group,
			U.other,
		]);
		expect(writes).toHaveLength(0);
		await act(async () => readFn().discardFn());
		expect(readFn().title).toBe("Original");
		expect(readFn().members.map(({ uid }) => uid)).toEqual([
			U.first,
		]);
		expect(readFn().dirty).toBe(false);
		expect(writes).toHaveLength(0);
		await editFn();
		const serialized = serializeGameConfigFn(current.config);
		current = {
			...current,
			revision: 2,
			config: prepareGameConfigFn({
				...serialized,
				items: {
					...serialized.items,
					[U.first]: {
						...serialized.items[U.first],
						title: "Fresh first name",
					},
				},
			}),
		};
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Probe />
				</StudioEntryProvider>,
			),
		);
		let saving: Promise<boolean> | undefined;
		await act(async () => {
			saving = readFn().saveFn();
		});
		expect(writes).toHaveLength(0);
		const confirmation = readFn().confirmation;
		if (confirmation === undefined || saving === undefined)
			throw new Error("Missing conflict confirmation.");
		const pending = saving;
		await act(async () => {
			confirmation.saveFn();
			expect(await pending).toBe(true);
		});
		expect(writes).toHaveLength(1);
		expect(writes[0]?.expectedRevision).toBe(2);
		expect(current.config.groups.find(({ uid }) => uid === U.group)).toEqual({
			uid: U.group,
			title: "Edited",
		});
		expect(current.config.itemById.get(U.first)).toMatchObject({
			title: "Fresh first name",
			groups: [
				U.other,
			],
		});
		expect(current.config.itemById.get(U.second)?.groups).toEqual([
			U.other,
			U.group,
		]);
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Probe />
				</StudioEntryProvider>,
			),
		);
		expect(readFn().dirty).toBe(false);
		await act(async () => readFn().setTitleFn("Keep this draft"));
		await act(async () => readFn().addMemberFn(U.first));
		const published = serializeGameConfigFn(current.config);
		const { [U.first]: _removed, ...remainingItems } = published.items;
		current = {
			...current,
			revision: 4,
			config: prepareGameConfigFn({
				...published,
				items: remainingItems,
			}),
		};
		await act(async () =>
			root.render(
				<StudioEntryProvider value="/desktop/studio/$projectId">
					<Probe />
				</StudioEntryProvider>,
			),
		);
		expect(readFn().missingMemberUids).toEqual([
			U.first,
		]);
		let rejectedSave: Promise<boolean> | undefined;
		await act(async () => {
			rejectedSave = readFn().saveFn();
		});
		const missingConfirmation = readFn().confirmation;
		if (missingConfirmation === undefined || rejectedSave === undefined)
			throw new Error("Missing stale-member confirmation.");
		const rejected = rejectedSave;
		await act(async () => {
			missingConfirmation.saveFn();
			expect(await rejected).toBe(false);
		});
		expect(writes).toHaveLength(1);
		expect(readFn().title).toBe("Keep this draft");
		await act(async () => readFn().removeMemberFn(U.first));
		expect(readFn().missingMemberUids).toEqual([]);
		let repairedSave: Promise<boolean> | undefined;
		await act(async () => {
			repairedSave = readFn().saveFn();
		});
		const repairConfirmation = readFn().confirmation;
		if (repairedSave === undefined) throw new Error("Missing repaired save.");
		const repaired = repairedSave;
		await act(async () => {
			repairConfirmation?.saveFn();
			expect(await repaired).toBe(true);
		});
		expect(writes).toHaveLength(2);
		expect(current.config.groups.find(({ uid }) => uid === U.group)?.title).toBe(
			"Keep this draft",
		);
	} finally {
		await act(async () => root.unmount());
		vi.unstubAllGlobals();
	}
});
