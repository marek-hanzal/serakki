import { Effect } from "effect";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import { createBackendClientsFx } from "~/client/fx/createBackendClientsFx";
import { createMcpHarness } from "~test/authoring-mcp/http/support/createMcpHarness";
import { createApplicationApiTestHarnessFx } from "./createApplicationApiTestHarnessFx";

export const createSessionHarnessFn = async () => {
	const { ownership, repository } = await createMcpHarness();
	const clients = Effect.runSync(createBackendClientsFx<StudioEventSchema.Type>());
	const api = Effect.runSync(
		createApplicationApiTestHarnessFx(
			ownership,
			{
				type: "ready",
				repository,
			},
			{
				clients,
			},
		),
	);
	return {
		api,
		clients,
		repository,
	};
};

export const createDelayedBodyFn = (text: string) => {
	let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
	let readingFn = () => {};
	const reading = new Promise<void>((resolve) => {
		readingFn = resolve;
	});
	const body = new ReadableStream<Uint8Array>(
		{
			start(value) {
				controller = value;
			},
			pull() {
				readingFn();
			},
		},
		{
			highWaterMark: 0,
		},
	);
	return {
		body,
		reading,
		releaseFn: () => {
			controller?.enqueue(new TextEncoder().encode(text));
			controller?.close();
		},
	};
};
