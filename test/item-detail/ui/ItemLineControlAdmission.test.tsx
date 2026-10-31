import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { expect, it } from "vitest";

import { applyOutcomeRollFx } from "~/outcome/fx/applyOutcomeRollFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";

import { setLineSelectionFx } from "~/line-execution/fx/setLineSelectionFx";
import { cancelItemJobFx } from "~/line-execution/fx/cancelItemJobFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { setup } from "./ItemLineControlAdmission.test/fixture";

it.each([
	{
		ui: "simple",
		blocker: "disable",
	},
	{
		ui: "direct",
		blocker: "hide",
	},
] as const)(
	"retires the Simple-line action when $ui Default becomes $blocker, preserving only visible blocking hints",
	async ({ ui, blocker }) => {
		const hint = "Find the missing flag first.";
		const f = await setup({
			ui,
			blocker,
			lineUi: "simple",
			hint,
		});
		await f.renderFn();
		const button = f.buttonFn('[data-ui="ItemSimpleDefaultAction"]');
		expect(button.textContent).toBe("Main");
		expect(f.container.querySelector('[data-ui="ItemProductionRow"]')).toBeNull();
		expect(f.container.textContent).not.toContain("Alternate");
		await act(async () => {
			const blocked = f.activateRuleFn();
			button.click();
			expect(f.game.getSnapshotFn()).toBe(blocked);
		});
		const action = f.container.querySelector<HTMLButtonElement>(
			'[data-ui="ItemSimpleDefaultAction"]',
		);
		if (blocker === "hide") {
			expect(action).toBeNull();
		} else {
			expect(action?.disabled).toBe(true);
		}
		expect(
			f.container.querySelector('[data-ui="ItemSimpleDefaultBlockingHint"]')?.textContent,
		).toBe(blocker === "hide" ? undefined : hint);
		expect(f.game.getSnapshotFn().jobQueue).toHaveLength(0);
	},
);

it.each([
	"default",
	"job",
] as const)(
	"rejects a retained Simple start after %s supersession before React publication",
	async (supersession) => {
		const f = await setup({
			ui: "simple",
			lineUi: "simple",
		});
		await f.renderFn();
		const button = f.buttonFn('[data-ui="ItemSimpleDefaultAction"]');
		await act(async () => {
			Effect.runSync(
				f.game.runFx(
					supersession === "default"
						? setLineSelectionFx({
								ownerItemId: f.ownerId,
								productionUid: "production:alternate",
								selection: "default",
							}).pipe(Effect.asVoid)
						: startLineFx({
								ownerItemId: f.ownerId,
								executionUid: readLineExecutionUidFn({
									type: "production",
									uid: "production:main",
								}),
							}).pipe(Effect.asVoid),
				),
			);
			const superseded = f.game.getSnapshotFn();
			expect(button.isConnected).toBe(true);
			expect(button.disabled).toBe(false);
			button.click();
			expect(f.game.getSnapshotFn()).toBe(superseded);
		});
		expect(f.game.getSnapshotFn().jobQueue).toHaveLength(0);
		if (supersession === "default") {
			expect(f.buttonFn('[data-ui="ItemSimpleDefaultAction"]').textContent).toBe("Alternate");
			expect(
				f.container
					.querySelector('[data-ui="ItemSimpleDefaultLine"]')
					?.getAttribute("data-line-uid"),
			).toBe(
				readLineExecutionUidFn({
					type: "production",
					uid: "production:alternate",
				}),
			);
		} else {
			expect(f.game.getSnapshotFn().jobs).toHaveLength(1);
			expect(
				f.container.querySelector<HTMLButtonElement>('[data-ui="ItemSimpleDefaultAction"]')
					?.disabled,
			).toBe(true);
		}
	},
);

