import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { lineRunRuntime } from "~test/production-line/support/lineRunTestRuntime";
import {
	completeExit,
	close,
	openItemDetail,
	renderProvider,
} from "../support/ItemDetailProviderFixture";

const renderObservedDetail = async () => {
	let runtime = lineRunRuntime({});
	const listeners = new Set<
		(transition: CommittedTransitionSchema.Type) => void | PromiseLike<void>
	>();
	const provider = await renderProvider({
		getSnapshotFn: () => runtime,
		subscribeTransitionsFn: (listenerFn) => {
			listeners.add(listenerFn);
			listenerFn({
				sequence: 0,
				previousRuntime: null,
				runtime,
				events: [],
			});
			return () => listeners.delete(listenerFn);
		},
	});
	let sequence = 0;
	return {
		...provider,
		owner: runtime.items[0],
		notifyFn: (
			items: RuntimeItemSchema.Type[],
			removed?: RuntimeItemSchema.Type,
			reset = false,
		) => {
			const previousRuntime = runtime;
			runtime = {
				...runtime,
				items,
			};
			const transition: CommittedTransitionSchema.Type = {
				sequence: ++sequence,
				previousRuntime,
				runtime,
				events: [
					...(removed === undefined
						? []
						: [
								{
									type: "item:removed" as const,
									snapshot: removed,
								},
							]),
					...(reset
						? [
								{
									type: "space:reset" as const,
									space: runtime.currentSpace,
									spaceUid: "template:reset",
								},
							]
						: []),
				],
			};
			for (const listenerFn of listeners) listenerFn(transition);
		},
	};
};

it("follows external replacements through batched commits and retains the final removed successor", async () => {
	const { owner, readControl, notifyFn, playSfxEventFn } = await renderObservedDetail();
	const origin = document.createElement("button");
	await act(async () => {
		openItemDetail(readControl(), {
			itemId: owner.id,
			origin,
		});
	});
	const second = {
		...owner,
		id: "runtime:second",
	};
	const third = {
		...owner,
		id: "runtime:third",
	};
	const final = {
		...third,
		remainingUnits: 0,
		revision: "terminal-revision",
	};
	await act(async () => {
		notifyFn(
			[
				second,
			],
			owner,
		);
		notifyFn(
			[
				third,
			],
			second,
		);
		notifyFn([], final);
		notifyFn([]);
	});
	expect(readControl().state).toMatchObject({
		phase: "entering",
		target: {
			itemId: third.id,
			origin,
			removal: {
				snapshot: final,
				reason: "gone",
			},
		},
	});
	expect(playSfxEventFn).toHaveBeenCalledTimes(1);
	await act(async () =>
		notifyFn([
			{
				...owner,
				id: "runtime:later-arrival",
			},
		]),
	);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: third.id,
			removal: {
				snapshot: final,
			},
		},
	});
});

it("keeps tracking a moved live identity and follows only its own Space and cell on removal", async () => {
	const { owner, readControl, notifyFn } = await renderObservedDetail();
	await act(async () => {
		openItemDetail(readControl(), {
			itemId: owner.id,
		});
	});
	const location = {
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room-7",
		}),
		position: {
			x: 3,
			y: 2,
		},
	} as const;
	const moved = {
		...owner,
		location,
	};
	const oldCellOccupant = {
		...owner,
		id: "runtime:old-cell",
	};
	await act(async () =>
		notifyFn([
			moved,
			oldCellOccupant,
		]),
	);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: owner.id,
		},
	});
	const neighbour = {
		...moved,
		id: "runtime:neighbour",
		location: {
			...location,
			position: {
				x: 4,
				y: 2,
			},
		},
	};
	const otherSpace = {
		...moved,
		id: "runtime:other-space",
		location: {
			...location,
			space: readSpaceInstanceIdFn({
				spaceUid: "room-8",
			}),
		},
	};
	const successor = {
		...moved,
		id: "runtime:successor",
	};
	await act(async () =>
		notifyFn(
			[
				oldCellOccupant,
				neighbour,
				otherSpace,
				successor,
			],
			moved,
		),
	);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: successor.id,
			preserveScroll: true,
			removal: undefined,
		},
	});
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: oldCellOccupant.id,
		}),
	);
	const manuallyOpened = readControl().state;
	if (manuallyOpened.phase === "closed") throw new Error("Expected a manually opened detail.");
	expect(manuallyOpened.target).toMatchObject({
		itemId: oldCellOccupant.id,
	});
	expect(manuallyOpened.target).not.toHaveProperty("preserveScroll");
});

it("closes on Board reset and never revives an exiting detail through replacement", async () => {
	const { owner, readControl, notifyFn } = await renderObservedDetail();
	await act(async () => {
		openItemDetail(readControl(), {
			itemId: owner.id,
		});
	});
	await act(async () =>
		notifyFn(
			[
				{
					...owner,
					id: "runtime:template",
				},
			],
			owner,
			true,
		),
	);
	expect(readControl().state).toMatchObject({
		phase: "exiting",
		target: {
			itemId: owner.id,
		},
	});
	const exiting = readControl().state;
	if (exiting.phase !== "exiting") throw new Error("Expected exiting detail.");
	await act(async () => completeExit(readControl(), exiting.generation));
	await act(async () => {
		openItemDetail(readControl(), {
			itemId: "runtime:template",
		});
	});
	const closing = close(readControl());
	await act(async () => {
		notifyFn(
			[
				{
					...owner,
					id: "runtime:after-close",
				},
			],
			{
				...owner,
				id: "runtime:template",
			},
		);
	});
	expect(readControl().state).toMatchObject({
		phase: "exiting",
		target: {
			itemId: "runtime:template",
		},
	});
	const nextExit = readControl().state;
	if (nextExit.phase !== "exiting") throw new Error("Expected exiting detail.");
	await act(async () => completeExit(readControl(), nextExit.generation));
	await closing;
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});

afterAll(() => RendererRuntime.dispose());

it("retires sleeping controls without a removal receipt and follows the exact form back on Restore", async () => {
	const { owner, readControl, notifyFn } = await renderObservedDetail();
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: owner.id,
			origin: null,
		}),
	);
	const top = {
		...owner,
		id: "runtime:temporary",
	};
	const sleeping = {
		...owner,
		location: {
			scope: "stack",
			ownerItemId: top.id,
		},
	} satisfies RuntimeItemSchema.Type;
	await act(async () =>
		notifyFn([
			sleeping,
			top,
		]),
	);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: top.id,
			preserveScroll: true,
		},
	});
	await act(async () =>
		notifyFn(
			[
				{
					...owner,
					revision: "restored",
				},
			],
			top,
		),
	);
	expect(readControl().state).toMatchObject({
		target: {
			itemId: owner.id,
			preserveScroll: true,
			removal: undefined,
		},
	});
});
