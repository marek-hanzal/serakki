// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { createFixture, projectAtom } from "./useFormController.validation.test/fixture";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => {
		const project = useAtomValue(projectAtom);
		if (project === undefined) throw new Error("Missing draft project.");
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

it("pins a first field edit before same-turn canonical publication and requires conflict consent", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	const canonical = {
		...fixture.item,
		title: "Remote title",
	};
	await fixture.publishFn(
		{
			...fixture.project,
			revision: 2,
			config: {
				...fixture.project.config,
				itemById: new Map([
					[
						canonical.uid,
						canonical,
					],
				]),
			},
		},
		() =>
			readFn().editFn({
				title: "Local title",
			}),
	);
	expect(readFn().value.title).toBe("Local title");
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = readFn().saveFn();
	});
	expect(readFn().confirmation).toBeDefined();
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().confirmation?.cancelFn());
	expect(await saving).toBe(false);
	expect(readFn().value.title).toBe("Local title");
});

it("pins initial capability edits before publication and requires conflict consent", async () => {
	const fixture = await createFixture("interval");
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	expect(readFn().value.interval).toMatchObject([
		{
			intervalMs: 5000,
			type: "sequence",
			outcome: [],
		},
	]);
	const canonical = {
		...fixture.item,
		title: "Remote title",
	};
	await fixture.publishFn({
		...fixture.project,
		revision: 2,
		config: {
			...fixture.project.config,
			itemById: new Map([
				[
					canonical.uid,
					canonical,
				],
			]),
		},
	});
	expect(readFn().value.title).toBe(fixture.item.title);
	expect(readFn().value.interval).toMatchObject([
		{
			intervalMs: 5000,
			type: "sequence",
			outcome: [],
		},
	]);
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = readFn().saveFn();
	});
	expect(readFn().confirmation).toBeDefined();
	await act(async () => readFn().confirmation?.cancelFn());
	expect(await saving).toBe(false);
	expect(fixture.writeFn).not.toHaveBeenCalled();
});

it("keeps the current Item group edits inside its draft and discards them without writing", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await act(async () =>
		readFn().editFn({
			groups: [
				6001,
			],
		}),
	);
	expect(readFn().dirty).toBe(true);
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	expect(readFn().project.config.itemById.get(fixture.item.uid)?.groups).toEqual(
		fixture.item.groups,
	);
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => fixture.unsaved.discardAllFn());
	expect(readFn().value.groups).toEqual(fixture.item.groups);
	expect(readFn().dirty).toBe(false);
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
	expect(fixture.writeFn).not.toHaveBeenCalled();
});