it("rejects connected Make, Input, Default and Clear intents superseded before React publication", async () => {
	for (const supersession of [
		"disable",
		"hide",
		"default",
	] as const) {
		const f = await setup(
			supersession === "default"
				? {
						ui: "simple",
					}
				: {
						blocker: supersession,
					},
		);
		await Effect.runPromise(
			f.game.runFx(
				enqueueLineFx({
					ownerItemId: f.ownerId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "production:main",
					}),
				}),
			),
		);
		await f.renderFn();
		const input = f.buttonFn('[data-ui="ItemLineInputControl"]');
		const select =
			supersession === "default"
				? undefined
				: f.buttonFn('[data-action="toggle default production line"]');
		const clear =
			supersession === "default" ? undefined : f.buttonFn('[data-ui="ItemLineClear"]');
		const make =
			supersession === "default"
				? f.buttonFn('[data-ui="ItemSimpleDefaultAction"]')
				: input.closest<HTMLElement>('[data-ui="ItemProductionRow"]')!;
		await act(async () => {
			if (supersession === "default")
				Effect.runSync(
					f.game.runFx(
						setLineSelectionFx({
							ownerItemId: f.ownerId,
							productionUid: "production:alternate",
							selection: "default",
						}),
					),
				);
			else f.activateRuleFn();
			const superseded = f.game.getSnapshotFn();
			for (const control of [
				input,
				select,
				clear,
			]) {
				if (control === undefined) continue;
				expect(control.isConnected).toBe(true);
				expect(control.disabled).toBe(false);
			}
			input.click();
			input.dispatchEvent(
				new MouseEvent("contextmenu", {
					bubbles: true,
				}),
			);
			select?.click();
			clear?.click();
			clear?.dispatchEvent(
				new MouseEvent("contextmenu", {
					bubbles: true,
				}),
			);
			make.click();
			expect(f.game.getSnapshotFn()).toBe(superseded);
		});
		const runtime = f.game.getSnapshotFn();
		expect(runtime.items.some((item) => item.location.scope === "delivery")).toBe(false);
		expect(runtime.items.find((item) => item.id === f.oreId)?.location.scope).toBe("input");
		expect(runtime.jobQueue).toHaveLength(1);
		expect(runtime.defaultProductionByOwnerItemId[f.ownerId]).toBe(
			supersession === "default" ? "production:alternate" : undefined,
		);
	}
});

it("preserves exact accepted Job/material when connected Stop is superseded before React publication", async () => {
	for (const supersession of [
		"disable",
		"hide",
	] as const) {
		const f = await setup({
			blocker: supersession,
		});
		await Effect.runPromise(
			f.game.runFx(
				startLineFx({
					ownerItemId: f.ownerId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "production:main",
					}),
				}),
			),
		);
		const job = f.game.getSnapshotFn().jobs[0]!;
		expect(
			f.game.getSnapshotFn().items.find((item) => item.id === f.oreId)?.location.scope,
		).toBe("job");
		await f.renderFn();
		const stop = f.buttonFn('[data-ui="ItemLineAbort"]');
		await act(async () => {
			f.activateRuleFn();
			const superseded = f.game.getSnapshotFn();
			const validity = f.game.readFn(
				checkRuntimeFx({
					runtime: superseded,
				}),
			);
			if (validity._tag === "Failure") throw validity.cause;
			expect(validity.value.issues).toEqual([]);
			expect(stop.isConnected).toBe(true);
			expect(stop.disabled).toBe(false);
			stop.click();
			expect(f.game.getSnapshotFn()).toBe(superseded);
		});
		expect(f.game.getSnapshotFn().jobs).toEqual([
			job,
		]);
		expect(
			f.game.getSnapshotFn().items.find((item) => item.id === f.oreId)?.location.scope,
		).toBe("job");
		// UI supersession never changes direct exact-job cancellation semantics.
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
	}
});

