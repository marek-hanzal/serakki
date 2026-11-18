import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { SpaceTransitionNotice } from "~/game-shell/ui/SpaceTransitionNotice";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

afterEach(() => vi.unstubAllGlobals());

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
type View = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "view";
	}
>;
type Reply = Extract<
	GameWorkerProtocolSchema.Type,
	{
		kind: "reply";
	}
>;

it("applies and ACKs a delayed old frame silently after remount, and retires history when close/reopen coalesces", async () => {
	const scope = Effect.runSync(Scope.make());
	const container = document.createElement("div");
	document.body.append(container);
	let root = createRoot(container);
	let holdViews = false;
	let holdSelectionReplies = false;
	let releasing = false;
	const heldViews: View[] = [];
	const heldSelectionReplies: Reply[] = [];
	let closeBoardFn: (() => void) | undefined;
	let watch: GameWorkerClient.DetailWatch | undefined;
	try {
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
		);
		const authored = createJobTestConfig();
		class InterceptingWorker extends transport.Worker {
			constructor(url: string | URL, options?: WorkerOptions) {
				super(url, options);
				this.addEventListener("message", (event) => {
					if (releasing) return;
					if (!(event instanceof MessageEvent))
						throw new Error("Expected Worker message.");
					const message = GameWorkerProtocolSchema.parse(event.data);
					if (holdViews && message.kind === "view") {
						heldViews.push(message);
						event.stopImmediatePropagation();
					}
					if (
						holdSelectionReplies &&
						message.kind === "reply" &&
						message.outcome.kind === "ok" &&
						message.outcome.result.op === "view.set"
					) {
						heldSelectionReplies.push(message);
						event.stopImmediatePropagation();
					}
				});
			}
		}
		vi.stubGlobal("Worker", InterceptingWorker);
		const client = await Effect.runPromise(
			createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				open: {
					config: compileGameConfigFn(authored),
					initial: {
						kind: "new",
					},
					preferences: {
						simpleMode: false,
						cheats: true,
					},
					simulation: {
						mode: "manual",
						speedUpMultiplier: 25,
					},
					persistence: {
						kind: "none",
					},
				},
			}).pipe(Scope.provide(scope)),
		);
		const worker = transport.workers[0];
		if (worker === undefined) throw new Error("Missing test Worker.");
		const deliverFn = (message: GameWorkerProtocolSchema.Type) => {
			releasing = true;
			try {
				worker.dispatchEvent(
					new MessageEvent("message", {
						data: message,
					}),
				);
			} finally {
				releasing = false;
			}
		};
		const { game } = Effect.runSync(
			createGameEngineResourceFx({
				...client,
				config: prepareGameConfigFn(authored),
				resources: [],
				getResourceUrlFn: (uid) => String(uid),
				disposeFx: Effect.void,
				disposeWithoutSaveFx: Effect.void,
			}),
		);
		const renderFn = () =>
			root.render(
				<GameEngineProvider game={game}>
					<SpaceTransitionNotice />
				</GameEngineProvider>,
			);
		await client.requestFn({
			op: "session.activate",
			payload: {},
		});
		closeBoardFn = client.observeBoardFn();
		await vi.waitFor(() => expect(client.getViewFn().view.board).not.toBeNull());
		const initial = client.getViewFn().view.board;
		if (initial === null) throw new Error("Missing initial Board.");
		const owner = await client.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: U.water,
				origin: {
					space: initial.space,
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		});
		await act(async () => renderFn());
		holdViews = true;
		const reset = client.requestFn({
			op: "studio.resetSpace",
			payload: {
				space: initial.space,
				spaceUid: initial.spaceUid,
			},
		});
		await vi.waitFor(() => expect(heldViews.length).toBe(1));
		holdSelectionReplies = true;
		watch = client.observeDetailFn({
			kind: "instance",
			itemId: owner.itemId,
		});
		await vi.waitFor(() => expect(heldSelectionReplies).toHaveLength(1));
		await act(async () => root.unmount());
		closeBoardFn();
		closeBoardFn = client.observeBoardFn();
		const observation = client.getBoardObservationRevisionFn();
		if (observation === null) throw new Error("Missing renewed Board observation.");
		root = createRoot(container);
		await act(async () => renderFn());
		const oldFrame = heldViews.shift();
		if (oldFrame === undefined) throw new Error("Missing delayed navigation frame.");
		expect(oldFrame.frame.viewRevision).toBeLessThan(observation);
		await act(async () => deliverFn(oldFrame));
		await reset;
		expect(client.getViewFn().publicationId).toBe(oldFrame.frame.publicationId);
		expect(client.getViewFn().view.board?.navigationNotice?.reason).toBe("rebuilt");
		expect(container.children).toHaveLength(0);
		expect(
			worker.toWorker
				.map((message) => GameWorkerProtocolSchema.parse(message))
				.some(
					(message) =>
						message.kind === "view-ack" &&
						message.publicationId === oldFrame.frame.publicationId,
				),
		).toBe(true);
		holdSelectionReplies = false;
		const selected = heldSelectionReplies.shift();
		if (selected === undefined) throw new Error("Missing held selection receipt.");
		deliverFn(selected);
		// An intermediate old-observation frame may already own credit. Applying it remains silent.
		for (
			let index = 0;
			index < 3 && client.getViewFn().viewRevision < observation;
			index += 1
		) {
			await vi.waitFor(() => expect(heldViews.length).toBeGreaterThan(0));
			const frame = heldViews.shift();
			if (frame === undefined) throw new Error("Missing renewed view frame.");
			await act(async () => deliverFn(frame));
			expect(container.children).toHaveLength(0);
		}
		expect(client.getViewFn().viewRevision).toBeGreaterThanOrEqual(observation);
		expect(client.getViewFn().view.board?.navigationNotice).toBeNull();
		const selections = worker.toWorker
			.map((message) => GameWorkerProtocolSchema.parse(message))
			.flatMap((message) =>
				message.kind === "request" && message.operation.op === "view.set"
					? [
							message.operation.payload,
						]
					: [],
			);
		expect(
			selections.every(({ boardObservationRevision }) => boardObservationRevision !== null),
		).toBe(true);
		expect(selections.at(-1)?.boardObservationRevision).toBe(observation);
		holdViews = false;
		await act(async () => {
			await client.requestFn({
				op: "studio.resetSpace",
				payload: {
					space: initial.space,
					spaceUid: initial.spaceUid,
				},
			});
		});
		expect(container.children).toHaveLength(1);
	} finally {
		holdViews = false;
		holdSelectionReplies = false;
		await act(async () => root.unmount());
		watch?.closeFn();
		closeBoardFn?.();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		container.remove();
	}
});
