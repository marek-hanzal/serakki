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
const command = {
	kind: "enqueue",
	ownerItemId: "producer",
	ownerRevision: "revision:1",
	onOpenFx: Effect.void,
} as const;
const board = (revision: string = command.ownerRevision, boardEpoch = 1): GameViewSchema.Board => ({
	boardEpoch,
	navigationNotice: null,
	space: "home",
	spaceUid: "home",
	actors: [
		{
			id: command.ownerItemId,
			revision,
			itemUid: "producer",
			materialUid: "material",
			position: {
				x: 0,
				y: 0,
			},
			running: false,
			shortcutAvailable: true,
		},
	],
	deliveries: [],
	environment: {
		atmosphereUid: null,
		assignmentRevision: 0,
	},
});
const fixtureFn = () => {
	const fixture = createGameEngineFixture();
	const publishFn = (value: GameViewSchema.Board) =>
		fixture.publishViewFn({
			board: value,
			detail: null,
			drag: null,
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
			ownerItemId: "other",
		});
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(2));
		await vi.waitFor(() =>
			expect([
				...fixture.registry.get(fixture.atom),
			]).toEqual([
				command.ownerItemId,
			]),
		);
		expect(fixture.requestFn.mock.calls[0]?.[0]).toEqual({
			op: "item.activate",
			payload: {
				origin: {
					kind: "board",
					boardEpoch: 1,
				},
				item: {
					itemId: command.ownerItemId,
					revision: command.ownerRevision,
				},
				intent: "primary",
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

	it("aborts waiting UI on unmount without inventing a fatal session failure", async () => {
		const fixture = fixtureFn();
		let signal: AbortSignal | undefined;
		fixture.requestFn.mockImplementation((_request, requestSignal) => {
			signal = requestSignal;
			return new Promise(() => undefined);
		});
		fixture.registry.set(fixture.atom, command);
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledOnce());
		fixture.unmount();
		await vi.waitFor(() => expect(signal?.aborted).toBe(true));
		expect(fixture.client.failStopFn).not.toHaveBeenCalled();
	});

	it("opens only the newest intent on the same Board epoch and live revision", async () => {
		const fixture = fixtureFn();
		const opened = vi.fn();
		const gate = deferredFn();
		fixture.requestFn.mockReturnValueOnce(gate.promise).mockResolvedValue("open-detail");
		fixture.registry.set(fixture.atom, {
			...command,
			onOpenFx: Effect.sync(opened),
		});
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledOnce());
		fixture.publishFn(board("replacement"));
		gate.resolveFn("open-detail");
		await vi.waitFor(() => expect(fixture.registry.get(fixture.atom).size).toBe(0));
		expect(opened).not.toHaveBeenCalled();
		fixture.registry.set(fixture.atom, {
			...command,
			ownerRevision: "replacement",
			onOpenFx: Effect.sync(opened),
		});
		await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(fixture.registry.get(fixture.atom).size).toBe(0));
		const late = deferredFn();
		fixture.requestFn.mockReturnValueOnce(late.promise).mockResolvedValue("accepted");
		fixture.registry.set(fixture.atom, {
			...command,
			ownerRevision: "replacement",
			onOpenFx: Effect.sync(opened),
		});
		await vi.waitFor(() => expect(fixture.requestFn).toHaveBeenCalledTimes(3));
		fixture.registry.set(fixture.atom, {
			...command,
			ownerItemId: "other",
		});
		late.resolveFn("open-detail");
		await vi.waitFor(() => expect(fixture.registry.get(fixture.atom).size).toBe(0));
		expect(opened).toHaveBeenCalledOnce();
	});
});
