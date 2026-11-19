import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
	createSessionHarnessFn,
	createDelayedBodyFn,
	unusedSaves,
} from "./createApplicationApiFx.test/createSessionHarnessFn";

it("settles an admitted write before a new app session opens and prevents old SSE reconnect from reclaiming ownership", async () => {
	const started = Effect.runSync(Deferred.make<void>());
	const finish = Effect.runSync(Deferred.make<void>());
	const order: string[] = [];
	let saved = new Uint8Array();
	const release = vi.fn(async (id: string) => {
		order.push(`release:${id}`);
	});
	const { api, clients } = await createSessionHarnessFn(
		{
			...unusedSaves,
			writeFx: (_key, bytes) =>
				Effect.gen(function* () {
					order.push("write-start");
					yield* Deferred.succeed(started, undefined);
					yield* Deferred.await(finish);
					saved = Uint8Array.from(bytes);
					order.push("write-commit");
				}),
			readFx: () => Effect.sync(() => saved),
		},
		release,
	);
	const idA = crypto.randomUUID();
	const idB = crypto.randomUUID();
	expect(
		(
			await api.request("/api/events", {
				headers: {
					"x-serakki-client": idA,
				},
			})
		).status,
	).toBe(410);
	expect(
		(
			await api.request("/api/client/open", {
				method: "POST",
				headers: {
					"x-serakki-client": idA,
				},
			})
		).status,
	).toBe(200);
	const streamA = await api.request("/api/events", {
		headers: {
			"x-serakki-client": idA,
		},
	});
	const readerA = streamA.body!.getReader();
	await readerA.read();
	const clientA = clients.readFn(idA);
	if (clientA === undefined) throw new Error("Missing active SSE client");
	const disconnected = vi.fn();
	clients.subscribeDisconnectFn(disconnected);
	const headersA = {
		"x-serakki-client": idA,
		"x-serakki-generation": clientA.generation,
	};
	let readerB: ReadableStreamDefaultReader<Uint8Array> | undefined;
	try {
		const write = api.request(
			`/api/saves/write?packageId=${encodeURIComponent(JSON.stringify("game"))}`,
			{
				method: "POST",
				headers: headersA,
				body: new Uint8Array([
					1,
					2,
					3,
				]),
			},
		);
		await Effect.runPromise(Deferred.await(started));
		let opened = false;
		const open = Promise.resolve(
			api.request("/api/client/open", {
				method: "POST",
				headers: {
					"x-serakki-client": idB,
				},
			}),
		).then((response) => {
			opened = true;
			order.push("open:B");
			return response;
		});
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(opened).toBe(false);
		expect(clients.isActiveFn(idA)).toBe(true);
		expect(release).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(finish, undefined));
		expect((await write).status).toBe(200);
		expect((await open).status).toBe(200);
		expect(order).toEqual([
			"write-start",
			"write-commit",
			`release:${idA}`,
			"open:B",
		]);
		expect(disconnected).toHaveBeenCalledExactlyOnceWith(clientA);
		expect(new TextDecoder().decode((await readerA.read()).value)).toContain(
			'"type":"session-replaced"',
		);
		expect((await readerA.read()).done).toBe(true);
		expect(
			(
				await api.request("/api/events", {
					headers: {
						"x-serakki-client": idA,
					},
				})
			).status,
		).toBe(410);
		const streamB = await api.request("/api/events", {
			headers: {
				"x-serakki-client": idB,
			},
		});
		readerB = streamB.body!.getReader();
		await readerB.read();
		const clientB = clients.readFn(idB);
		if (clientB === undefined) throw new Error("Missing replacement SSE client");
		const read = await api.request(
			`/api/saves/read?packageId=${encodeURIComponent(JSON.stringify("game"))}`,
			{
				headers: {
					"x-serakki-client": idB,
					"x-serakki-generation": clientB.generation,
				},
			},
		);
		expect(new Uint8Array(await read.arrayBuffer())).toEqual(saved);
		expect(
			(
				await api.request("/api/saves/clear", {
					method: "POST",
					headers: headersA,
					body: '{"packageId":"game"}',
				})
			).status,
		).toBe(410);
		await api.request("/api/client/close", {
			method: "POST",
			headers: headersA,
		});
		expect(clients.isActiveFn(idB)).toBe(true);
		expect(release).toHaveBeenCalledTimes(1);
	} finally {
		Effect.runSync(Deferred.succeed(finish, undefined));
		await readerA.cancel();
		await readerB?.cancel();
		clients.closeFn();
	}
});

it("rejects an old binary save body after app session replacement", async () => {
	const written = vi.fn();
	const { api, clients } = await createSessionHarnessFn({
		...unusedSaves,
		writeFx: () => Effect.sync(written),
	});
	const idA = crypto.randomUUID();
	const idB = crypto.randomUUID();
	await api.request("/api/client/open", {
		method: "POST",
		headers: {
			"x-serakki-client": idA,
		},
	});
	const binary = createDelayedBodyFn("save data");
	const init = {
		method: "POST",
		headers: {
			"x-serakki-client": idA,
			"content-type": "application/octet-stream",
		},
		body: binary.body,
		duplex: "half",
	};
	try {
		const pending = api.fetch(
			new Request("http://localhost/api/saves/write?packageId=%22game%22", init),
		);
		await binary.reading;
		expect(
			(
				await api.request("/api/client/open", {
					method: "POST",
					headers: {
						"x-serakki-client": idB,
					},
				})
			).status,
		).toBe(200);
		binary.releaseFn();
		expect((await pending).status).toBe(410);
		expect(written).not.toHaveBeenCalled();
	} finally {
		clients.closeFn();
	}
});
