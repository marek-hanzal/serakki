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

it("excludes same-stack duplicate Stop commands", async () => {
	const fixture = await renderController();
	const ready = Promise.withResolvers<{
		cancelled: boolean;
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(ready.promise);
	await act(async () => {
		const controls = fixture.readFn();
		controls.cancelJobFn();
		controls.cancelJobFn();
	});
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	expect(fixture.readFn().pending).toBe(true);
	await act(async () =>
		ready.resolve({
			cancelled: true,
		}),
	);
	expect(fixture.readFn().pending).toBe(false);
});

it("refuses to cancel a replacement or missing Job before React renders", async () => {
	const fixture = await renderController();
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
				},
			],
		});
		old.cancelJobFn();
	});
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
	await act(async () => fixture.publishFn(detail));
	await fixture.renderFn({
		...base,
		jobId: undefined,
	});
	await act(async () => fixture.readFn().cancelJobFn());
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
});

it("retains an accepted Stop across metadata changes and allows a rejected command to retry", async () => {
	const fixture = await renderController();
	const ready = Promise.withResolvers<{
		cancelled: boolean;
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(ready.promise).mockResolvedValue({
		cancelled: true,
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
	await act(async () => fixture.readFn().cancelJobFn());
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
	await act(async () => fixture.readFn().cancelJobFn());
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
		await act(async () => old.cancelJobFn());
		expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
		await fixture.renderFn(base);
	}
	const old = fixture.readFn();
	const previous = fixture.fixture;
	fixture.replaceGameFn();
	await fixture.renderFn();
	await act(async () => old.cancelJobFn());
	expect(previous.requestFn).not.toHaveBeenCalled();
	const last = fixture.readFn();
	await fixture.unmountFn();
	await act(async () => last.cancelJobFn());
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
});

it("does not let a late old-session reply unlock a successor command", async () => {
	const fixture = await renderController();
	const oldReady = Promise.withResolvers<{
		cancelled: boolean;
	}>();
	const nextReady = Promise.withResolvers<{
		cancelled: boolean;
	}>();
	fixture.fixture.requestFn.mockReturnValueOnce(oldReady.promise);
	await act(async () => fixture.readFn().cancelJobFn());
	fixture.replaceGameFn().requestFn.mockReturnValueOnce(nextReady.promise);
	await fixture.renderFn();
	await act(async () => fixture.readFn().cancelJobFn());
	await act(async () =>
		oldReady.resolve({
			cancelled: true,
		}),
	);
	expect(fixture.readFn().pending).toBe(true);
	await act(async () => fixture.readFn().cancelJobFn());
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	await act(async () =>
		nextReady.resolve({
			cancelled: true,
		}),
	);
	expect(fixture.readFn().pending).toBe(false);
});
