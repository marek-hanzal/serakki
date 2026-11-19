// @vitest-environment jsdom
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Deferred, Effect } from "effect";
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { refreshStudioProjectFx } from "~studio/authoring-session/fx/refreshStudioProjectFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { createFixture } from "./useStudioNavigationBlocker.test/fixture";

describe("useStudioNavigationBlocker", () => {
	it("keeps a clean project routed until refresh finishes durable and renderer replacement", async () => {
		const fixture = await createFixture();
		const pending = fixture.rendererRuntime.runPromise(
			refreshStudioProjectFx({
				projectId: fixture.project.projectId,
				isNavigationPendingFn: () => fixture.router.state.status === "pending",
			}).pipe(
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			),
		);
		try {
			await Effect.runPromise(Deferred.await(fixture.releaseStarted));
			expect(fixture.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
			await act(async () => {
				void fixture.router.navigate({
					href: "/desktop/studio/project-two/draft",
				});
				await Promise.resolve();
			});
			expect(fixture.router.state.location.pathname).toBe(
				"/desktop/studio/project-one/draft",
			);
			Effect.runSync(Deferred.succeed(fixture.releaseGate, undefined));
			await Effect.runPromise(Deferred.await(fixture.writeStarted));
			await act(async () => {
				void fixture.router.navigate({
					href: "/desktop/studio/project-two/draft",
				});
				await Promise.resolve();
			});
			expect(fixture.router.state.location.pathname).toBe(
				"/desktop/studio/project-one/draft",
			);
			await act(async () => {
				Effect.runSync(Deferred.succeed(fixture.writeGate, undefined));
				await pending;
			});
			expect(fixture.refreshProjectFn).toHaveBeenCalledOnce();
			expect(fixture.syncFx).toHaveBeenCalledWith(fixture.project, undefined);
			await act(async () =>
				fixture.router.navigate({
					href: "/desktop/studio/project-two/draft",
				}),
			);
			expect(fixture.router.state.location.pathname).toBe(
				"/desktop/studio/project-two/draft",
			);
		} finally {
			Effect.runSync(Deferred.succeed(fixture.releaseGate, undefined));
			Effect.runSync(Deferred.succeed(fixture.writeGate, undefined));
			await act(async () => {
				await pending;
			});
		}
	});

	it("rejects refresh while an already admitted project navigation is loading", async () => {
		const navigationGate = Effect.runSync(Deferred.make<void>());
		const fixture = await createFixture(() =>
			Effect.runPromise(Deferred.await(navigationGate)),
		);
		let navigation!: Promise<void>;
		try {
			await act(async () => {
				navigation = fixture.router.navigate({
					href: "/desktop/studio/project-two/draft",
				});
			});
			expect(fixture.router.state.status).toBe("pending");
			expect(
				fixture.router.state.matches.some(
					(match) =>
						"projectId" in match.params && match.params.projectId === "project-one",
				),
			).toBe(true);
			const pending = fixture.rendererRuntime.runPromise(
				refreshStudioProjectFx({
					projectId: fixture.project.projectId,
					isNavigationPendingFn: () => fixture.router.state.status === "pending",
				}).pipe(
					Effect.provideService(
						ApplicationDiagnostics,
						Effect.runSync(
							createTestApplicationDiagnosticsFx(() =>
								typeof window === "undefined"
									? undefined
									: readTestRendererApiFn()?.diagnostics,
							),
						),
					),
				),
			);
			await expect(pending).rejects.toBeInstanceOf(ProjectRepositoryError);
			expect(fixture.refreshProjectFn).not.toHaveBeenCalled();
			expect(Effect.runSync(Deferred.isDone(fixture.releaseStarted))).toBe(false);
			await act(async () => {
				Effect.runSync(Deferred.succeed(navigationGate, undefined));
				await navigation;
			});
			expect(fixture.router.state.location.pathname).toBe(
				"/desktop/studio/project-two/draft",
			);
		} finally {
			Effect.runSync(Deferred.succeed(navigationGate, undefined));
			await navigation;
		}
	});

	it("rechecks replacement admission when an earlier dirty leave decision settles", async () => {
		const fixture = await createFixture();
		let dirty = true;
		await act(async () => {
			fixture.unsaved.registerFn("draft", {
				discardFn: () => {
					dirty = false;
				},
				isDirtyFn: () => dirty,
				isValidFn: () => true,
				ownsRouteFn: () => false,
				saveFn: async () => true,
			});
		});
		let navigation!: Promise<void>;
		await act(async () => {
			navigation = fixture.router.navigate({
				href: "/desktop/studio/project-two/draft",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(fixture.unsaved.getSnapshotFn().promptOpen).toBe(true));
		const releaseFx = Effect.runSync(
			fixture.admission.acquireReplacementFx("refresh-project", () => false),
		);
		try {
			await act(async () => {
				await fixture.unsaved.decideFn("discard");
				await Promise.resolve();
			});
			expect(fixture.router.state.location.pathname).toBe(
				"/desktop/studio/project-one/draft",
			);
		} finally {
			Effect.runSync(releaseFx);
		}
		await act(async () =>
			fixture.router.navigate({
				href: "/desktop/studio/project-two/draft",
			}),
		);
		await navigation;
		expect(fixture.router.state.location.pathname).toBe("/desktop/studio/project-two/draft");
	});
});

it("preserves dirty Item ownership through numeric and opaque route parsing and rejects an invalid ancestor", async () => {
	const fixture = await createFixture();
	const projectId = "~project.with.dot";
	const to = "/desktop/studio/$projectId/items/$itemUid/detail/$sectionId" as const;
	const initialParams = {
		projectId,
		itemUid: 101,
		sectionId: "identity",
	};
	await act(async () =>
		fixture.router.navigate({
			to,
			params: initialParams,
		}),
	);
	const ownsRouteFn = vi.fn(
		(location: import("~studio/tss/type/BlockerLocation").BlockerLocation) =>
			location.routeId === to &&
			"projectId" in location.params &&
			location.params.projectId === projectId &&
			"itemUid" in location.params &&
			location.params.itemUid === 101,
	);
	await act(async () => {
		fixture.unsaved.registerFn("numeric-item", {
			discardFn: () => undefined,
			isDirtyFn: () => true,
			isValidFn: () => true,
			ownsRouteFn,
			saveFn: async () => true,
		});
	});
	try {
		await act(async () =>
			fixture.router.navigate({
				to,
				params: {
					...initialParams,
					sectionId: "notes",
				},
			}),
		);
		expect(fixture.unsaved.getSnapshotFn().promptOpen).toBe(false);
		expect(ownsRouteFn).toHaveBeenCalledWith(
			expect.objectContaining({
				params: expect.objectContaining({
					projectId,
					itemUid: 101,
					sectionId: "notes",
				}),
			}),
		);
		const retainedPath = fixture.router.state.location.pathname;
		ownsRouteFn.mockClear();
		await act(async () => {
			void fixture.router.navigate({
				href: "/desktop/studio/~broken/items/101/detail/notes",
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(fixture.unsaved.getSnapshotFn().promptOpen).toBe(true));
		expect(ownsRouteFn).not.toHaveBeenCalled();
		await act(async () => {
			await fixture.unsaved.decideFn("cancel");
			await Promise.resolve();
		});
		expect(fixture.router.state.location.pathname).toBe(retainedPath);
		await act(async () => {
			void fixture.router.navigate({
				to,
				params: {
					...initialParams,
					itemUid: 102,
				},
			});
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(fixture.unsaved.getSnapshotFn().promptOpen).toBe(true));
		expect(ownsRouteFn).toHaveBeenCalledWith(
			expect.objectContaining({
				params: expect.objectContaining({
					projectId,
					itemUid: 102,
				}),
			}),
		);
		await act(async () => {
			await fixture.unsaved.decideFn("cancel");
			await Promise.resolve();
		});
		expect(fixture.router.state.location.pathname).toBe(retainedPath);
	} finally {
		await act(async () => fixture.unsaved.decideFn("cancel"));
	}
});
