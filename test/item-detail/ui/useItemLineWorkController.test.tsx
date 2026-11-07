// @vitest-environment jsdom
import { act } from "react";
import { expect, it } from "vitest";
import { useItemLineWorkController } from "~/item-detail/ui/useItemLineWorkController";
import { detail, line, renderItemControlFixture } from "../support/renderItemControlFixture";

const base: useItemLineWorkController.Props = {
	ownerItemId: "owner:a",
	productionUid: line.productionUid,
	jobId: "first",
	disabled: false,
};
const renderController = () => renderItemControlFixture(useItemLineWorkController, base);

it.each([
	"clearFn",
	"removeOneFn",
	"cancelJobFn",
] as const)("excludes same-stack duplicate and opposite work commands after %s", async (first) => {
	const fixture = await renderController();
	const ready = Promise.withResolvers<{
		removed: boolean;
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(ready.promise);
	await act(async () => {
		const controls = fixture.readFn();
		controls[first]();
		controls.clearFn();
		controls.removeOneFn();
		controls.cancelJobFn();
	});
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	expect(fixture.readFn().pending).toBe(true);
	await act(async () =>
		ready.resolve({
			removed: true,
		}),
	);
	expect(fixture.readFn().pending).toBe(false);
});

it("uses the latest exact request and refuses to cancel a replacement job before React renders", async () => {
	const fixture = await renderController();
	fixture.fixture.requestFn.mockResolvedValue({
		removed: true,
	});
	await act(async () => {
		const old = fixture.readFn();
		fixture.publishFn({
			...detail,
			lines: [
				{
					...line,
					work: {
						...line.work,
						lastQueueRequestId: "latest",
					},
				},
			],
		});
		old.removeOneFn();
	});
	expect(fixture.fixture.requestFn.mock.calls[0]?.[0]).toEqual({
		op: "production.removeQueuedRequest",
		payload: {
			origin: {
				kind: "detail",
				watchId: 1,
			},
			ownerItemId: "owner:a",
			queueRequestId: "latest",
		},
	});
	await act(async () => {
		const old = fixture.readFn();
		fixture.publishFn({
			...detail,
			lines: [
				{
					...line,
					work: {
						...line.work,
						jobId: "replacement",
					},
					controls: {
						...line.controls,
						canClear: false,
						canRemoveLast: false,
					},
				},
			],
		});
		old.cancelJobFn();
		old.clearFn();
		old.removeOneFn();
	});
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	await act(async () => fixture.publishFn(detail));
	await fixture.renderFn({
		...base,
		jobId: undefined,
	});
	await act(async () => {
		fixture.readFn().clearFn();
		fixture.readFn().cancelJobFn();
	});
	expect(fixture.fixture.requestFn.mock.calls[1]?.[0]).toEqual({
		op: "production.clearQueue",
		payload: {
			origin: {
				kind: "detail",
				watchId: 1,
			},
			ownerItemId: "owner:a",
			productionUid: line.productionUid,
		},
	});
});

it("retains an exact accepted Stop across job/metadata/disabled changes and allows a rejected command to retry", async () => {
	const fixture = await renderController();
	const ready = Promise.withResolvers<{
		cancelled: boolean;
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(ready.promise).mockResolvedValue({
		removedQueueRequestIds: [],
	});
	await act(async () => fixture.readFn().cancelJobFn());
	await act(async () =>
		fixture.publishFn({
			...detail,
			lines: [
				{
					...line,
					work: {
						...line.work,
						jobId: "next",
					},
				},
			],
		}),
	);
	fixture.wrapMetadataFn();
	await fixture.renderFn({
		...base,
		jobId: "next",
		disabled: true,
	});
	await fixture.renderFn({
		...base,
		jobId: "next",
	});
	await act(async () => {
		fixture.readFn().clearFn();
		fixture.readFn().cancelJobFn();
	});
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	expect(fixture.fixture.requestFn.mock.calls[0]?.[0]).toMatchObject({
		op: "production.cancelJob",
		payload: {
			jobId: "first",
		},
	});
	await act(async () =>
		ready.reject({
			code: "owner-unavailable",
			message: "Owner moved.",
		}),
	);
	await act(async () => fixture.readFn().clearFn());
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(2);
});

it("retires stored callbacks on owner, line, job, disabled, session changes and unmount", async () => {
	const fixture = await renderController();
	for (const props of [
		{
			...base,
			ownerItemId: "other",
		},
		{
			...base,
			productionUid: "other",
		},
		{
			...base,
			jobId: "next",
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
		const old = fixture.readFn();
		await fixture.renderFn(props);
		await act(async () => {
			old.clearFn();
			old.removeOneFn();
			old.cancelJobFn();
		});
		expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
		await fixture.renderFn(base);
	}
	const old = fixture.readFn();
	const previous = fixture.fixture;
	fixture.replaceGameFn();
	await fixture.renderFn();
	await act(async () => {
		old.clearFn();
		old.cancelJobFn();
	});
	expect(previous.requestFn).not.toHaveBeenCalled();
	const last = fixture.readFn();
	await fixture.unmountFn();
	await act(async () => {
		last.clearFn();
		last.removeOneFn();
		last.cancelJobFn();
	});
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
});

it("does not let a late old-session reply unlock a successor command", async () => {
	const fixture = await renderController();
	const oldReady = Promise.withResolvers<{
		cancelled: boolean;
	}>();
	const nextReady = Promise.withResolvers<{
		removedQueueRequestIds: string[];
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(oldReady.promise);
	await act(async () => fixture.readFn().cancelJobFn());
	fixture.replaceGameFn().requestFn.mockReturnValueOnce(nextReady.promise);
	await fixture.renderFn();
	await act(async () => fixture.readFn().clearFn());
	await act(async () =>
		oldReady.resolve({
			cancelled: true,
		}),
	);
	expect(fixture.readFn().pending).toBe(true);
	await act(async () => {
		fixture.readFn().clearFn();
		fixture.readFn().cancelJobFn();
	});
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	await act(async () =>
		nextReady.resolve({
			removedQueueRequestIds: [],
		}),
	);
	expect(fixture.readFn().pending).toBe(false);
});
