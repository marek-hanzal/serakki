// @vitest-environment jsdom
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { useStudioGroupFormController } from "~/group-authoring/ui/useStudioGroupFormController";
import type { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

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
vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => current,
}));
vi.mock("~/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: async () => undefined,
	}),
}));
vi.mock("~/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: () => undefined,
}));
vi.mock("~/authoring-session/ui/useStudioDraftWrite", () => ({
	useStudioDraftWrite: () => Effect.runPromise,
}));
vi.mock("~/authoring-session/fx/readStudioProjectSourceFx", () => ({
	readStudioProjectSourceFx: () => Effect.sync(() => current),
}));
vi.mock("~/project-authoring/fx/saveProjectConfigFx", () => ({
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
					uid: "group",
					title: "Original",
				},
				{
					uid: "other",
					title: "Other",
				},
			],
			items: {
				first: {
					...seed,
					uid: "first",
					title: "First",
					groups: [
						"group",
						"other",
					],
				},
				second: {
					...seed,
					uid: "second",
					title: "Second",
					groups: [
						"other",
					],
				},
			},
		}),
	};
	let controller: useStudioGroupFormController.Output | undefined;
	const Probe = () => {
		controller = useStudioGroupFormController({
			groupUid: "group",
			group: {
				uid: "group",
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
		await act(async () => readFn().removeMemberFn("first"));
		await act(async () => readFn().addMemberFn("second"));
	};
	try {
		await act(async () => root.render(<Probe />));
		await editFn();
		expect(readFn().members.map(({ uid }) => uid)).toEqual([
			"second",
		]);
		expect(current.config.itemById.get("first")?.groups).toEqual([
			"group",
			"other",
		]);
		expect(writes).toHaveLength(0);
		await act(async () => readFn().discardFn());
		expect(readFn().title).toBe("Original");
		expect(readFn().members.map(({ uid }) => uid)).toEqual([
			"first",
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
					first: {
						...serialized.items.first,
						title: "Fresh first name",
					},
				},
			}),
		};
		await act(async () => root.render(<Probe />));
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
		expect(current.config.groups.find(({ uid }) => uid === "group")).toEqual({
			uid: "group",
			title: "Edited",
		});
		expect(current.config.itemById.get("first")).toMatchObject({
			title: "Fresh first name",
			groups: [
				"other",
			],
		});
		expect(current.config.itemById.get("second")?.groups).toEqual([
			"other",
			"group",
		]);
		await act(async () => root.render(<Probe />));
		expect(readFn().dirty).toBe(false);
		await act(async () => readFn().setTitleFn("Keep this draft"));
		await act(async () => readFn().addMemberFn("first"));
		const published = serializeGameConfigFn(current.config);
		const { first: _removed, ...remainingItems } = published.items;
		current = {
			...current,
			revision: 4,
			config: prepareGameConfigFn({
				...published,
				items: remainingItems,
			}),
		};
		await act(async () => root.render(<Probe />));
		expect(readFn().missingMemberUids).toEqual([
			"first",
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
		await act(async () => readFn().removeMemberFn("first"));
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
		expect(current.config.groups.find(({ uid }) => uid === "group")?.title).toBe(
			"Keep this draft",
		);
	} finally {
		await act(async () => root.unmount());
		vi.unstubAllGlobals();
	}
});
