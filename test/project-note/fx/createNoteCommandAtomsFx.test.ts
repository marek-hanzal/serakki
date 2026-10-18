import { Cause, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { createFixtureFn, note } from "./createNoteCommandAtomsFx.test/fixture";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import { createHttpEditorProjectHostFx } from "~/project-authoring/fx/createHttpEditorProjectHostFx";

it("shares one scoped subscription and read across consumers and binds reconnects to the exact project", async () => {
	const listeners = new Set<(event: BackendEventSchema.Type) => void>();
	const fetchFn = vi.fn<typeof fetch>(() => Promise.reject(new Error("Unexpected HTTP request")));
	const host = Effect.runSync(
		createHttpEditorProjectHostFx.pipe(
			Effect.provideService(BackendConnection, {
				baseUrl: "http://localhost/api",
				clientId: "notes-test",
				fetchFn,
				readyFx: Effect.void,
				subscribeSessionReplacedFn: () => () => undefined,
				localEvents: {
					fetchFn,
					readyFx: Effect.void,
					subscribeFn: (listenerFn) => {
						listeners.add(listenerFn);
						return () => {
							listeners.delete(listenerFn);
						};
					},
				},
			}),
		),
	);
	const f = await createFixtureFn(host);
	const releaseSecondFn = f.registry.mount(f.lifecycle);
	expect(listeners.size).toBe(1);
	expect(f.listFn).toHaveBeenCalledTimes(1);
	for (const listenerFn of listeners)
		listenerFn({
			type: "project-changed",
			projectId: "another-project",
		});
	expect(f.listFn).toHaveBeenCalledTimes(1);
	f.publishFn([
		{
			...note,
			content: "Updated without project revision",
			updatedAtMs: 2,
		},
	]);
	for (const listenerFn of listeners)
		listenerFn({
			type: "connected",
			generation: crypto.randomUUID(),
		});
	await vi.waitFor(() =>
		expect(f.registry.get(f.stream)?.[0].content).toBe("Updated without project revision"),
	);
	expect(f.listFn).toHaveBeenCalledTimes(2);
	f.releaseFn();
	expect(listeners.size).toBe(1);
	releaseSecondFn();
	await vi.waitFor(() => expect(listeners.size).toBe(0));
	expect(fetchFn).not.toHaveBeenCalled();
});

it.each([
	false,
	true,
])(
	"coalesces invalidations through an accepted write without erasing its settlement (failure: %s)",
	async (fail) => {
		const f = await createFixtureFn();
		let releaseFn: () => void = () => undefined;
		const gate = new Promise<void>((resolveFn) => {
			releaseFn = resolveFn;
		});
		const failure = new ProjectRepositoryError({
			operation: "create-note",
			message: "Write failed",
		});
		f.createFn.mockImplementationOnce(() =>
			Effect.promise(() => gate).pipe(
				Effect.andThen(
					fail
						? Effect.fail(failure)
						: Effect.succeed({
								...note,
								noteId: "created",
								content: "Accepted",
							}),
				),
			),
		);
		const releaseSecondFn = f.registry.mount(f.lifecycle);
		f.registry.set(f.command, {
			action: "create",
			content: "Accepted",
			itemUids: [],
			resourceUids: [],
		});
		await vi.waitFor(() => expect(f.registry.get(f.command).waiting).toBe(true));
		f.publishFn([
			{
				...note,
				content: "Canonical after write",
			},
		]);
		f.emitFn();
		f.emitFn();
		f.emitFn();
		f.releaseFn();
		expect(f.listFn).toHaveBeenCalledTimes(1);
		releaseFn();
		await vi.waitFor(() =>
			expect(f.registry.get(f.stream)?.[0].content).toBe("Canonical after write"),
		);
		expect(f.listFn).toHaveBeenCalledTimes(2);
		const result = f.registry.get(f.command);
		expect(result.waiting).toBe(false);
		if (fail) {
			expect(AsyncResult.isFailure(result)).toBe(true);
			if (AsyncResult.isFailure(result)) expect(result.cause).toEqual(Cause.fail(failure));
		} else expect(AsyncResult.isSuccess(result)).toBe(true);
		releaseSecondFn();
	},
);

it("retains invalidation arriving during a read and refreshes the same-revision replacement", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	f.listFn.mockImplementationOnce(() =>
		Effect.promise(() => gate).pipe(
			Effect.as([
				note,
			]),
		),
	);
	f.emitFn();
	await vi.waitFor(() => expect(f.registry.get(f.refresh).waiting).toBe(true));
	f.publishFn([
		{
			...note,
			content: "Newest",
			updatedAtMs: 3,
		},
	]);
	f.emitFn();
	f.emitFn();
	f.registry.set(EditorProjectReplacementEpochAtom(note.projectId), 1);
	releaseFn();
	await vi.waitFor(() => expect(f.registry.get(f.stream)?.[0].content).toBe("Newest"));
	expect(f.listFn).toHaveBeenCalledTimes(3);
});

it("does not let an older explicit read replace the accepted write publication", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	f.listFn.mockImplementationOnce(() =>
		Effect.promise(() => gate).pipe(
			Effect.as([
				note,
			]),
		),
	);
	f.registry.set(f.refresh, undefined);
	await vi.waitFor(() => expect(f.registry.get(f.refresh).waiting).toBe(true));
	f.registry.set(f.command, {
		action: "create",
		content: "Accepted",
		itemUids: [],
		resourceUids: [],
	});
	await vi.waitFor(() => expect(f.registry.get(f.stream)?.[0].noteId).toBe("created"));
	releaseFn();
	await vi.waitFor(() => expect(f.registry.get(f.refresh).waiting).toBe(false));
	expect(f.registry.get(f.stream)?.[0].noteId).toBe("created");
});

it("retires queued and late callbacks on the last unmount and rereads on remount", async () => {
	const f = await createFixtureFn();
	let completeReadFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		completeReadFn = resolveFn;
	});
	f.listFn.mockImplementationOnce(() =>
		Effect.promise(() => gate).pipe(
			Effect.as([
				note,
			]),
		),
	);
	f.emitFn();
	await vi.waitFor(() => expect(f.registry.get(f.refresh).waiting).toBe(true));
	f.emitFn();
	const retiredFn = [
		...f.listeners,
	][0];
	f.releaseFn();
	await vi.waitFor(() => expect(f.listeners.size).toBe(0));
	retiredFn(note.projectId);
	expect(f.listFn).toHaveBeenCalledTimes(2);
	f.publishFn([
		{
			...note,
			content: "After remount",
		},
	]);
	const releaseFn = f.registry.mount(f.lifecycle);
	await vi.waitFor(() => expect(f.registry.get(f.stream)?.[0].content).toBe("After remount"));
	completeReadFn();
	await new Promise<void>((resolveFn) => queueMicrotask(resolveFn));
	expect(f.registry.get(f.stream)?.[0].content).toBe("After remount");
	expect(f.listFn).toHaveBeenCalledTimes(3);
	releaseFn();
});
