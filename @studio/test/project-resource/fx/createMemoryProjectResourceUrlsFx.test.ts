import { Effect, Exit, Fiber, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createMemoryProjectResourceUrlsFx } from "~studio/project-resource/fx/createMemoryProjectResourceUrlsFx";
import type { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

const identity: ProjectResourceUrls.Identity = {
	projectId: "project",
	resourceUid: 6101,
	version: "version-1",
};
const resource = {
	uid: 6101,
	type: "image",
	bytes: Uint8Array.from([
		1,
		2,
	]),
} as const;

const openFn = (urls: ProjectResourceUrls, projectId = identity.projectId) => {
	const scope = Effect.runSync(Scope.make());
	return {
		scope,
		session: Effect.runSync(
			urls.openSessionFx(projectId).pipe(Effect.provideService(Scope.Scope, scope)),
		),
	};
};
const closeFn = (scope: Scope.Closeable) => Effect.runPromise(Scope.close(scope, Exit.void));

describe("memory project resource URL leases", () => {
	it("allocates a binary URL only when loaded and releases it after the last exact consumer", async () => {
		const createObjectUrlFn = vi.fn(() => "blob:picture");
		const revokeObjectUrlFn = vi.fn();
		const readResourceFn = vi.fn(() => resource);
		const urls = Effect.runSync(
			createMemoryProjectResourceUrlsFx({
				captureSourcesFn: () => () => ({
					readResourceFn,
				}),
				createObjectUrlFn,
				revokeObjectUrlFn,
			}),
		);
		const ui = openFn(urls);
		const board = openFn(urls);
		const uiUrl = ui.session.readUrlFn(identity);
		const boardUrl = board.session.readUrlFn(identity);
		expect(
			board.session.readUrlFn({
				...identity,
			}),
		).toBe(boardUrl);
		expect(createObjectUrlFn).not.toHaveBeenCalled();
		expect(readResourceFn).not.toHaveBeenCalled();
		const loaded = vi.fn();
		const loadFx = (source: MediaUrl) =>
			useMediaUrlFx(source, (url) =>
				Effect.sync(() => loaded(url)).pipe(Effect.andThen(Effect.never)),
			);
		const uiLoad = Effect.runFork(loadFx(uiUrl));
		const boardLoad = Effect.runFork(loadFx(boardUrl));
		try {
			expect(loaded.mock.calls).toEqual([
				[
					"blob:picture",
				],
				[
					"blob:picture",
				],
			]);
			expect(createObjectUrlFn).toHaveBeenCalledExactlyOnceWith(resource);
			expect(readResourceFn).toHaveBeenCalledTimes(1);
			await closeFn(ui.scope);
			await Effect.runPromise(Fiber.interrupt(uiLoad));
			expect(revokeObjectUrlFn).not.toHaveBeenCalled();
			await closeFn(board.scope);
			expect(revokeObjectUrlFn).not.toHaveBeenCalled();
			await Effect.runPromise(Fiber.interrupt(boardLoad));
			expect(revokeObjectUrlFn).toHaveBeenCalledExactlyOnceWith("blob:picture");
			expect(() => board.session.readUrlFn(identity)).toThrow("closed");
		} finally {
			await Effect.runPromise(Fiber.interrupt(uiLoad));
			await Effect.runPromise(Fiber.interrupt(boardLoad));
			await closeFn(ui.scope);
			await closeFn(board.scope);
		}
	});

	it("pins old exact versions while new sessions see canonical rename, replacement and deletion snapshots", async () => {
		let admitted: MemoryProjectResource.ReadSourceFn = (requested) =>
			requested.projectId === identity.projectId && requested.version === identity.version
				? {
						readResourceFn: () => resource,
					}
				: undefined;
		const createObjectUrlFn = vi.fn(() => "blob:old");
		const revokeObjectUrlFn = vi.fn();
		const urls = Effect.runSync(
			createMemoryProjectResourceUrlsFx({
				captureSourcesFn: () => admitted,
				createObjectUrlFn,
				revokeObjectUrlFn,
			}),
		);
		const before = openFn(urls);
		const renamed = {
			...identity,
			projectId: "renamed",
			version: "version-2",
		};
		const consumeFn = vi.fn();
		const media: MediaUrl = {
			key: "renamed:picture:version-2",
			useFx: (readFx) => {
				consumeFn();
				return readFx("https://private.test/image.avif");
			},
		};
		admitted = (requested) =>
			requested.projectId === renamed.projectId && requested.version === renamed.version
				? {
						url: media,
					}
				: undefined;
		const after = openFn(urls, renamed.projectId);
		try {
			expect(after.session.readUrlFn(renamed)).toBe(media);
			expect(() => after.session.readUrlFn(identity)).toThrow("not admitted");
			expect(() =>
				after.session.readUrlFn({
					...renamed,
					version: identity.version,
				}),
			).toThrow("not admitted");
			admitted = () => undefined;
			const deleted = openFn(urls, renamed.projectId);
			try {
				expect(() => deleted.session.readUrlFn(renamed)).toThrow("not admitted");
				const oldUrl = before.session.readUrlFn(identity);
				expect(await Effect.runPromise(useMediaUrlFx(oldUrl, Effect.succeed))).toBe(
					"blob:old",
				);
				expect(after.session.readUrlFn(renamed)).toBe(media);
			} finally {
				await closeFn(deleted.scope);
			}
		} finally {
			await closeFn(before.scope);
			await closeFn(after.scope);
		}
		expect(revokeObjectUrlFn).toHaveBeenCalledExactlyOnceWith("blob:old");
		expect(consumeFn).not.toHaveBeenCalled();
	});
});
