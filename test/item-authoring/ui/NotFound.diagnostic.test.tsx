// @vitest-environment jsdom
import { cleanupFn, firstPath, mountFn, secondPath } from "./NotFound.diagnostic.test/fixture";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(cleanupFn);
it("keeps each missing UID and its exact observed project publication together", async () => {
	const f = await mountFn();
	expect(f.records).toHaveLength(1);
	expect(f.records[0]?.data).toEqual({
		projectId: "not-found-a",
		itemUid: "missing-a",
		visibleRevision: 1,
		itemCount: 1,
		pathname: firstPath,
	});
	const itemById = new Map(f.project.config.itemById);
	itemById.clear();
	await f.replaceFn({
		...f.project,
		config: {
			...f.project.config,
			itemById,
		},
	});
	expect(f.records).toHaveLength(2);
	expect(f.records[1]?.data).toEqual({
		projectId: "not-found-a",
		itemUid: "missing-a",
		visibleRevision: 1,
		itemCount: 0,
		pathname: firstPath,
	});
	await act(async () =>
		f.router.navigate({
			href: firstPath.replace("missing-a", "missing-next"),
		}),
	);
	expect(f.records.at(-1)?.data).toEqual({
		projectId: "not-found-a",
		itemUid: "missing-next",
		visibleRevision: 1,
		itemCount: 0,
		pathname: firstPath.replace("missing-a", "missing-next"),
	});
	expect(f.records[0]?.data).toMatchObject({
		itemUid: "missing-a",
		itemCount: 1,
	});
});

it("does not pair a pending destination pathname with the still-visible source UID and publication", async () => {
	const gate = Promise.withResolvers<void>();
	const f = await mountFn(() => gate.promise);
	let pending: Promise<void> | undefined;
	try {
		await act(async () => {
			pending = f.router.navigate({
				href: secondPath,
			});
		});
		await vi.waitFor(() => expect(f.router.state.status).toBe("pending"));
		expect(document.querySelector('[data-ui="EditorItemNotFound"]')?.textContent).toContain(
			"missing-a",
		);
		expect(f.records.map((record) => record.data)).toEqual([
			{
				projectId: "not-found-a",
				itemUid: "missing-a",
				visibleRevision: 1,
				itemCount: 1,
				pathname: firstPath,
			},
		]);
	} finally {
		gate.resolve();
		await act(async () => pending);
	}
	expect(f.records.at(-1)?.data).toEqual({
		projectId: "not-found-b",
		itemUid: "missing-b",
		visibleRevision: 2,
		itemCount: 1,
		pathname: secondPath,
	});
});
