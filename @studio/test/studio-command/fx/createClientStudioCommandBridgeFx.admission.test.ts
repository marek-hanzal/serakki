// @vitest-environment jsdom
import { Deferred, Effect, SubscriptionRef } from "effect";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { createFixtureFn } from "./createClientStudioCommandBridgeFx.board.test/fixture";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import * as BoardGameFactory from "~studio/studio-board/fx/createStudioBoardGameFx";
import { studioBoardTestProject as project } from "~test/studio-board/support/studioBoardTestProject";

it.each([
	"open",
	"read",
	"departure",
] as const)(
	"rejects MCP Board admission during %s replacement without running an already-open Board",
	async (phase) => {
		const gate = Deferred.makeUnsafe<void>();
		const fixture = await createFixtureFn(phase === "open" ? undefined : gate);
		try {
			if (phase === "open") fixture.blockFn();
			fixture.requestFn({
				kind: "board",
				id: "blocked",
				projectId: project.projectId,
				commands: [
					{
						id: "must-not-run",
						type: "mode",
						data: {
							mode: "manual",
						},
					},
				],
			});
			if (phase !== "open") {
				await vi.waitFor(() => expect(fixture.readProjectFx).toHaveBeenCalledOnce());
				if (phase === "departure") fixture.routerState.matches = [];
				else fixture.blockFn();
				Effect.runSync(Deferred.succeed(gate, undefined));
			}
			await vi.waitFor(() => expect(fixture.respondRequestFn).toHaveBeenCalledOnce());
			expect(SubscriptionRef.getUnsafe(fixture.owner.manualMode)).toBe(false);
			expect(fixture.respondRequestFn).toHaveBeenCalledWith({
				id: "blocked",
				result: expect.objectContaining({
					status: "failed",
					failure: expect.objectContaining({
						code: "admission",
						executionStatus: "not_started",
					}),
				}),
			});
		} finally {
			Effect.runSync(Deferred.succeed(gate, undefined));
			await fixture.closeFn();
		}
	},
);

it.each([
	"replacement-aba",
	"route-aba",
	"loading-replacement",
] as const)(
	"retires the original MCP read through completed %s before executing on a successor",
	async (retirement) => {
		const gate = Deferred.makeUnsafe<void>();
		const creationGate = Deferred.makeUnsafe<void>();
		const root = createRootRoute();
		const rootApp = createRoute({
			getParentRoute: () => root,
			id: "_app",
		});
		const studio = createRoute({
			getParentRoute: () => rootApp,
			path: "/studio/$projectId",
		});
		const router = createRouter({
			routeTree: root.addChildren([
				rootApp.addChildren([
					studio.addChildren([
						createRoute({
							getParentRoute: () => studio,
							path: "board",
						}),
						createRoute({
							getParentRoute: () => studio,
							path: "export",
						}),
					]),
				]),
			]),
			history: createMemoryHistory({
				initialEntries: [
					`/studio/${project.projectId}/board`,
				],
			}),
			isServer: false,
		});
		await router.load();
		const fixture = await createFixtureFn(gate, router);
		try {
			const first = SubscriptionRef.getUnsafe(fixture.owner.state);
			if (first.type !== "ready") throw Error("Missing first Board.");
			// A still-loading Board has no ready game to compare, so only the replacement epoch retires it.
			let loading: Promise<void> | undefined;
			if (retirement === "loading-replacement") {
				const createFx = BoardGameFactory.createStudioBoardGameFx;
				vi.spyOn(BoardGameFactory, "createStudioBoardGameFx").mockImplementationOnce(
					(props) => Deferred.await(creationGate).pipe(Effect.andThen(createFx(props))),
				);
				loading = Effect.runPromise(fixture.owner.resetFx(project, first.resource.game));
				await vi.waitFor(() =>
					expect(SubscriptionRef.getUnsafe(fixture.owner.state).type).toBe("loading"),
				);
			}
			fixture.requestFn({
				kind: "board",
				id: "stale-read",
				projectId: project.projectId,
				commands: [
					{
						id: "must-not-run",
						type: "mode",
						data: {
							mode: "manual",
						},
					},
				],
			});
			await vi.waitFor(() => expect(fixture.readProjectFx).toHaveBeenCalledOnce());
			if (retirement === "replacement-aba") {
				await Effect.runPromise(
					fixture.owner.resetFx(
						{
							...project,
							config: {
								...project.config,
								meta: {
									...project.config.meta,
									title: "Refreshed source",
								},
							},
						},
						first.resource.game,
					),
				);
			} else if (retirement === "route-aba") {
				await router.navigate({
					href: `/studio/${project.projectId}/export`,
				});
				await router.navigate({
					href: `/studio/${project.projectId}/board`,
				});
			} else {
				// The same-revision replacement completes: a fresh Board and the next epoch.
				Effect.runSync(Deferred.succeed(creationGate, undefined));
				await loading;
				expect(SubscriptionRef.getUnsafe(fixture.owner.state).type).toBe("ready");
				fixture.registry.update(
					StudioProjectReplacementEpochAtom(project.projectId),
					(epoch) => epoch + 1,
				);
			}
			Effect.runSync(Deferred.succeed(gate, undefined));
			await vi.waitFor(() => expect(fixture.respondRequestFn).toHaveBeenCalledOnce());
			expect(SubscriptionRef.getUnsafe(fixture.owner.manualMode)).toBe(false);
			expect(fixture.respondRequestFn).toHaveBeenCalledWith({
				id: "stale-read",
				result: expect.objectContaining({
					status: "failed",
					failure: expect.objectContaining({
						code: "admission",
						executionStatus: "not_started",
					}),
				}),
			});
		} finally {
			Effect.runSync(Deferred.succeed(gate, undefined));
			Effect.runSync(Deferred.succeed(creationGate, undefined));
			await fixture.closeFn();
			router.history.destroy();
		}
	},
);
