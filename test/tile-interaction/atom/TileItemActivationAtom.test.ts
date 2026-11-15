import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { TileItemActivationAtom } from "~/tile-interaction/atom/TileItemActivationAtom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
const registries: AtomRegistry.AtomRegistry[] = [];
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});
const allocator = Effect.runSync(makeRuntimeIdAllocatorFx());
const producerId = Effect.runSync(allocator.issue),
	otherId = Effect.runSync(allocator.issue),
	replacementId = Effect.runSync(allocator.issue),
	homeId = Effect.runSync(allocator.issue),
	elsewhereId = Effect.runSync(allocator.issue);
const command = {
	item: {
		itemId: producerId,
		itemUid: 101,
		location: {
			space: homeId,
			position: {
				x: 0,
				y: 0,
			},
		},
	},
	onOpenFx: Effect.void,
} as const;
const board = (
	changes: Partial<GameViewSchema.Actor> = {},
	boardEpoch = 1,
): GameViewSchema.Board => ({
	boardEpoch,
	navigationNotice: null,
	space: homeId,
	spaceUid: 301,
	actors: [
		{
			id: command.item.itemId,
			itemUid: 101,
			materialUid: 201,
			position: {
				x: 0,
				y: 0,
			},
			running: false,
			shortcutAvailable: true,
			...changes,
		},
	],
	environment: {
		atmosphereUid: null,
	},
});
const fixtureFn = () => {
	const fixture = createGameEngineFixture();
	const publishFn = (value: GameViewSchema.Board) =>
		fixture.publishViewFn({
			board: value,
			detail: null,
			interaction: null,
			hints: [],
		});
	publishFn(board());
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	const atom = TileItemActivationAtom(fixture.game);
	const unmount = registry.mount(atom);
	return {
		...fixture,
		registry,
		atom,
		unmount,
		publishFn,
	};
};
const deferredFn = () => {
	let resolveFn: (value: "open-detail" | "accepted") => void = () => undefined;
	const promise = new Promise<"open-detail" | "accepted">((resolve) => {
		resolveFn = resolve;
	});
	return {
		promise,
		resolveFn,
	};
};

describe("TileItemActivationAtom Worker admission", () => {
	it("coalesces one owner until applied settlement while other owners remain independent", async () => {
		const fixture = fixtureFn();
		const gate = deferredFn();
		fixture.requestFn.mockReturnValueOnce(gate.promise).mockResolvedValue("accepted");
		fixture.registry.set(fixture.atom, command);
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledOnce());
		for (let click = 0; click < 3; click++) fixture.registry.set(fixture.atom, command);
		fixture.registry.set(fixture.atom, {
			...command,
			item: {
				...command.item,
				itemId: otherId,
			},
		});
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(2));
		await vi.waitFor(() =>
			expect([
				...fixture.registry.get(fixture.atom),
			]).toEqual([
				command.item.itemId,
			]),
		);
		expect(fixture.requestFn.mock.calls[0]?.[0]).toEqual({
			op: "item.activate",
			payload: {
				origin: {
					kind: "board",
					boardEpoch: 1,
				},
				item: command.item,
			},
		});
		gate.resolveFn("accepted");
		await vi.waitFor(() => expect(fixture.registry.get(fixture.atom).size).toBe(0));
	});

	it("does not let a retired session's admission block the same identity in a replacement session", async () => {
		const old = fixtureFn();
		const next = fixtureFn();
		const gate = deferredFn();
		old.requestFn.mockReturnValue(gate.promise);
		next.requestFn.mockResolvedValue("accepted");
		old.registry.set(old.atom, command);
		next.registry.set(next.atom, command);
		await vi.waitFor(() => expect(next.registry.get(next.atom).size).toBe(0));
		expect(old.registry.get(old.atom).size).toBe(1);
		gate.resolveFn("accepted");
		await vi.waitFor(() => expect(old.registry.get(old.atom).size).toBe(0));
	});

	it("keeps delayed Open through metadata changes and rejects retired identity, definition, cell or epoch", async () => {
		const fixture = fixtureFn();
		const opened = vi.fn();
		const gate = deferredFn();
		fixture.requestFn.mockReturnValueOnce(gate.promise).mockResolvedValue("accepted");
		const activation = {
			...command,
			onOpenFx: Effect.sync(opened),
		};
		fixture.registry.set(fixture.atom, activation);
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledOnce());
		fixture.publishFn(
			board({
				running: true,
				progressRatio: 0.4,
			}),
		);
		gate.resolveFn("open-detail");
		await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(fixture.registry.get(fixture.atom).size).toBe(0));

		for (const replacement of [
			board({
				id: replacementId,
			}),
			board({
				itemUid: 102,
			}),
			board({
				position: {
					x: 1,
					y: 0,
				},
			}),
			{
				...board(),
				space: elsewhereId,
			},
			board({}, 2),
		]) {
			fixture.publishFn(board());
			const late = deferredFn();
			const calls = fixture.requestFn.mock.calls.length;
			fixture.requestFn.mockReturnValueOnce(late.promise);
			fixture.registry.set(fixture.atom, activation);
			await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(calls + 1));
			fixture.publishFn(replacement);
			late.resolveFn("open-detail");
			await vi.waitFor(() => expect(fixture.registry.get(fixture.atom).size).toBe(0));
			expect(opened).toHaveBeenCalledOnce();
		}

		fixture.publishFn(board());
		const late = deferredFn();
		const calls = fixture.requestFn.mock.calls.length;
		fixture.requestFn.mockReturnValueOnce(late.promise);
		fixture.registry.set(fixture.atom, activation);
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(calls + 1));
		fixture.registry.set(fixture.atom, {
			...command,
			item: {
				...command.item,
				itemId: otherId,
			},
		});
		late.resolveFn("open-detail");
		await vi.waitFor(() => expect(fixture.registry.get(fixture.atom).size).toBe(0));
		expect(opened).toHaveBeenCalledOnce();
	});
});
