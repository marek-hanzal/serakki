import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { expect, it } from "vitest";

import { applyOutcomeRollFx } from "~/outcome/fx/applyOutcomeRollFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";

import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { setup } from "./ItemLineControlAdmission.test/fixture";

it.each([
	{
		ui: "simple-production",
		blocker: "disable",
	},
	{
		ui: "simple-production",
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
			ui: "simple-production",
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
								executionUid: readItemLineUseUidFn({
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
				readItemLineUseUidFn({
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
						ui: "simple-production",
					}
				: {
						blocker: supersession,
					},
		);
		await Effect.runPromise(
			f.game.runFx(
				enqueueLineFx({
					ownerItemId: f.ownerId,
					executionUid: readItemLineUseUidFn({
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
					executionUid: readItemLineUseUidFn({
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
				executionUid: readItemLineUseUidFn({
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
				executionUid: readItemLineUseUidFn({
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
				executionUid: readItemLineUseUidFn({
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

it.each([
	"binding",
	"capability",
] as const)(
	"keeps a hydrated accepted Job visible and stoppable after removing its %s",
	async (detachedProduction) => {
		const f = await setup({
			detachedProduction,
		});
		const before = f.game.getSnapshotFn();
		const job = before.jobs[0];
		if (job === undefined) throw new Error("Expected hydrated ready Job.");
		expect(job).toMatchObject({
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "production:main",
			}),
			lineUid: "main",
			durationMs: 1000,
			remainingMs: 0,
		});
		const validity = f.game.readFn(
			checkRuntimeFx({
				runtime: before,
			}),
		);
		if (validity._tag === "Failure") throw validity.cause;
		expect(validity.value.issues).toEqual([]);
		const completion = f.game.readFn(
			attemptJobCompletionFx({
				jobId: job.id,
				runtime: before,
			}),
		);
		if (completion._tag === "Failure") throw completion.cause;
		expect(completion.value.type).toBe("blocked");
		expect(completion.value.runtime).toBe(before);
		const queue = f.game.readFn(
			readItemDetailQueueFx({
				itemId: f.ownerId,
				runtime: before,
			}),
		);
		if (queue._tag === "Failure") throw queue.cause;
		expect(queue.value).toMatchObject({
			kind: "available",
			active: [
				{
					jobId: job.id,
					executionUid: job.executionUid,
					status: "awaiting-outcome",
				},
			],
		});
		const defaultSelection = {
			...before.defaultProductionByOwnerItemId,
		};
		expect(defaultSelection[f.ownerId]).toBe(
			detachedProduction === "capability" ? undefined : "production:alternate",
		);
		const enqueue = await Effect.runPromiseExit(
			f.game.runFx(
				enqueueLineFx({
					ownerItemId: f.ownerId,
					executionUid: job.executionUid,
				}),
			),
		);
		expect(enqueue._tag).toBe("Failure");
		expect(f.game.getSnapshotFn()).toBe(before);
		await f.renderFn();
		const stop = f.buttonFn('[data-ui="ItemDetachedJob"] [data-ui="ItemLineAbort"]');
		const row = stop.closest<HTMLElement>('[data-ui="ItemProductionRow"]');
		expect(row?.getAttribute("data-line-uid")).toBe(job.executionUid);
		expect(row?.getAttribute("data-ui-clickable")).toBe("false");
		expect(
			row?.querySelector('[data-ui="ItemLineActiveCount"]')?.getAttribute("data-ui-running"),
		).toBe("false");
		expect(row?.textContent).toContain("Main");
		expect(row?.querySelector('[data-action="toggle default production line"]')).toBeNull();
		await act(async () => stop.click());
		expect(f.game.getSnapshotFn().jobs).toEqual([]);
		expect(f.game.getSnapshotFn().defaultProductionByOwnerItemId).toEqual(defaultSelection);
		expect(f.game.getSnapshotFn().items.some((item) => item.id === f.oreId)).toBe(false);
	},
);

it("keeps captured work and its paid inputs separate from a retargeted Production, including a hidden replacement", async () => {
	const f = await setup({
		detachedProduction: "retarget",
	});
	const before = f.game.getSnapshotFn();
	const job = before.jobs[0];
	if (job === undefined) throw new Error("Expected the hydrated original Job.");
	const validity = f.game.readFn(
		checkRuntimeFx({
			runtime: before,
		}),
	);
	if (validity._tag === "Failure") throw validity.cause;
	expect(validity.value.issues).toEqual([]);
	const queue = f.game.readFn(
		readItemDetailQueueFx({
			itemId: f.ownerId,
			runtime: before,
		}),
	);
	if (queue._tag === "Failure") throw queue.cause;
	expect(queue.value).toMatchObject({
		kind: "available",
		active: [
			{
				jobId: job.id,
				lineUid: "main",
			},
		],
	});
	await f.renderFn();
	const retained = f.container.querySelector('[data-ui="ItemDetachedJob"]');
	expect(retained?.textContent).toContain("Main");
	expect(
		retained?.querySelector('[data-ui="ItemCounterInput"][data-ui-paid="true"]')?.textContent,
	).toContain("−2");
	expect(
		f.container.querySelector(
			`[data-ui="ItemLinePresence"] [data-line-uid='${job.executionUid}']`,
		),
	).toBeNull();
	const setReplacementHiddenFn = (hidden: boolean) =>
		act(async () => {
			await f.game.runFn(
				modifyRuntimeFx((runtime) =>
					Effect.succeed([
						undefined,
						{
							...runtime,
							items: runtime.items.map((item) =>
								item.id === f.ownerId && item.item.production !== undefined
									? {
											...item,
											item: {
												...item.item,
												production: {
													...item.item.production,
													lines: item.item.production.lines.map((line) =>
														line.uid === "production:main"
															? {
																	...line,
																	hide: hidden
																		? "condition:always"
																		: "condition:never",
																}
															: line,
													),
												},
											},
										}
									: item,
							),
						},
					] as const),
				),
			);
		});
	await setReplacementHiddenFn(false);
	const runtime = f.game.getSnapshotFn();
	const owner = runtime.items.find((item) => item.id === f.ownerId);
	if (owner === undefined) throw new Error("Expected the original owner.");
	const line = readItemLineUsesFn({
		item: owner.item,
	}).find((line) => line.uid === job.executionUid);
	if (line === undefined) throw new Error("Expected the retargeted Production.");
	expect(line.lineUid).toBe("alternate");
	const inputs = f.game.readFn(
		readItemLineInputsFx({
			ownerItemId: owner.id,
			line,
			runtime,
		}),
	);
	if (inputs._tag === "Failure") throw inputs.cause;
	expect(inputs.value).toMatchObject([
		{
			type: "counter",
			counterUid: "charge",
			cost: 7,
			available: 18,
			ready: true,
			paid: false,
		},
	]);
	const replacement = f.container.querySelector(
		`[data-ui="ItemLinePresence"] [data-line-uid='${job.executionUid}']`,
	);
	expect(replacement?.textContent).toContain("Alternate");
	expect(
		replacement?.querySelector('[data-ui="ItemCounterInput"]')?.getAttribute("data-ui-paid"),
	).toBe("false");
	expect(
		replacement?.querySelector('[data-ui="ItemLineBackdrop"]')?.getAttribute("data-ui-idle"),
	).toBe("true");
	expect(replacement?.querySelector('[data-ui="ItemLineAbort"]')).toBeNull();
	await act(async () => {
		await f.game.runFn(
			enqueueLineFx({
				ownerItemId: owner.id,
				executionUid: job.executionUid,
			}),
		);
	});
	expect(replacement?.querySelector('[data-ui="ItemLineClear"]')?.textContent).toContain("x1");
	expect(replacement?.querySelector('[data-ui="ItemLineAbort"]')).toBeNull();
	await setReplacementHiddenFn(true);
	expect(
		f.game
			.getSnapshotFn()
			.items.find((item) => item.id === f.ownerId)
			?.item.production?.lines.find((line) => line.uid === "production:main")?.hide,
	).toBe("condition:always");
	const stop = f.buttonFn('[data-ui="ItemDetachedJob"] [data-ui="ItemLineAbort"]');
	await act(async () => stop.click());
	expect(f.game.getSnapshotFn().jobs).toEqual([]);
	expect(f.game.getSnapshotFn().jobQueue).toHaveLength(1);
	expect(
		f.game.getSnapshotFn().items.find((item) => item.id === f.ownerId)?.counters?.charge?.value,
	).toBe(18);
});

it("reference and explicit live opening never activate an Item's Default Production trigger", async () => {
	const f = await setup({
		ui: "simple-production",
		trigger: "default-production",
		lineUi: "simple",
	});
	await f.renderFn();
	const before = f.game.getSnapshotFn();
	await act(async () => {
		const opened = Effect.runSync(
			f.readControlFn().openItemDefinitionDetailFx({
				itemUid: "owner",
			}),
		);
		expect(opened).toBe(true);
	});
	expect(f.game.getSnapshotFn()).toBe(before);
	await act(async () => {
		Effect.runSync(
			f.readControlFn().openItemDetailFx({
				itemId: f.ownerId,
			}),
		);
	});
	expect(f.game.getSnapshotFn()).toBe(before);
	expect(before.jobQueue).toHaveLength(0);
});
