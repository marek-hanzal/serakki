// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { createFixture, projectAtom } from "./useFormController.validation.test/fixture";

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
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

it("releases a manually reverted item draft to current canonical fields and save revision", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	await fixture.changeTitleFn("Local title");
	const canonical = {
		...fixture.item,
		title: "Remote title",
		description: "Remote description",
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
	expect(readFn().form.state.values.title).toBe("Local title");
	await fixture.changeTitleFn(fixture.item.title);
	expect(readFn().form.state.values).toMatchObject({
		title: canonical.title,
		description: canonical.description,
	});
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
	await fixture.changeTitleFn("Saved title");
	await act(async () => expect(await readFn().saveFn()).toBe(true));
	expect(fixture.writeFn).toHaveBeenLastCalledWith(
		expect.objectContaining({
			expectedRevision: 2,
			item: expect.objectContaining({
				title: "Saved title",
				description: "Remote description",
			}),
		}),
	);
	expect(readFn().form.state.values.title).toBe("Saved title");
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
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
		() => readFn().form.setFieldValue("title", "Local title"),
	);
	expect(readFn().form.state.values.title).toBe("Local title");
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = readFn().saveFn();
	});
	expect(readFn().confirmation).toBeDefined();
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().confirmation?.cancelFn());
	expect(await saving).toBe(false);
	expect(readFn().form.state.values.title).toBe("Local title");
});

it("pins initial capability edits before publication can replace their native Form", async () => {
	const fixture = await createFixture("lifetime");
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	expect(readFn().form.state.values.lifetime).toEqual({
		type: "sequence",
		durationMs: 900_000,
		outcome: [],
	});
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
	expect(readFn().form.state.values.title).toBe(fixture.item.title);
	expect(readFn().form.state.values.lifetime).toEqual({
		type: "sequence",
		durationMs: 900_000,
		outcome: [],
	});
	await act(async () =>
		readFn().form.setFieldValue("lifetime.outcome", [
			{
				type: "remove",
			},
		]),
	);
	let saving!: Promise<boolean>;
	await act(async () => {
		saving = readFn().saveFn();
	});
	expect(readFn().confirmation).toBeDefined();
	await act(async () => readFn().confirmation?.cancelFn());
	expect(await saving).toBe(false);
	expect(fixture.writeFn).not.toHaveBeenCalled();
});

it("rejects retained save and discard callbacks after pristine native Form replacement", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	const previous = readFn();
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
	expect(readFn().form).not.toBe(previous.form);
	await fixture.changeTitleFn("Successor draft");
	await act(async () => {
		expect(await previous.saveFn()).toBe(false);
		previous.discardFn();
	});
	expect(readFn().form.state.values.title).toBe("Successor draft");
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	expect(fixture.writeFn).not.toHaveBeenCalled();
});

it("keeps sibling-only group edits inside the Item draft and discards them without writing", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const sibling = {
		...fixture.item,
		uid: "sibling",
		title: "Sibling",
	};
	await fixture.publishFn({
		...fixture.project,
		revision: 2,
		config: {
			...fixture.project.config,
			itemById: new Map(fixture.project.config.itemById).set(sibling.uid, sibling),
		},
	});
	const readFn = fixture.readControllerFn;
	await act(async () =>
		readFn().form.setFieldValue("groupMembershipChanges", {
			sibling: [
				"Resources",
			],
		}),
	);
	expect(readFn().isDirty).toBe(true);
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
	expect(readFn().project.config.itemById.get(sibling.uid)?.groups).toBeUndefined();
	expect(fixture.writeFn).not.toHaveBeenCalled();
	await act(async () => readFn().discardFn());
	expect(readFn().form.state.values.groupMembershipChanges).toEqual({});
	expect(readFn().isDirty).toBe(false);
	expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
	expect(fixture.writeFn).not.toHaveBeenCalled();
});
