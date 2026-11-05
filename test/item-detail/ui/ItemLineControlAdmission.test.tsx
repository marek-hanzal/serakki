// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { expect, it } from "vitest";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { alternateLine, board, mainLine, setup } from "./ItemLineControlAdmission.test/fixture";

it.each([
	"unavailable",
	"hidden",
] as const)(
	"retires a connected Simple action when the Worker projects %s and shows only the supplied hint",
	async (blocker) => {
		const f = await setup({
			ui: "simple-production",
			lineUi: "simple",
		});
		await f.renderFn();
		const action = f.buttonFn('[data-ui="ItemSimpleDefaultAction"]');
		const disabled = {
			...mainLine,
			enabled: false,
			queueReady: false,
			playReady: false,
			blockingHint:
				blocker === "unavailable"
					? {
							hint: "Find the missing flag first.",
							conditionUid: "hint",
						}
					: undefined,
		};
		await act(async () => {
			f.publishDetailFn({
				...f.readDetailFn(),
				defaultLine: disabled,
				lines:
					blocker === "hidden"
						? []
						: [
								disabled,
							],
			});
			expect(action.disabled).toBe(false);
			action.click();
		});
		expect(f.requestFn).not.toHaveBeenCalled();
		const current = f.container.querySelector<HTMLButtonElement>(
			'[data-ui="ItemSimpleDefaultAction"]',
		);
		if (blocker === "hidden") expect(current).toBeNull();
		else expect(current?.disabled).toBe(true);
		expect(
			f.container.querySelector('[data-ui="ItemSimpleDefaultBlockingHint"]')?.textContent,
		).toBe(blocker === "hidden" ? undefined : "Find the missing flag first.");
	},
);

it.each([
	"default",
	"job",
] as const)(
	"rejects a retained Simple start after projected %s changes before React publication",
	async (supersession) => {
		const f = await setup({
			ui: "simple-production",
			lineUi: "simple",
		});
		await f.renderFn();
		const action = f.buttonFn('[data-ui="ItemSimpleDefaultAction"]');
		await act(async () => {
			const detail = f.readDetailFn();
			f.publishDetailFn(
				supersession === "default"
					? {
							...detail,
							defaultExecutionUid: alternateLine.executionUid,
							defaultLine: alternateLine,
							lines: [
								alternateLine,
							],
						}
					: {
							...detail,
							activeJob: {
								jobId: "job:new",
								remainingMs: 800,
								durationMs: 1000,
							},
						},
			);
			expect(action.disabled).toBe(false);
			action.click();
		});
		expect(f.requestFn).not.toHaveBeenCalled();
	},
);

it.each([
	"unavailable",
	"hidden",
	"watch",
] as const)(
	"rejects connected Make, Input, Default and Clear after %s supersedes their displayed projection",
	async (supersession) => {
		const queued = {
			...mainLine,
			controls: {
				...mainLine.controls,
				canClear: true,
				canRemoveLast: true,
			},
			work: {
				status: "queued" as const,
				queuedCount: 1,
				firstQueueRequestId: "q1",
				lastQueueRequestId: "q1",
			},
		};
		const f = await setup({
			detail: {
				...createDetailProjectionFn("owner", "owner:1"),
				materialUid: "asset-water",
				canMake: true,
				defaultExecutionUid: queued.executionUid,
				defaultLine: queued,
				lines: [
					queued,
				],
			},
		});
		await f.renderFn();
		const input = f.buttonFn('[data-ui="ItemLineInputControl"]');
		const select = f.buttonFn('[data-action="toggle default production line"]');
		const clear = f.buttonFn('[data-ui="ItemLineClear"]');
		const row = f.container.querySelector<HTMLElement>('[data-ui="ItemProductionRow"]');
		await act(async () => {
			const detail = f.readDetailFn();
			f.publishDetailFn({
				...detail,
				watchId: supersession === "watch" ? detail.watchId + 1 : detail.watchId,
				lines:
					supersession === "hidden"
						? []
						: [
								{
									...queued,
									enabled: supersession !== "unavailable",
								},
							],
			});
			input.click();
			input.dispatchEvent(
				new MouseEvent("contextmenu", {
					bubbles: true,
				}),
			);
			select.click();
			clear.click();
			row?.click();
		});
		expect(f.requestFn).not.toHaveBeenCalled();
	},
);