it("keeps accepted Stop and Clear usable after a later Influence overflows new work duration", async () => {
	const f = await setup({
		blocker: "duration-overflow",
	});
	await Effect.runPromise(
		f.game.runFx(
			startLineFx({
				ownerItemId: f.ownerId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "production:main",
				}),
			}),
		),
	);
	await Effect.runPromise(
		f.game.runFx(
			enqueueLineFx({
				ownerItemId: f.ownerId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "production:main",
				}),
			}),
		),
	);
	const capturedJob = {
		...f.game.getSnapshotFn().jobs[0]!,
	};
	const pendingRequest = f.game.getSnapshotFn().jobQueue[0]!;
	expect(capturedJob).toMatchObject({
		durationMs: 1000,
		remainingMs: 1000,
	});
	await f.renderFn();
	const row = f
		.buttonFn('[data-ui="ItemLineAbort"]')
		.closest<HTMLElement>('[data-ui="ItemProductionRow"]')!;
	expect(row.getAttribute("data-ui-clickable")).toBe("true");
	await act(async () => {
		f.activateRuleFn();
	});
	const overflowed = f.game.getSnapshotFn();
	expect(overflowed.jobs).toEqual([
		capturedJob,
	]);
	expect(overflowed.jobQueue).toEqual([
		pendingRequest,
	]);
	expect(row.getAttribute("data-ui-clickable")).toBe("false");
	f.buttonFn('[data-ui="ItemLineAbort"]');
	const clear = f.buttonFn('[data-ui="ItemLineClear"]');
	await act(async () => {
		row.click();
		expect(f.game.getSnapshotFn()).toBe(overflowed);
		clear.click();
	});
	expect(f.game.getSnapshotFn().jobQueue).toEqual([]);
	expect(f.game.getSnapshotFn().jobs).toEqual([
		capturedJob,
	]);
	expect(f.game.getSnapshotFn().items.find((item) => item.id === f.oreId)?.location.scope).toBe(
		"job",
	);
	const stop = f.buttonFn('[data-ui="ItemLineAbort"]');
	await act(async () => {
		stop.click();
	});
	expect(f.game.getSnapshotFn().jobs).toEqual([]);
	expect(f.game.getSnapshotFn().items.some((item) => item.id === f.oreId)).toBe(false);
});

it("rejects connected Stop after a valid Space outcome closes Detail before React publication", async () => {
	const f = await setup();
	await Effect.runPromise(
		f.game.runFx(
			startLineFx({
				ownerItemId: f.ownerId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "production:main",
				}),
			}),
		),
	);
	const job = f.game.getSnapshotFn().jobs[0]!;
	await f.renderFn();
	const stop = f.buttonFn('[data-ui="ItemLineAbort"]');
	await act(async () => {
		Effect.runSync(
			f.game.runFx(
				modifyRuntimeFx((runtime) =>
					applyOutcomeRollFx({
						runtime,
						ownershipRuntime: runtime,
						roll: {
							origin: {
								scope: "board",
								space: readSpaceInstanceIdFn({
									spaceUid: "initial",
								}),
								position: {
									x: 0,
									y: 0,
								},
							},
							outcome: [
								{
									type: "space",
									space: readSpaceInstanceIdFn({
										spaceUid: "elsewhere",
									}),
									spaceUid: "elsewhere",
								},
							],
						},
					}).pipe(
						Effect.flatMap((result) =>
							result.type === "block"
								? Effect.fail(result.error)
								: Effect.succeed([
										undefined,
										result.runtime,
									] as const),
						),
					),
				),
			),
		);
		const navigated = f.game.getSnapshotFn();
		expect(navigated.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "elsewhere",
			}),
		);
		expect(navigated.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "initial",
			})]: "initial",
			[readSpaceInstanceIdFn({
				spaceUid: "elsewhere",
			})]: "elsewhere",
		});
		const validity = f.game.readFn(
			checkRuntimeFx({
				runtime: navigated,
			}),
		);
		if (validity._tag === "Failure") throw validity.cause;
		expect(validity.value.issues).toEqual([]);
		expect(f.readControlFn().readPhaseFn()).toBe("exiting");
		expect(stop.isConnected).toBe(true);
		expect(stop.disabled).toBe(false);
		stop.click();
		expect(f.game.getSnapshotFn()).toBe(navigated);
	});
	expect(f.game.getSnapshotFn().jobs).toEqual([
		job,
	]);
	expect(f.game.getSnapshotFn().items.find((item) => item.id === f.oreId)?.location.scope).toBe(
		"job",
	);
});
