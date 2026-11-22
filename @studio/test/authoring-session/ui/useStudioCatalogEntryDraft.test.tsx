// @vitest-environment jsdom
// long-file: 334 lines; one catalogue-draft harness (mocked project, form navigation and writes) shared by its save-rebase and own-deletion scenarios.
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
const Uids = {
	peer: 6020,
};

let current: ProjectPayloadSchema.Type;
const writes: saveProjectConfigFx.Props[] = [];
const navigation = vi.hoisted(() => ({
	navigateFn: vi.fn(async (_target: unknown, _replace?: boolean) => undefined),
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => current,
}));
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: navigation.navigateFn,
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
			return props.config;
		}),
}));

it("rejects invalid Save attempts and rebases a confirmed catalogue edit without dropping a fresh peer", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	current = {
		projectId: "catalogue-draft",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestConfig),
		resources: studioTestResources,
	};
	const original = current.config.materials[0];
	if (original === undefined) throw new Error("Missing initial Material.");
	const peer = createTestMaterial(Uids.peer, original.artworkUid);
	const location = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	}).state.location;
	const replaceConfigFn = vi.fn(
		(project: ProjectPayloadSchema.Type, replacement: MaterialSchema.Type | undefined) => ({
			...serializeGameConfigFn(project.config),
			materials: project.config.materials.flatMap((entry) => {
				if (entry.uid !== original.uid)
					return [
						entry,
					];
				return replacement === undefined
					? []
					: [
							replacement,
						];
			}),
		}),
	);
	type MaterialDraft = Omit<MaterialSchema.Type, "title"> & {
		readonly title?: MaterialSchema.Type["title"];
	};
	let draft: useStudioCatalogEntryDraft.Output<MaterialDraft> | undefined;
	const Probe = () => {
		draft = useStudioCatalogEntryDraft<MaterialDraft, MaterialSchema.Type>({
			commandName: "material",
			uid: original.uid,
			isNew: false,
			fallback: original,
			schema: MaterialSchema,
			readDefinitionFn: (project) =>
				project.config.materials.find(({ uid }) => uid === original.uid),
			replaceConfigFn,
			listLocation: location,
			detailLocation: location,
			route: {
				paths: [],
				params: {},
			},
		});
		return null;
	};
	const readFn = () => {
		if (draft === undefined) throw new Error("Missing mounted catalogue draft.");
		return draft;
	};
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () => root.render(<Probe />));
		await act(async () =>
			readFn().editFn({
				title: undefined,
			}),
		);
		expect(readFn().canSave).toBe(true);
		expect(readFn().error).toBeUndefined();
		expect(readFn().validationIssues).toEqual([]);
		await act(async () => {
			expect(await readFn().saveFn()).toBe(false);
		});
		expect(writes).toHaveLength(0);
		expect(replaceConfigFn).not.toHaveBeenCalled();
		expect(readFn().value.title).toBeUndefined();
		expect(readFn().dirty).toBe(true);
		expect(readFn().error).toBeDefined();
		expect(readFn().validationIssues.map(({ path }) => path)).toEqual([
			[
				"title",
			],
		]);
		await act(async () =>
			readFn().editFn({
				title: "Local material",
			}),
		);
		expect(readFn().error).toBeUndefined();
		expect(readFn().validationIssues).toEqual([]);
		const fresh = {
			...current,
			revision: 2,
			updatedAtMs: 2,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(current.config),
				materials: [
					original,
					peer,
				],
			}),
		};
		current = fresh;
		await act(async () => root.render(<Probe />));
		let saving: Promise<boolean> | undefined;
		await act(async () => {
			saving = readFn().saveFn();
		});
		expect(writes).toHaveLength(0);
		expect(replaceConfigFn).not.toHaveBeenCalled();
		const confirmation = readFn().confirmation;
		if (confirmation === undefined || saving === undefined)
			throw new Error("Missing conflict confirmation.");
		// A typed rejection inside the confirmed write keeps the draft and releases the save for a retry.
		const rejection = new ProjectOperationError({
			reason: "invalid-config",
			message: "A referenced catalogue entry was deleted.",
		});
		replaceConfigFn.mockImplementationOnce(() => {
			throw rejection;
		});
		const pending = saving;
		await act(async () => {
			confirmation.saveFn();
			expect(await pending).toBe(false);
		});
		expect(writes).toHaveLength(0);
		expect(readFn().value.title).toBe("Local material");
		expect(readFn().dirty).toBe(true);
		expect(readFn().error).toBe(rejection);
		let retry: Promise<boolean> | undefined;
		await act(async () => {
			retry = readFn().saveFn();
		});
		const retryConfirmation = readFn().confirmation;
		if (retry === undefined || retryConfirmation === undefined)
			throw new Error("Missing retried conflict confirmation.");
		const retried = retry;
		await act(async () => {
			retryConfirmation.saveFn();
			expect(await retried).toBe(true);
		});
		expect(replaceConfigFn).toHaveBeenCalledTimes(2);
		expect(replaceConfigFn).toHaveBeenLastCalledWith(fresh, {
			...original,
			title: "Local material",
		});
		expect(writes).toEqual([
			expect.objectContaining({
				expectedRevision: 2,
				config: expect.objectContaining({
					materials: [
						{
							...original,
							title: "Local material",
						},
						peer,
					],
				}),
			}),
		]);
	} finally {
		await act(async () => root.unmount());
		vi.unstubAllGlobals();
	}
});

