import { Effect } from "effect";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createMcpHarness } from "~test/authoring-mcp/http/support/createMcpHarness";
import { createApplicationApiTestHarnessFx } from "./createApplicationApiTestHarnessFx";

export const createSessionHarnessFn = async (
	saves: GameSaveStorage,
	releaseClientFn = async (_id: string) => {},
) => {
	const { ownership, repository } = await createMcpHarness();
	const clients = Effect.runSync(createBackendClientsFx());
	const api = Effect.runSync(
		createApplicationApiTestHarnessFx(
			ownership,
			{
				type: "ready",
				repository,
			},
			{
				clients,
				saves,
				releaseClientFn,
			},
		),
	);
	return {
		api,
		clients,
		repository,
	};
};

const unusedFx = Effect.die("Unexpected save operation");
export const unusedSaves: GameSaveStorage = {
	readFx: () => unusedFx,
	writeFx: () => unusedFx,
	clearFx: () => unusedFx,
	listFx: () => unusedFx,
	restoreFx: () => unusedFx,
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
