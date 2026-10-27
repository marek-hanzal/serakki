// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { expect, it } from "vitest";

import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { setup } from "./ItemLineControlAdmission.test/fixture";

it("rejects connected Input, Default and Clear intents after a rule-disable commit before React publication", async () => {
	const f = await setup();
	await Effect.runPromise(
		f.game.runFx(
			enqueueLineFx({
				ownerItemId: f.ownerId,
				lineUid: "main",
			}),
		),
	);
	await f.renderFn();
	const input = f.buttonFn('[data-ui="ItemLineInputControl"]');
	const select = f.buttonFn('[data-action="toggle default production line"]');
	const clear = f.buttonFn('[data-ui="ItemLineClear"]');
	await act(async () => {
		const disabledRuntime = f.disableFn();
		for (const control of [
			input,
			select,
			clear,
		]) {
			expect(control.isConnected).toBe(true);
			expect(control.disabled).toBe(false);
		}
		input.click();
		input.dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
			}),
		);
		select.click();
		clear.click();
		clear.dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
			}),
		);
		expect(f.game.getSnapshotFn()).toBe(disabledRuntime);
	});
	const runtime = f.game.getSnapshotFn();
	expect(runtime.items.some((item) => item.location.scope === "delivery")).toBe(false);
	expect(runtime.items.find((item) => item.id === f.oreId)?.location.scope).toBe("input");
	expect(runtime.jobQueue).toHaveLength(1);
	expect(runtime.defaultLineByOwnerItemId[f.ownerId]).toBeUndefined();
});

it("preserves the exact active Job and material when connected Stop races a rule-disable commit", async () => {
	const f = await setup();
	await Effect.runPromise(
		f.game.runFx(
			startLineFx({
				ownerItemId: f.ownerId,
				lineUid: "main",
			}),
		),
	);
	const job = f.game.getSnapshotFn().jobs[0]!;
	expect(f.game.getSnapshotFn().items.find((item) => item.id === f.oreId)?.location.scope).toBe(
		"job",
	);
	await f.renderFn();
	const stop = f.buttonFn('[data-ui="ItemLineAbort"]');
	await act(async () => {
		const disabledRuntime = f.disableFn();
		expect(stop.isConnected).toBe(true);
		expect(stop.disabled).toBe(false);
		stop.click();
		expect(f.game.getSnapshotFn()).toBe(disabledRuntime);
	});
	expect(f.game.getSnapshotFn().jobs).toEqual([
		job,
	]);
	expect(f.game.getSnapshotFn().items.find((item) => item.id === f.oreId)?.location.scope).toBe(
		"job",
	);
	// Direct engine cancellation retains its contract even while the UI surface is rule-disabled.
	await act(async () => {
		await Effect.runPromise(
			f.game.runFx(
				cancelItemJobFx({
					ownerItemId: f.ownerId,
					jobId: job.id,
				}),
			),
		);
	});
	expect(f.game.getSnapshotFn().jobs).toEqual([]);
	expect(f.game.getSnapshotFn().items.some((item) => item.id === f.oreId)).toBe(false);
});
