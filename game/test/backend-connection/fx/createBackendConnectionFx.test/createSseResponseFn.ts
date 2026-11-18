export interface TestSseStream {
	readonly writeSSE: (event: { readonly data: string; readonly retry?: number }) => Promise<void>;
	readonly close: () => Promise<void>;
	readonly onAbort: (listenerFn: () => void) => void;
}
export const createSseResponseFn = (
	request: Request,
	useFn: (stream: TestSseStream) => Promise<void>,
) => {
	const encoder = new TextEncoder();
	const listeners = new Set<() => void>();
	let closed = false;
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			const abortFn = () => {
				for (const listenerFn of listeners) listenerFn();
				listeners.clear();
			};
			request.signal.addEventListener("abort", abortFn, {
				once: true,
			});
			void useFn({
				writeSSE: async ({ data, retry }) => {
					if (!closed)
						controller.enqueue(
							encoder.encode(
								`${retry === undefined ? "" : `retry: ${retry}\n`}data: ${data}\n\n`,
							),
						);
				},
				close: async () => {
					if (!closed) {
						closed = true;
						controller.close();
						request.signal.removeEventListener("abort", abortFn);
						abortFn();
					}
				},
				onAbort: (listenerFn) => {
					listeners.add(listenerFn);
				},
			}).catch((cause) => {
				if (!closed) controller.error(cause);
			});
		},
		cancel() {
			closed = true;
			for (const listenerFn of listeners) listenerFn();
			listeners.clear();
		},
	});
	return new Response(stream, {
		headers: {
			"Content-Type": "text/event-stream",
		},
	});
};
