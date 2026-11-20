import { Deferred, Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("retains authoring commit and invalidation settlement after client disconnect", async () => {
	const committed = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const published = Deferred.makeUnsafe<string>();
	const notifyFn = vi.fn((projectId: string) => {
		Effect.runSync(Deferred.succeed(published, projectId));
	});
	const { client, project, repository, token } = await createMcpHarness({
		notifyProjectChangedFn: notifyFn,
		project: studioTestPayload,
	});
	const replaceConfigFx = repository.replaceConfigFx;
	let interrupted = false;
	vi.spyOn(repository, "replaceConfigFx").mockImplementation((input) =>
		replaceConfigFx(input).pipe(
			Effect.tap(() =>
				Deferred.succeed(committed, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				),
			),
			Effect.onInterrupt(() =>
				Effect.sync(() => {
					interrupted = true;
				}),
			),
		),
	);
	const abort = new AbortController();
	const call = client
		.callTool(
			{
				name: "edit_project",
				arguments: jsonToolInputFn({
					token,
					patch: {
						meta: {
							title: "Committed after disconnect",
							defaultSpaceSize: project.config.meta.defaultSpaceSize,
						},
					},
				}),
			},
			{
				signal: abort.signal,
			},
		)
		.then(
			() => "completed",
			() => "aborted",
		);
	try {
		await Effect.runPromise(Deferred.await(committed));
		abort.abort();
		expect(await call).toBe("aborted");
		expect(notifyFn).not.toHaveBeenCalled();
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
	}
	expect(await Effect.runPromise(Deferred.await(published))).toBe(project.projectId);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.config.meta.title).toBe("Committed after disconnect");
	expect(saved?.revision).toBeGreaterThan(project.revision);
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(project.projectId);
	expect(interrupted).toBe(false);
});
