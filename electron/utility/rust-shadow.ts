import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { loadNativeGameEngineFx } from "~/game-worker-shadow/fx/loadNativeGameEngineFx";
import type { NativeGameEngine } from "~/game-worker-shadow/type/NativeGameEngine";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";

const binding = process.argv[process.argv.length - 1];

process.parentPort.once("message", ({ ports }) => {
	const [port] = ports;
	if (port === undefined) process.exit(1);
	let engine: NativeGameEngine | undefined;
	port.once("close", () => {
		engine?.free();
		process.exit();
	});
	port.on("message", ({ data }: { readonly data: unknown }) => {
		try {
			if (
				!isMatching(
					{
						kind: P.union("initialize", "command"),
						source: P.instanceOf(Uint8Array),
					},
					data,
				)
			)
				throw new Error("Invalid native shadow request.");
			let reply: RustShadowTransport.Success;
			if (data.kind === "initialize" && engine === undefined) {
				const factory = Effect.runSync(loadNativeGameEngineFx(binding));
				engine = factory.createFn(data.source);
				reply = {
					kind: "initialized",
					checkpoint: engine.snapshot(),
				};
			} else if (data.kind === "command" && engine !== undefined) {
				reply = {
					kind: "applied",
					reply: engine.command(data.source),
					checkpoint: engine.snapshot(),
				};
			} else throw new Error("Native shadow request is out of sequence.");
			port.postMessage(reply satisfies RustShadowTransport.Reply);
		} catch (cause) {
			port.postMessage({
				kind: "failure",
				cause,
			} satisfies RustShadowTransport.Reply);
		}
	});
	port.start();
});
