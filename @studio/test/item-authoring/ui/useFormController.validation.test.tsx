// long-file: 388 lines; two useFormController Save-validation scenarios on one mocked project fixture; the bulk is step-by-step nested draft edits and their issue assertions.
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { RuleSchema } from "~/rule/schema/RuleSchema";
// @vitest-environment jsdom

import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createFixture, projectAtom } from "./useFormController.validation.test/fixture";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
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

it("revalidates nested collection edits live after a failed Save", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await act(async () =>
		readFn().editFn({
			interval: [
				{
					uid: 2001,
					intervalMs: 1000,
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							roll: [],
						},
					],
				},
			],
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().validationIssues.length).toBeGreaterThan(0);
	expect(readFn().validationIssues.length).toBeGreaterThan(0);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().editFn({
			interval: [
				{
					uid: 2001,
					intervalMs: 1000,
					type: "sequence",
					outcome: [
						{
							type: "move",
							available: 0,
						},
					],
				},
			],
		}),
	);
	const available = expect.objectContaining({
		path: [
			"interval",
			0,
			"outcome",
			0,
			"available",
		],
	});
	// The fixed roll issue is gone and the newly broken field is reported before the next Save.
	expect(readFn().validationIssues).toEqual([
		available,
	]);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().validationIssues).toContainEqual(available);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().editFn({
			interval: fixture.item.interval,
		}),
	);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () =>
		readFn().editFn({
			production: {
				lines: [
					{
						uid: 6001,
						title: "",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 100,
						ui: "default",
					},
				],
			},
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().validationIssues).toContainEqual(
		expect.objectContaining({
			path: [
				"production",
				"lines",
				0,
				"title",
			],
		}),
	);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().updateFn((current) => ({
			...current,
			production: current.production && {
				...current.production,
				lines: current.production.lines.map((line) => ({
					...line,
					title: "Owned recipe",
				})),
			},
		})),
	);
	expect(readFn().validationIssues).toEqual([]);
	const appearanceCondition = {
		uid: 6002,
		title: "Appearance only",
		root: RuleSchema.parse({
			type: "time",
			min: 36_000_000,
			max: 54_000_000,
		}),
	};
	await act(async () =>
		readFn().editFn({
			conditions: [
				...fixture.item.conditions,
				appearanceCondition,
			],
		}),
	);
	await act(async () =>
		readFn().updateFn((current) => ({
			...current,
			artwork: {
				...current.artwork,
				alternatives: [
					{
						conditionUid: appearanceCondition.uid,
						materialUid: fixture.item.artwork.materialUid,
					},
				],
			},
		})),
	);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () =>
		readFn().editFn({
			conditions: fixture.item.conditions,
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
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
	expect(fixture.onInvalidSectionFn).toHaveBeenLastCalledWith(
		"artwork",
		[
			"artwork",
			"alternatives",
			0,
			"conditionUid",
		],
		undefined,
	);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().editFn({
			conditions: [
				...fixture.item.conditions,
				appearanceCondition,
			],
		}),
	);
	expect(readFn().validationIssues).toEqual([]);
	await act(async () =>
		readFn().editFn({
			interactions: [
				{
					uid: 6004,
					on: "apply",
					selector: {
						type: "any",
					},
				},
				{
					uid: 6005,
					on: "receive",
					selector: {
						type: "item",
						itemUid: 0,
					},
				},
			],
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(fixture.onInvalidSectionFn).toHaveBeenLastCalledWith(
		"receive",
		[
			"interactions",
			1,
			"selector",
			"itemUid",
		],
		undefined,
	);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () =>
		readFn().updateFn((current) => ({
			...current,
			interactions: current.interactions?.map((interaction, index) =>
				index === 1
					? {
							...interaction,
							selector: {
								type: "any",
							},
						}
					: interaction,
			),
		})),
	);
	await act(async () =>
		readFn().editFn({
			description: "   ",
		}),
	);
	await act(async () => expect(await readFn().saveFn()).toBe(true));
	expect(fixture.writeFn).toHaveBeenCalledOnce();
	const request = fixture.writeFn.mock.calls[0]?.[0];
	expect(request?.expectedRevision).toBe(1);
	const saved = ItemSchema.parse(request?.config.items[U.water]);
	expect(saved.description).toBeUndefined();
	expect(saved.interval).toEqual(fixture.item.interval);
	expect(saved.interactions).toEqual([
		{
			uid: 6004,
			on: "apply",
			selector: {
				type: "any",
			},
		},
		{
			uid: 6005,
			on: "receive",
			selector: {
				type: "any",
			},
		},
	]);
	expect(saved.production?.lines[0]).toMatchObject({
		uid: 6001,
		title: "Owned recipe",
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

it("checks published Line ownership on Save without losing the draft or its save revision", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await fixture.changeTitleFn("");
	await act(async () => readFn().saveFn());
	await fixture.changeTitleFn("Unsaved local title");
	await act(async () =>
		readFn().editFn({
			production: {
				lines: [
					{
						uid: 6003,
						title: "Local recipe",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 100,
						ui: "default",
					},
				],
			},
		}),
	);
	expect(readFn().validationIssues).toEqual([]);
	const other = ItemSchema.parse({
		...fixture.item,
		uid: 102,
		conditions: [],
		interval: undefined,
		production: {
			lines: [
				{
					uid: 6003,
					title: "Other recipe",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
					runtimeMs: 100,
					ui: "default",
				},
			],
		},
	});
	const changed = {
		...fixture.project,
		config: prepareGameConfigFn({
			...serializeGameConfigFn(fixture.project.config),
			items: {
				[U.water]: fixture.item,
				[other.uid]: other,
			},
		}),
	};
	await fixture.publishFn(changed);
	expect(readFn().value.title).toBe("Unsaved local title");
	const ownership = {
		path: [
			"production",
			"lines",
			0,
			"uid",
		],
		message: "Line UID is already owned by another Item.",
	};
	// After a failed Save, the new project-relative schema rechecks the unchanged draft.
	expect(readFn().validationIssues).toContainEqual(ownership);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	expect(readFn().validationIssues).toContainEqual(ownership);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await fixture.publishFn({
		...fixture.project,
		revision: 2,
		updatedAtMs: 2,
	});
	expect(readFn().validationIssues).toEqual([]);
	let saving: Promise<boolean> | undefined;
	await act(async () => {
		saving = readFn().saveFn();
	});
	expect(readFn().confirmation).toBeDefined();
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().confirmation?.cancelFn());
	expect(await saving).toBe(false);

	expect(readFn().value.title).toBe("Unsaved local title");
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
});
