// @vitest-environment jsdom

import { act } from "react";
import { expect, it } from "vitest";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { board, mainLine, setup } from "./ItemLineControlAdmission.test/fixture";

it.each([
	"unavailable",
	"hidden",
] as const)(
	"retires a connected Action when the Worker projects %s and shows only the supplied hint",
	async (blocker) => {
		const f = await setup({
			ui: "action",
			lineUi: "simple",
		});
		await f.renderFn();
		const action = f.buttonFn('[data-ui="ItemActionButton"]');
		const disabled = {
			...mainLine,
			enabled: false,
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
				actionLine: disabled,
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
			'[data-ui="ItemActionButton"]',
		);
		if (blocker === "hidden") expect(current).toBeNull();
		else expect(current?.disabled).toBe(true);
		expect(f.container.querySelector('[data-ui="ItemActionBlockingHint"]')?.textContent).toBe(
			blocker === "hidden" ? undefined : "Find the missing flag first.",
		);
	},
);

it("rejects a retained Action start after a projected Job appears before React publication", async () => {
	const f = await setup({
		ui: "action",
		lineUi: "simple",
	});
	await f.renderFn();
	const action = f.buttonFn('[data-ui="ItemActionButton"]');
	await act(async () => {
		f.publishDetailFn({
			...f.readDetailFn(),
			activeJob: {
				jobId: "job:new",
				remainingMs: 800,
				durationMs: 1000,
			},
		});
		expect(action.disabled).toBe(false);
		action.click();
	});
	expect(f.requestFn).not.toHaveBeenCalled();
});

it.each([
	"unavailable",
	"hidden",
	"watch",
] as const)(
	"rejects connected Make after %s supersedes their displayed projection",
	async (supersession) => {
		const ready = {
			...mainLine,
			controls: {
				...mainLine.controls,
			},
			work: {
				status: "idle" as const,
			},
		};
		const f = await setup({
			detail: {
				...createDetailProjectionFn("owner", "owner:1"),
				materialUid: "asset-water",
				canMake: true,
				lines: [
					ready,
				],
			},
		});
		await f.renderFn();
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
									...ready,
									enabled: supersession !== "unavailable",
								},
							],
			});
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

it("keeps accepted Stop available when a new start is not ready", async () => {
	const running = {
		...mainLine,
		playReady: false,
		controls: {
			...mainLine.controls,
			canCancel: true,
		},
		work: {
			status: "running" as const,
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
			lines: [
				running,
			],
		},
	});
	await f.renderFn();
	f.requestFn.mockResolvedValueOnce({
		cancelled: true,
	});
	await act(async () => f.buttonFn('[data-ui="ItemLineAbort"]').click());
	expect(f.requestFn.mock.calls.map(([request]) => request)).toEqual([
		{
			op: "production.cancelJob",
			payload: {
				origin: {
					kind: "detail",
					watchId: 1,
				},
				ownerItemId: "owner:1",
				ownerIdentity: {
					itemUid: "owner",
					location: {
						space: "space",
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				jobId: "job:accepted",
			},
		},
	]);
});

it("opens an Item Detail observation without submitting its authored Action trigger", async () => {
	const f = await setup({
		ui: "action",
	});
	await f.renderFn();
	expect(f.game.observeDetailFn).toHaveBeenCalledExactlyOnceWith({
		kind: "instance",
		itemId: "owner:1",
	});
	expect(f.requestFn).not.toHaveBeenCalled();
});
