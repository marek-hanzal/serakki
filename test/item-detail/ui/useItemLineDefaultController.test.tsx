// @vitest-environment jsdom
import { act } from "react";
import { expect, it } from "vitest";
import { useItemLineDefaultController } from "~/item-detail/ui/useItemLineDefaultController";
import { detail, line, renderItemControlFixture } from "../support/renderItemControlFixture";

const base: useItemLineDefaultController.Props = {
	ownerItemId: "owner:a",
	executionUid: line.executionUid,
	productionUid: line.productionUid,
	authoredDefault: true,
	disabled: false,
};
const renderController = () => renderItemControlFixture(useItemLineDefaultController, base);

it("uses the newest projected Default before React renders it, independently of queue capacity", async () => {
	const fixture = await renderController();
	fixture.fixture.requestFn.mockResolvedValue({
		selectedExecutionUid: null,
	});
	expect(fixture.readFn().selected).toBe(true);
	await act(async () => {
		const toggleFn = fixture.readFn().toggleFn;
		fixture.publishFn({
			...detail,
			lines: [
				{
					...line,
					selectedDefault: false,
				},
			],
		});
		toggleFn();
	});
	expect(fixture.fixture.requestFn.mock.calls[0]?.[0]).toEqual({
		op: "production.setDefault",
		payload: {
			origin: {
				kind: "detail",
				watchId: 1,
			},
			ownerItemId: "owner:a",
			executionUid: line.executionUid,
			selected: true,
		},
	});
	expect(fixture.readFn().selected).toBe(false);
});

it("blocks absent or unavailable controls before their previous pixels retire", async () => {
	const fixture = await renderController();
	for (const next of [
		null,
		{
			...detail,
			lines: [
				{
					...line,
					controls: {
						...line.controls,
						canSelectDefault: false,
					},
				},
			],
		},
	]) {
		await act(async () => fixture.publishFn(detail));
		await act(async () => {
			const toggleFn = fixture.readFn().toggleFn;
			fixture.publishFn(next);
			toggleFn();
		});
		expect(fixture.readFn().disabled).toBe(true);
	}
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
});

it("keeps one accepted selection through metadata/disabled changes and allows retry after rejection", async () => {
	const fixture = await renderController();
	const ready = Promise.withResolvers<{
		selectedExecutionUid: string | null;
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(ready.promise).mockResolvedValue({
		selectedExecutionUid: null,
	});
	await act(async () => {
		const toggleFn = fixture.readFn().toggleFn;
		toggleFn();
		toggleFn();
	});
	fixture.wrapMetadataFn();
	await fixture.renderFn({
		...base,
		disabled: true,
	});
	await fixture.renderFn(base);
	expect(fixture.readFn().pending).toBe(true);
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	await act(async () =>
		ready.reject({
			code: "control-unavailable",
			message: "Control changed.",
		}),
	);
	expect(fixture.readFn().pending).toBe(false);
	await act(async () => fixture.readFn().toggleFn());
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(2);
});

it("retires stored callbacks on line, owner, disabled, session changes and unmount", async () => {
	const fixture = await renderController();
	for (const props of [
		{
			...base,
			executionUid: "other",
		},
		{
			...base,
			ownerItemId: "other",
		},
		{
			...base,
			disabled: true,
		},
		{
			...base,
			ownerItemId: undefined,
		},
	]) {
		const retained = fixture.readFn().toggleFn;
		await fixture.renderFn(props);
		await act(async () => retained());
		expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
		await fixture.renderFn(base);
	}
	const retained = fixture.readFn().toggleFn;
	const old = fixture.fixture;
	fixture.replaceGameFn();
	await fixture.renderFn();
	await act(async () => retained());
	expect(old.requestFn).not.toHaveBeenCalled();
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
	const last = fixture.readFn().toggleFn;
	await fixture.unmountFn();
	await act(async () => last());
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
});

it("does not let a late old-session reply unlock its successor's pending selection", async () => {
	const fixture = await renderController();
	const oldReady = Promise.withResolvers<{
		selectedExecutionUid: string | null;
	}>();
	const nextReady = Promise.withResolvers<{
		selectedExecutionUid: string | null;
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(oldReady.promise);
	await act(async () => fixture.readFn().toggleFn());
	fixture.replaceGameFn().requestFn.mockReturnValueOnce(nextReady.promise);
	await fixture.renderFn();
	await act(async () => fixture.readFn().toggleFn());
	await act(async () =>
		oldReady.resolve({
			selectedExecutionUid: null,
		}),
	);
	expect(fixture.readFn().pending).toBe(true);
	await act(async () => fixture.readFn().toggleFn());
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	await act(async () =>
		nextReady.resolve({
			selectedExecutionUid: null,
		}),
	);
	expect(fixture.readFn().pending).toBe(false);
});
