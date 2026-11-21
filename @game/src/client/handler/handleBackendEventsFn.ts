import { Effect, Queue } from "effect";
import { z } from "zod";
import type { LocalBackend } from "~/server/service/LocalBackend";
/** SSE owns one notification generation; accepted operations belong to the independent client identity. */
export const handleBackendEventsFn = <
	Event extends {
		readonly type: string;
	},
>(
	request: Request,
	local: LocalBackend<Event> | undefined,
) => {
	if (local === undefined)
		return new Response(null, {
			status: 404,
		});
	const parsed = z.uuid().safeParse(request.headers.get("x-serakki-client"));
	if (!parsed.success)
		return new Response("Invalid client identity", {
			status: 400,
		});
	if (!local.clients.isActiveFn(parsed.data))
		return new Response("This application session was replaced.", {
			status: 410,
		});
	const client = local.clients.connectFn(parsed.data);
	const abort = new AbortController();
	const encoder = new TextEncoder();
	const disconnectFn = () => {
		request.signal.removeEventListener("abort", disconnectFn);
		abort.abort();
		local.clients.disconnectFn(client);
	};
	request.signal.addEventListener("abort", disconnectFn, {
		once: true,
	});
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			controller.enqueue(
				encoder.encode(
					`data: ${JSON.stringify({
						type: "connected",
						generation: client.generation,
					})}\n\n`,
				),
			);
		},
		async pull(controller) {
			try {
				const event = await Effect.runPromise(Queue.take(client.events), {
					signal: abort.signal,
				});
				controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
				if (event.type === "session-replaced") {
					controller.close();
					disconnectFn();
				}
			} catch (cause) {
				if (!abort.signal.aborted) controller.error(cause);
				disconnectFn();
			}
		},
		cancel() {
			request.signal.removeEventListener("abort", disconnectFn);
			disconnectFn();
		},
	});
	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream",
			"Cache-Control": "no-cache",
			Connection: "keep-alive",
		},
	});
};
