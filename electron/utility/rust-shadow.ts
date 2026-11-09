import { isMatching, P } from "ts-pattern";
import { loadNativeRustEngineFn } from "~/game-worker-shadow/fn/loadNativeRustEngineFn";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";

const binding = process.argv[process.argv.length - 1];

process.parentPort.once("message", ({ ports }) => {
	const [port] = ports;
	if (port === undefined) process.exit(1);
	let engine: ReturnType<ReturnType<typeof loadNativeRustEngineFn>["fromSessionFn"]> | undefined;

	port.once("close", () => {
		engine?.free();
		process.exit();
	});
	port.on("message", ({ data }: { readonly data: unknown }) => {
		try {
			if (
				!isMatching(
					{
						kind: P.union("initialize", "apply"),
						source: P.string,
						identities: P.string,
					},
					data,
				)
			)
				throw new Error("Invalid Rust shadow request.");

			let applied: RustShadowTransport.Applied;
			if (data.kind === "initialize" && engine === undefined) {
				engine = loadNativeRustEngineFn(binding).fromSessionFn(
					data.source,
					data.identities,
				);
				applied = {
					source: engine.bootstrap_json(),
				};
			} else if (data.kind === "apply" && engine !== undefined) {
				applied = isMatching(
					{
						measure: true,
					},
					data,
				)
					? engine.apply_recorded_measured_json(data.source, data.identities)
					: {
							source: engine.apply_recorded_json(data.source, data.identities),
						};
			} else {
				throw new Error("Rust shadow request is out of sequence.");
			}
			port.postMessage({
				kind: "result",
				...applied,
			} satisfies RustShadowTransport.Reply);
		} catch (cause) {
			port.postMessage({
				kind: "failure",
				cause,
			} satisfies RustShadowTransport.Reply);
		}
	});
	port.start();
});
