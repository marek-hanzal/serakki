// @vitest-environment jsdom
import { cleanupFn, firstPath, mountFn, secondPath } from "./NotFound.diagnostic.test/fixture";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

afterEach(cleanupFn);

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
