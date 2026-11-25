import { writeFileSync } from "node:fs";
import { join } from "node:path";

/** Captures the native request and both replies at the first divergence. */
export const divergeFn = ({
	output,
	operation,
	cycle,
	tick,
	command,
	input,
	expected,
	actual,
	checkpoint,
	cause,
}: {
	output: string;
	operation: string;
	cycle: number;
	tick: number;
	command: number;
	input: Uint8Array;
	expected?: Uint8Array;
	actual?: Uint8Array;
	checkpoint?: {
		readonly bytes: Uint8Array;
		readonly command: number;
	};
	cause?: unknown;
}): never => {
	const report = join(output, "divergence.json");
	writeFileSync(join(output, "request.skb3"), input);
	if (expected) writeFileSync(join(output, "reference.skb3"), expected);
	if (actual) writeFileSync(join(output, "restored.skb3"), actual);
	if (checkpoint) writeFileSync(join(output, "last-equal-checkpoint.skb3"), checkpoint.bytes);
	const hostError = cause !== null && typeof cause === "object" ? cause : undefined;
	const nativeCode =
		hostError && "code" in hostError && typeof hostError.code === "number"
			? hostError.code
			: undefined;
	if (hostError && "nativeError" in hostError && hostError.nativeError instanceof Uint8Array)
		writeFileSync(join(output, "failure.skb3"), hostError.nativeError);
	writeFileSync(
		report,
		JSON.stringify(
			{
				operation,
				cycle,
				tick,
				command,
				checkpointCommand: checkpoint?.command,
				nativeCode,
				cause: cause === undefined ? undefined : String(cause),
			},
			null,
			2,
		) + "\n",
	);
	throw new Error(
		`Session divergence at ${operation} in cycle ${cycle}, Tick ${tick}. See ${report}`,
		{
			cause,
		},
	);
};
