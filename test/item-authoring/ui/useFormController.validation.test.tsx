import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
// @vitest-environment jsdom
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createFixture, projectAtom } from "./useFormController.validation.test/fixture";

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => {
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

it("keeps nested draft errors live through unregistered collection edits and saves normalized values", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await act(async () =>
		readFn().form.setFieldValue("lines[0].outcome", {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					...constantOutcomeConditions,
					roll: [],
				},
			],
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().form.state.isValid).toBe(false);
	expect(readFn().validationIssues.length).toBeGreaterThan(0);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().form.setFieldValue("lines[0].outcome", {
			type: "sequence",
			outcome: [
				{
					type: "move",
					enable: "",
					disable: constantOutcomeConditions.disable,
				},
			],
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().validationIssues).toContainEqual(
		expect.objectContaining({
			path: [
				"lines",
				0,
				"outcome",
				"outcome",
				0,
				"enable",
			],
		}),
	);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().form.setFieldValue("lines[0].outcome", undefined));
	expect(readFn().form.state.isValid).toBe(true);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () =>
		readFn().form.setFieldValue("production", {
			maxQueueSize: 1,
			lines: [
				{
					uid: "own-production",
					lineUid: "missing-line",
					runtimeMs: 100,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().validationIssues).toContainEqual(
		expect.objectContaining({
			path: [
				"production",
				"lines",
				0,
				"lineUid",
			],
		}),
	);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().form.setFieldValue("production.lines[0].lineUid", "own-line"));
	expect(readFn().validationIssues).toEqual([]);
	const appearanceCondition = {
		uid: "condition:appearance-only",
		title: "Appearance only",
		ruleSets: [
			RuleSetSchema.parse({
				uid: "ruleset:appearance-only",
				title: "Always",
				not: false,
				rules: [
					{
						type: "constant",
						value: true,
						not: false,
					},
				],
			}),
		],
	};
	await act(async () =>
		readFn().form.setFieldValue("conditions", [
			...fixture.item.conditions,
			appearanceCondition,
		]),
	);
	await act(async () =>
		readFn().form.setFieldValue("artwork.alternatives", [
			{
				conditionUid: appearanceCondition.uid,
				materialUid: fixture.item.artwork.materialUid,
			},
		]),
	);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () => readFn().form.setFieldValue("conditions", fixture.item.conditions));
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().form.state.isValid).toBe(false);
	expect(readFn().validationIssues).toContainEqual(
		expect.objectContaining({
			path: [
				"artwork",
				"alternatives",
				0,
				"conditionUid",
			],
		}),
	);
	expect(fixture.onInvalidSectionFn).toHaveBeenLastCalledWith("artwork", [
		"artwork",
		"alternatives",
		0,
		"conditionUid",
	]);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().form.setFieldValue("conditions", [
			...fixture.item.conditions,
			appearanceCondition,
		]),
	);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () =>
		readFn().form.setFieldValue("interactions", [
			{
				uid: "apply",
				on: "apply",
				selector: {
					type: "any",
				},
			},
			{
				uid: "receive",
				on: "receive",
				selector: {
					type: "item",
					itemUid: "",
				},
				dragged: [],
			},
		]),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(fixture.onInvalidSectionFn).toHaveBeenLastCalledWith("receive", [
		"interactions",
		1,
		"selector",
		"itemUid",
	]);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().form.setFieldValue("interactions[1].selector", {
			type: "any",
		}),
	);
	await act(async () => readFn().form.setFieldValue("description", "   "));
	await act(async () => expect(await readFn().saveFn()).toBe(true));
	expect(fixture.writeFn).toHaveBeenCalledOnce();
	const request = fixture.writeFn.mock.calls[0]?.[0];
	expect(request?.expectedRevision).toBe(1);
	const saved = ItemSchema.parse(request?.item);
	expect(saved.description).toBeUndefined();
	expect(saved.lines[0]?.uid).toBe("own-line");
	expect(saved.interactions).toEqual([
		{
			uid: "apply",
			on: "apply",
			selector: {
				type: "any",
			},
		},
		{
			uid: "receive",
			on: "receive",
			selector: {
				type: "any",
			},
			dragged: [],
		},
	]);
	expect(saved.production?.lines[0]).toMatchObject({
		uid: "own-production",
		lineUid: "own-line",
	});
	expect(saved.artwork.alternatives).toEqual([
		{
			conditionUid: appearanceCondition.uid,
			materialUid: fixture.item.artwork.materialUid,
		},
	]);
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
		message: "Line UID is already owned by another Item or Space.",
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
