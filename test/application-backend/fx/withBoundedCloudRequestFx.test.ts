import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { withBoundedCloudRequestFx } from "~/application-backend/fx/withBoundedCloudRequestFx";

it("keeps a stream overflow authoritative when the decoder catches its read error", async () => {
	const request = new Request("https://app.example.test/_server/save", {
		method: "POST",
		body: "123456789",
	});
	const result = await Effect.runPromise(
		withBoundedCloudRequestFx({
			request,
			maxBytes: 8,
			handleRequestFn: (incoming) => incoming.json().catch(() => "decoder fallback"),
		}).pipe(Effect.result),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "limit",
		},
	});
});

it("cancels a stalled body at the existing 15-second deadline without requiring a length", async () => {
	const timeout = new AbortController();
	const deadlineFn = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
	const cancelFn = vi.fn();
	let startedFn = () => {};
	const started = new Promise<void>((resolve) => {
		startedFn = resolve;
	});
	const options = {
		method: "POST",
		body: new ReadableStream({
			cancel: cancelFn,
		}),
		duplex: "half",
	};
	const request = new Request("https://app.example.test/_server/save", options);
	try {
		const result = Effect.runPromise(
			withBoundedCloudRequestFx({
				request,
				maxBytes: 8,
				handleRequestFn: (incoming) => {
					startedFn();
					return incoming.text().catch(() => "decoder fallback");
				},
			}).pipe(Effect.result),
		);
		await started;
		timeout.abort();
		expect(await result).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "body",
			},
		});
		expect(deadlineFn).toHaveBeenCalledWith(15_000);
		expect(cancelFn).toHaveBeenCalledOnce();
	} finally {
		deadlineFn.mockRestore();
	}
});

it("does not apply the body deadline to handler work after a complete read", async () => {
	const timeout = new AbortController();
	const deadlineFn = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
	try {
		const value = await Effect.runPromise(
			withBoundedCloudRequestFx({
				request: new Request("https://app.example.test/_server/save", {
					method: "POST",
					body: "{}",
				}),
				maxBytes: 8,
				handleRequestFn: async (incoming) => {
					const body = await incoming.json();
					timeout.abort();
					return body;
				},
			}),
		);
		expect(value).toEqual({});
	} finally {
		deadlineFn.mockRestore();
	}
});

it("cancels stalled reads on caller abort and leaves unread early-response input with the HTTP host", async () => {
	for (const read of [
		true,
		false,
	]) {
		const controller = new AbortController();
		const cancelFn = vi.fn();
		const options = {
			method: "POST",
			body: new ReadableStream({
				cancel: cancelFn,
			}),
			signal: controller.signal,
			duplex: "half",
		};
		const result = await Effect.runPromise(
			withBoundedCloudRequestFx({
				request: new Request("https://app.example.test/_server/save", options),
				maxBytes: 8,
				handleRequestFn: async (incoming) => {
					if (!read) return "early rejection";
					const pending = incoming.text();
					controller.abort();
					return pending;
				},
			}).pipe(Effect.result),
		);
		expect(result).toMatchObject(
			read
				? {
						_tag: "Failure",
						failure: {
							reason: "body",
						},
					}
				: {
						_tag: "Success",
						success: "early rejection",
					},
		);
		expect(cancelFn).toHaveBeenCalledTimes(read ? 1 : 0);
	}
});

it("retires partially consumed input on handler settlement without masking an unrelated failure", async () => {
	const timeout = new AbortController();
	const deadlineFn = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
	try {
		for (const fails of [
			false,
			true,
		]) {
			const cancelFn = vi.fn();
			const handlerError = new Error("Handler failure");
			const body = new ReadableStream({
				start(controller) {
					controller.enqueue(
						new Uint8Array([
							1,
						]),
					);
				},
				cancel: cancelFn,
			});
			const options = {
				method: "POST",
				body,
				duplex: "half",
			};
			const result = await Effect.runPromise(
				withBoundedCloudRequestFx({
					request: new Request("https://app.example.test/_server/save", options),
					maxBytes: 8,
					handleRequestFn: async (incoming) => {
						const reader = incoming.body?.getReader();
						await reader?.read();
						reader?.releaseLock();
						if (fails) throw handlerError;
						return "early response";
					},
				}).pipe(Effect.result),
			);
			expect(result).toMatchObject(
				fails
					? {
							_tag: "Failure",
							failure: handlerError,
						}
					: {
							_tag: "Success",
							success: "early response",
						},
			);
			expect(cancelFn).toHaveBeenCalledOnce();
		}
	} finally {
		deadlineFn.mockRestore();
	}
});
