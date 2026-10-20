// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createFixture, projectAtom } from "./useFormController.validation.test/fixture";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => {
		const project = useAtomValue(projectAtom);
		if (project === undefined) throw new Error("Missing form validation project.");
		return project;
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("clears registered field and aggregate errors after correction, then resets submitted validation on discard", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await fixture.changeTitleFn("");
	expect(readFn().validationIssues).toEqual([]);
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().validationIssues.map(({ path }) => path)).toContainEqual([
		"title",
	]);
	expect(readFn().form.state.isValid).toBe(false);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	expect(fixture.onInvalidSectionFn).toHaveBeenCalledWith("identity", [
		"title",
	]);
	await fixture.changeTitleFn("Corrected title");
	expect(readFn().form.state.values.title).toBe("Corrected title");
	expect(readFn().form.state.isValid).toBe(true);
	expect(readFn().form.getFieldMeta("title")?.errors).toEqual([]);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () => readFn().discardFn());
	expect(readFn().form.state.values.title).toBe(fixture.item.title);
	expect(readFn().form.state.submissionAttempts).toBe(0);
	expect(readFn().validationIssues).toEqual([]);
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
	await fixture.changeTitleFn("");
	expect(readFn().validationIssues).toEqual([]);
	expect(fixture.writeFn).not.toHaveBeenCalled();
});

it("keeps nested draft errors live through unregistered collection edits and saves normalized values", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await act(async () =>
		readFn().form.setFieldValue("lines[0].outcome", [
			{
				weight: 1,
				rules: [],
				roll: [],
			},
		]),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().form.state.isValid).toBe(false);
	expect(readFn().validationIssues.length).toBeGreaterThan(0);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().form.setFieldValue("lines[0].outcome", undefined));
	expect(readFn().form.state.isValid).toBe(true);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () => readFn().form.setFieldValue("description", "   "));
	await act(async () => expect(await readFn().saveFn()).toBe(true));
	expect(fixture.writeFn).toHaveBeenCalledOnce();
	const request = fixture.writeFn.mock.calls[0]?.[0];
	expect(request?.expectedRevision).toBe(1);
	const saved = ItemSchema.parse(request?.item);
	expect(saved.description).toBeUndefined();
	expect(saved.lines[0]?.uid).toBe("own-line");
	expect(readFn().validationIssues).toEqual([]);
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
});

it("revalidates line ownership on same-marker config publication without losing the draft or its save revision", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await fixture.changeTitleFn("");
	await act(async () => readFn().saveFn());
	await fixture.changeTitleFn("Unsaved local title");
	await act(async () => readFn().form.setFieldValue("lines[0].uid", "local-line"));
	expect(readFn().validationIssues).toEqual([]);
	const other = ItemSchema.parse({
		...fixture.item,
		uid: "other",
		lines: [
			{
				...fixture.item.lines[0],
				uid: "local-line",
			},
		],
	});
	const changed = {
		...fixture.project,
		config: prepareGameConfigFn({
			...serializeGameConfigFn(fixture.project.config),
			items: {
				water: fixture.item,
				other,
			},
		}),
	};
	await fixture.publishFn(changed);
	expect(readFn().form.state.values.title).toBe("Unsaved local title");
	expect(readFn().form.state.isValid).toBe(false);
	expect(readFn().validationIssues).toContainEqual({
		path: [
			"lines",
			0,
			"uid",
		],
		message: "Line UID is already owned by another item.",
	});
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await fixture.publishFn({
		...fixture.project,
		revision: 2,
		updatedAtMs: 2,
	});
	expect(readFn().validationIssues).toEqual([]);
	expect(readFn().form.state.isValid).toBe(true);
	let saving: Promise<boolean> | undefined;
	await act(async () => {
		saving = readFn().saveFn();
	});
	expect(readFn().confirmation).toBeDefined();
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().confirmation?.cancelFn());
	expect(await saving).toBe(false);

	expect(readFn().form.state.values.title).toBe("Unsaved local title");
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
});

it("rechecks config-relative Units errors after canonical target publication without typing", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	const target = ItemSchema.parse({
		...fixture.item,
		uid: "target",
		lines: [],
		units: {
			amount: 3,
		},
	});
	const config = prepareGameConfigFn({
		...serializeGameConfigFn(fixture.project.config),
		items: {
			water: fixture.item,
			target,
		},
	});
	const project = {
		...fixture.project,
		config,
	};
	await fixture.publishFn(project);
	await act(async () =>
		readFn().form.setFieldValue("merge", [
			{
				action: "use",
				effect: "spend",
				target: {
					type: "item",
					itemUid: "target",
				},
			},
		]),
	);
	await fixture.changeTitleFn("");
	await act(async () => readFn().saveFn());
	await fixture.changeTitleFn("Local title");
	expect(readFn().validationIssues).toEqual([]);
	const noUnits = {
		...target,
		units: undefined,
	};
	await fixture.publishFn({
		...project,
		config: prepareGameConfigFn({
			...serializeGameConfigFn(config),
			items: {
				water: fixture.item,
				target: noUnits,
			},
		}),
	});
	expect(readFn().validationIssues).toContainEqual({
		path: [
			"merge",
			0,
			"effect",
		],
		message: "Selected target must have Units enabled before choosing Spend.",
	});
	expect(readFn().form.state.isValid).toBe(false);
	await fixture.publishFn(project);
	expect(readFn().validationIssues).toEqual([]);
	expect(readFn().form.state.isValid).toBe(true);
});
