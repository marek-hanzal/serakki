import { createLocalTestApiFn } from "~test/application-backend/serverfn/createLocalTestApiFn";
import { Effect } from "effect";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";

export const createSessionHarnessFn = async (
	saves: GameSaveStorage,
	releaseClientFn = async (_id: string) => {},
) => {
	const clients = Effect.runSync(createBackendClientsFx());
	const { backend } = createDataApiTestFn({
		saves,
		clients,
		releaseClientFn,
	});
	await Effect.runPromise(clients.retireFx("client", () => Effect.void));
	const api = createLocalTestApiFn(backend);
	return {
		api,
		clients,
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
