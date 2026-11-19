import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { GameWorkerTransport } from "~/game-worker/type/GameWorkerTransport";

/** The trusted main process starts one fixed C++ utility and transfers the private gameplay port. */
export const createElectronGameWorkerTransportFx = (
	closeEngineFn: (connectionId: string) => void,
): GameWorkerTransport.FactoryFx =>
	Effect.fn("createElectronGameWorkerTransportFx")(() =>
		Effect.callback<GameWorkerTransport, unknown>((resumeFn) => {
			const connectionId = crypto.randomUUID();
			const channel = new MessageChannel();
			let acquired = false;
			let terminated = false;
			let failure: unknown;
			let onErrorFn: ((cause: unknown) => void) | undefined;
			const terminateFn = () => {
				if (terminated) return;
				terminated = true;
				clearTimeout(timer);
				window.removeEventListener("message", statusFn);
				channel.port1.close();
				channel.port2.close();
				closeEngineFn(connectionId);
			};
			const failFn = (cause: unknown) => {
				if (terminated || failure !== undefined) return;
				failure = cause;
				if (acquired) onErrorFn?.(cause);
				else {
					terminateFn();
					resumeFn(Effect.fail(cause));
				}
			};
			const statusFn = (event: MessageEvent<unknown>) => {
				if (event.source !== window || event.origin !== window.location.origin) return;
				if (
					!isMatching(
						{
							channel: SerakkiElectronApi.channels.engineStatus,
							status: {
								connectionId,
								kind: P.union("ready", "lost"),
							},
						},
						event.data,
					)
				)
					return;
				if (event.data.status.kind === "lost") {
					failFn(new Error("The C++ engine process exited."));
					return;
				}
				if (acquired || terminated) return;
				acquired = true;
				clearTimeout(timer);
				resumeFn(
					Effect.succeed({
						postMessageFn: (message, transfer) =>
							channel.port1.postMessage(message, transfer ?? []),
						subscribeFn: (onMessageFn, errorFn) => {
							onErrorFn = errorFn;
							const messageFn = (incoming: MessageEvent<unknown>) =>
								onMessageFn(incoming.data);
							const messageErrorFn = () =>
								failFn({
									code: "invalid-message",
									message: "The C++ engine message could not be cloned.",
								});
							channel.port1.addEventListener("message", messageFn);
							channel.port1.addEventListener("messageerror", messageErrorFn);
							channel.port1.start();
							if (failure !== undefined) errorFn(failure);
							return () => {
								onErrorFn = undefined;
								channel.port1.removeEventListener("message", messageFn);
								channel.port1.removeEventListener("messageerror", messageErrorFn);
							};
						},
						terminateFn,
					}),
				);
			};
			const timer = setTimeout(
				() => failFn(new Error("The C++ engine did not start.")),
				15_000,
			);
			window.addEventListener("message", statusFn);
			try {
				window.postMessage(
					{
						channel: SerakkiElectronApi.channels.engineConnect,
						connectionId,
					},
					window.location.origin,
					[
						channel.port2,
					],
				);
			} catch (cause) {
				failFn(cause);
			}
			return Effect.sync(terminateFn);
		}),
	);
