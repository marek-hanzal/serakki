// @vitest-environment jsdom
import { act } from "react";
import { expect, it } from "vitest";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { useItemLineMakeController } from "~/item-detail/ui/useItemLineMakeController";
import { line, renderItemControlFixture } from "../support/renderItemControlFixture";

const base: useItemLineMakeController.Props = {
	ownerItemId: 9001,
	productionUid: line.productionUid,
	disabled: false,
};
const started = {
	jobId: 9100,
	ownerItemId: 9001,
	productionUid: line.productionUid,
};
const startRequest = (productionUid: IdSchema.Type) => ({
	op: "production.start",
	payload: {
		origin: {
			kind: "detail",
			watchId: 1,
		},
		ownerItemId: 9001,
		ownerIdentity: {
			itemUid: 101,
			location: {
				space: 1,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		productionUid,
	},
});
const renderController = () => renderItemControlFixture(useItemLineMakeController, base);

it("admits only one same-stack Make while the accepted command is waiting", async () => {
	const fixture = await renderController();
	const ready = Promise.withResolvers<typeof started>();
	fixture.fixture.requestFn.mockReturnValueOnce(ready.promise);
	await act(async () => {
		const makeFn = fixture.readFn().makeFn;
		makeFn();
		makeFn();
	});
	expect(fixture.fixture.requestFn).toHaveBeenCalledTimes(1);
	expect(fixture.readFn().pending).toBe(true);
	await act(async () => ready.resolve(started));
	expect(fixture.readFn().pending).toBe(false);
	expect(fixture.fixture.requestFn.mock.calls[0]?.[1]?.aborted).toBe(false);
});

it("retires retained Make callbacks on line, owner, disabled, session changes and unmount", async () => {
	const fixture = await renderController();
	for (const props of [
		{
			...base,
			productionUid: 202,
		},
		{
			...base,
			ownerItemId: 9002,
		},
		{
			...base,
			disabled: true,
		},
	]) {
		const retiredFn = fixture.readFn().makeFn;
		await fixture.renderFn(props);
		await act(async () => {
			retiredFn();
			if (props.disabled) fixture.readFn().makeFn();
		});
		expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
		await fixture.renderFn(base);
	}
	const retiredFn = fixture.readFn().makeFn;
	const previous = fixture.fixture;
	fixture.replaceGameFn().requestFn.mockResolvedValueOnce(started);
	await fixture.renderFn();
	await act(async () => retiredFn());
	expect(previous.requestFn).not.toHaveBeenCalled();
	expect(fixture.fixture.requestFn).not.toHaveBeenCalled();
	await act(async () => fixture.readFn().makeFn());
	expect(fixture.fixture.requestFn).toHaveBeenCalledOnce();
	expect(fixture.fixture.requestFn.mock.calls[0]?.[0]).toEqual(startRequest(base.productionUid));
	const lastFn = fixture.readFn().makeFn;
	await fixture.unmountFn();
	await act(async () => lastFn());
	expect(fixture.fixture.requestFn).toHaveBeenCalledOnce();
});

it("retains an accepted Make receipt across metadata and disabled presentation changes", async () => {
	const fixture = await renderController();
	const ready = Promise.withResolvers<typeof started>();
	fixture.fixture.requestFn.mockReturnValueOnce(ready.promise);
	await act(async () => fixture.readFn().makeFn());
	fixture.wrapMetadataFn();
	await fixture.renderFn({
		...base,
		disabled: true,
	});
	expect(fixture.readFn().pending).toBe(true);
	await act(async () => fixture.readFn().makeFn());
	expect(fixture.fixture.requestFn).toHaveBeenCalledOnce();
	await act(async () => ready.resolve(started));
	expect(fixture.readFn().pending).toBe(false);
	expect(fixture.fixture.requestFn.mock.calls[0]?.[1]?.aborted).toBe(false);
});

it("keeps a departed line's late settlement separate from its successor's pending command", async () => {
	const fixture = await renderController();
	const first = Promise.withResolvers<typeof started>();
	const second = Promise.withResolvers<typeof started>();
	fixture.fixture.requestFn
		.mockReturnValueOnce(first.promise)
		.mockReturnValueOnce(second.promise);
	await act(async () => fixture.readFn().makeFn());
	await fixture.renderFn({
		...base,
		productionUid: 202,
	});
	expect(fixture.readFn().pending).toBe(false);
	await act(async () => fixture.readFn().makeFn());
	expect(fixture.readFn().pending).toBe(true);
	await act(async () => first.resolve(started));
	expect(fixture.fixture.requestFn.mock.calls[0]?.[1]?.aborted).toBe(false);
	expect(fixture.readFn().pending).toBe(true);
	await act(async () =>
		second.resolve({
			...started,
			productionUid: 202,
		}),
	);
	expect(fixture.readFn().pending).toBe(false);
	expect(fixture.fixture.requestFn.mock.lastCall?.[0]).toEqual(startRequest(202));
});