it("rejects Stop for a replaced Job or Board before React removes the still connected control", async () => {
	const running = {
		...mainLine,
		controls: {
			...mainLine.controls,
			canCancel: true,
		},
		work: {
			status: "running" as const,
			queuedCount: 0,
			jobId: "job:old",
			durationMs: 1000,
			remainingMs: 800,
		},
	};
	for (const replacement of [
		"job",
		"board",
	] as const) {
		const f = await setup({
			detail: {
				...createDetailProjectionFn("owner", "owner:1"),
				materialUid: "asset-water",
				canMake: true,
				defaultExecutionUid: running.executionUid,
				defaultLine: running,
				lines: [
					running,
				],
			},
		});
		await f.renderFn();
		const stop = f.buttonFn('[data-ui="ItemLineAbort"]');
		await act(async () => {
			if (replacement === "board")
				f.publishViewFn({
					...f.game.getViewFn().view,
					board: board(2),
				});
			else
				f.publishDetailFn({
					...f.readDetailFn(),
					lines: [
						{
							...running,
							work: {
								...running.work,
								jobId: "job:new",
							},
						},
					],
				});
			expect(stop.isConnected).toBe(true);
			stop.click();
		});
		expect(f.requestFn).not.toHaveBeenCalled();
	}
});

it("keeps accepted Stop and Clear available from explicit controls even when new duration is unavailable", async () => {
	const running = {
		...mainLine,
		runtimeMs: null,
		queueReady: false,
		playReady: false,
		controls: {
			...mainLine.controls,
			canCancel: true,
			canClear: true,
			canRemoveLast: true,
		},
		work: {
			status: "running" as const,
			queuedCount: 1,
			firstQueueRequestId: "q1",
			lastQueueRequestId: "q1",
			jobId: "job:accepted",
			durationMs: 1000,
			remainingMs: 800,
		},
	};
	const f = await setup({
		detail: {
			...createDetailProjectionFn("owner", "owner:1"),
			materialUid: "asset-water",
			canMake: true,
			defaultExecutionUid: running.executionUid,
			defaultLine: running,
			lines: [
				running,
			],
		},
	});
	await f.renderFn();
	f.requestFn
		.mockResolvedValueOnce({
			cancelled: true,
		})
		.mockResolvedValueOnce({
			removedQueueRequestIds: [
				"q1",
			],
		});
	await act(async () => f.buttonFn('[data-ui="ItemLineAbort"]').click());
	await act(async () => f.buttonFn('[data-ui="ItemLineClear"]').click());
	expect(f.requestFn.mock.calls.map(([request]) => request)).toEqual([
		{
			op: "production.cancelJob",
			payload: {
				origin: {
					kind: "detail",
					watchId: 1,
				},
				ownerItemId: "owner:1",
				jobId: "job:accepted",
			},
		},
		{
			op: "production.clearQueue",
			payload: {
				origin: {
					kind: "detail",
					watchId: 1,
				},
				ownerItemId: "owner:1",
				executionUid: "opaque:main",
			},
		},
	]);
});

it("opens live and definition observations without submitting an authored Default trigger", async () => {
	const f = await setup();
	await f.renderFn();
	await act(async () =>
		Effect.runPromise(
			f.readControlFn().openItemDefinitionDetailFx({
				itemUid: "owner",
			}),
		),
	);
	expect(f.game.observeDetailFn).toHaveBeenCalledTimes(2);
	expect(f.requestFn).not.toHaveBeenCalled();
});
