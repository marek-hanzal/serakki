import { Cause, Effect, Fiber, Exit } from "effect";
import { expect, it, vi } from "vitest";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import { assertUnpublishedProjectIdFx } from "~/project-authoring/fx/assertUnpublishedProjectIdFx";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import {
	createRepositoryFx,
	createStorageFn,
} from "./createRemoteProjectRepositoryFx.test/storage";

const catalogs: readonly PackCatalogSchema.Type[] = (
	[
		"public",
		"premium",
		"community",
	] as const
).map((channel) => ({
	url: `https://${channel}.example.test/`,
	channel,
	games: [
		{
			projectId: `${channel}-game`,
			title: "Published game",
			runtime: "mini",
			version: "1.0",
			hash: "a".repeat(64),
			packUrl: `https://${channel}.example.test/${channel}-game/pack.json`,
		},
	],
}));
const urls = catalogs.map(({ url }) => url);
const readCatalogFn: typeof fetch = async (input, init) => {
	expect(init?.credentials).toBe("omit");
	expect(init?.signal).toBeInstanceOf(AbortSignal);
	const catalog = catalogs.find(({ url }) => String(input) === `${url}catalog/games.json`);
	if (catalog === undefined) throw new Error("Unexpected catalog source.");
	return Response.json(catalog);
};

it("rejects published IDs in every channel before private storage or memory mutation", async () => {
	const storage = createStorageFn();
	const listFn = vi.spyOn(storage.fileSystem, "listFx");
	const fetchFn = vi.fn(readCatalogFn);
	const repository = await Effect.runPromise(
		createRepositoryFx(storage.fileSystem, (id) =>
			assertUnpublishedProjectIdFx(id, urls, fetchFn),
		),
	);
	for (const catalog of catalogs) {
		const result = await Effect.runPromise(
			Effect.flip(
				createFreshProjectFx(`${catalog.channel}-game`).pipe(
					Effect.provideService(ProjectRepository, repository),
				),
			),
		);
		expect(result).toMatchObject({
			operation: "create-project",
			reason: "published-id",
		});
	}
	expect(listFn).not.toHaveBeenCalled();
	expect(storage.files.size).toBe(0);
	expect(repository.readResourcesFn()).toEqual([]);
	expect(fetchFn).toHaveBeenCalledTimes(9);
});

it("fails closed on an unavailable source and rereads publication on retry before accepting any write", async () => {
	const storage = createStorageFn();
	let unavailable = true;
	const fetchFn = vi.fn<typeof fetch>((input, init) =>
		unavailable && String(input).startsWith(catalogs[1]!.url)
			? Promise.resolve(
					new Response(null, {
						status: 503,
					}),
				)
			: readCatalogFn(input, init),
	);
	const repository = await Effect.runPromise(
		createRepositoryFx(storage.fileSystem, (id) =>
			assertUnpublishedProjectIdFx(id, urls, fetchFn),
		),
	);
	const createFx = createFreshProjectFx("unpublished").pipe(
		Effect.provideService(ProjectRepository, repository),
	);
	expect(await Effect.runPromise(Effect.flip(createFx))).toMatchObject({
		operation: "create-project",
	});
	expect(storage.files.size).toBe(0);
	expect(repository.readResourcesFn()).toEqual([]);
	unavailable = false;
	expect((await Effect.runPromise(createFx)).projectId).toBe("unpublished");
	await Effect.runPromise(repository.awaitIdleFx);
	expect(storage.files.size).toBeGreaterThan(0);
	expect(fetchFn).toHaveBeenCalledTimes(6);
});

it("interrupts pending catalog checks before allocating a project and refuses an unconfigured catalog set", async () => {
	const storage = createStorageFn();
	let startedFn = () => {};
	const started = new Promise<void>((resolveFn) => {
		startedFn = resolveFn;
	});
	const fetchFn = vi.fn<typeof fetch>(
		(_input, init) =>
			new Promise<Response>((_resolveFn, rejectFn) => {
				startedFn();
				init?.signal?.addEventListener("abort", () => rejectFn(new Error("Aborted")), {
					once: true,
				});
			}),
	);
	const repository = await Effect.runPromise(
		createRepositoryFx(storage.fileSystem, (id) =>
			assertUnpublishedProjectIdFx(id, urls, fetchFn),
		),
	);
	const fiber = Effect.runFork(
		createFreshProjectFx("cancelled").pipe(
			Effect.provideService(ProjectRepository, repository),
		),
	);
	await started;
	await Effect.runPromise(Fiber.interrupt(fiber));
	const exit = await Effect.runPromise(Fiber.await(fiber));
	expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
	expect(fetchFn.mock.calls.every(([, init]) => init?.signal?.aborted)).toBe(true);
	expect(storage.files.size).toBe(0);
	expect(repository.readResourcesFn()).toEqual([]);
	expect(
		await Effect.runPromise(Effect.flip(assertUnpublishedProjectIdFx("draft", [], fetchFn))),
	).toMatchObject({
		operation: "create-project",
	});
});
