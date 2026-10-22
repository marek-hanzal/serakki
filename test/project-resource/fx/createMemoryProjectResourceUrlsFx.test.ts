import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createMemoryProjectResourceUrlsFx } from "~/project-resource/fx/createMemoryProjectResourceUrlsFx";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

const identity: ProjectResourceUrls.Identity = {
	projectId: "project",
	resourceUid: "picture",
	version: "version-1",
};
const resource = {
	uid: "picture",
	type: "image",
	bytes: Uint8Array.from([
		1,
		2,
	]),
} as const;

const openFn = (urls: ProjectResourceUrls) => {
	const scope = Effect.runSync(Scope.make());
	return {
		scope,
		session: Effect.runSync(urls.openSessionFx.pipe(Effect.provideService(Scope.Scope, scope))),
	};
};
const closeFn = (scope: Scope.Closeable) => Effect.runPromise(Scope.close(scope, Exit.void));

describe("memory project resource URL leases", () => {
	it("allocates a binary URL only when resolved and releases it once after the last UI or Board lease", async () => {
		const createObjectUrlFn = vi.fn(() => "blob:picture");
		const revokeObjectUrlFn = vi.fn();
		const urls = Effect.runSync(
			createMemoryProjectResourceUrlsFx({
				readResourcesFn: () => [
					{
						identity,
						source: {
							resource,
						},
					},
				],
				createObjectUrlFn,
				revokeObjectUrlFn,
			}),
		);
		const ui = openFn(urls);
		const board = openFn(urls);
		try {
			expect(createObjectUrlFn).not.toHaveBeenCalled();
			expect(ui.session.readUrlFn(identity)).toBe("blob:picture");
			expect(ui.session.readUrlFn(identity)).toBe("blob:picture");
			expect(board.session.readUrlFn(identity)).toBe("blob:picture");
			expect(createObjectUrlFn).toHaveBeenCalledExactlyOnceWith(resource);
			await closeFn(ui.scope);
			expect(revokeObjectUrlFn).not.toHaveBeenCalled();
			expect(board.session.readUrlFn(identity)).toBe("blob:picture");
			await closeFn(board.scope);
			await closeFn(board.scope);
			expect(revokeObjectUrlFn).toHaveBeenCalledExactlyOnceWith("blob:picture");
			expect(() => board.session.readUrlFn(identity)).toThrow("closed");
		} finally {
			await closeFn(ui.scope);
			await closeFn(board.scope);
		}
	});

	it("pins old exact versions while new sessions see canonical rename, replacement and deletion snapshots", async () => {
		let admitted: ReadonlyArray<MemoryProjectResource> = [
			{
				identity,
				source: {
					resource,
				},
			},
		];
		const createObjectUrlFn = vi.fn(() => "blob:old");
		const revokeObjectUrlFn = vi.fn();
		const urls = Effect.runSync(
			createMemoryProjectResourceUrlsFx({
				readResourcesFn: () => admitted,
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
		const download: MediaUrl = {
			key: "renamed:picture:version-2:download",
			etag: '"original-object"',
			useFx: (readFx) => readFx("https://storage.test/image.avif"),
		};
		admitted = [
			{
				identity: renamed,
				source: {
					url: media,
					download,
				},
			},
		];
		const after = openFn(urls);
		try {
			expect(before.session.readUrlFn(identity)).toBe("blob:old");
			expect(after.session.readUrlFn(renamed)).toBe(media);
			expect(
				after.session.readUrlFn({
					...renamed,
					download: true,
				}),
			).toBe(download);
			expect(after.session.readUrlFn(renamed)).toBe(media);
			expect(() => after.session.readUrlFn(identity)).toThrow("not admitted");
			expect(() =>
				after.session.readUrlFn({
					...renamed,
					version: identity.version,
				}),
			).toThrow("not admitted");
			admitted = [];
			const deleted = openFn(urls);
			try {
				expect(() => deleted.session.readUrlFn(renamed)).toThrow("not admitted");
				expect(before.session.readUrlFn(identity)).toBe("blob:old");
				expect(after.session.readUrlFn(renamed)).toBe(media);
				expect(
					after.session.readUrlFn({
						...renamed,
						download: true,
					}),
				).toBe(download);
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