it("keeps its own deletion pending, not missing, until the list navigation settles", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	writes.length = 0;
	const config = prepareGameConfigFn(studioTestConfig);
	const original = config.materials[0];
	if (original === undefined) throw new Error("Missing initial Material.");
	current = {
		projectId: "catalogue-delete",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config,
		resources: studioTestResources,
	};
	const location = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	}).state.location;
	const listLocation = {
		...location,
		pathname: "/materials",
	};
	const detailLocation = {
		...location,
		pathname: "/materials/detail",
	};
	let releaseFn: (() => void) | undefined;
	navigation.navigateFn.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				releaseFn = () => resolve(undefined);
			}),
	);
	let draft: useStudioCatalogEntryDraft.Output<MaterialSchema.Type> | undefined;
	const Probe = () => {
		draft = useStudioCatalogEntryDraft({
			commandName: "material",
			uid: original.uid,
			isNew: false,
			fallback: original,
			schema: MaterialSchema,
			readDefinitionFn: (project) =>
				project.config.materials.find(({ uid }) => uid === original.uid),
			replaceConfigFn: (project, replacement) => ({
				...serializeGameConfigFn(project.config),
				materials:
					replacement === undefined
						? project.config.materials.filter(({ uid }) => uid !== original.uid)
						: project.config.materials.map((entry) =>
								entry.uid === original.uid ? replacement : entry,
							),
			}),
			listLocation,
			detailLocation,
			route: {
				paths: [],
				params: {},
			},
			returnToDetail: true,
		});
		return null;
	};
	const readFn = () => {
		if (draft === undefined) throw new Error("Missing mounted catalogue draft.");
		return draft;
	};
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () => root.render(<Probe />));
		let deleting: Promise<boolean> | undefined;
		await act(async () => {
			deleting = readFn().deleteFn();
		});
		expect(writes).toHaveLength(1);
		expect(writes[0]?.config.materials.some(({ uid }) => uid === original.uid)).toBe(false);
		expect(navigation.navigateFn).toHaveBeenLastCalledWith(listLocation, true);
		current = {
			...current,
			revision: 2,
			config: prepareGameConfigFn({
				...serializeGameConfigFn(current.config),
				materials: current.config.materials.filter(({ uid }) => uid !== original.uid),
			}),
		};
		await act(async () => root.render(<Probe />));
		// The View stays mounted on its own deletion instead of flashing the unavailable notice.
		expect(readFn().pending).toBe(true);
		expect(readFn().missing).toBe(false);
		const pending = deleting;
		if (releaseFn === undefined || pending === undefined)
			throw new Error("Missing held list navigation.");
		const release = releaseFn;
		await act(async () => {
			release();
			expect(await pending).toBe(true);
		});
		expect(readFn().pending).toBe(false);
	} finally {
		await act(async () => root.unmount());
		vi.unstubAllGlobals();
	}
});
