import { Effect, PlatformError, Stream } from "effect";
import * as ChildProcess from "effect/process/ChildProcess";

const maxDiagnosticBytes = 1024 * 1024;

const readBoundedOutputFx = (stream: Stream.Stream<Uint8Array, PlatformError.PlatformError>) =>
	Effect.gen(function* () {
		let bytes = 0;
		return yield* stream.pipe(
			Stream.mapEffect((chunk) => {
				bytes += chunk.byteLength;
				return bytes > maxDiagnosticBytes
					? Effect.fail(new Error("FFmpeg diagnostics exceeded the output limit."))
					: Effect.succeed(chunk);
			}),
			Stream.decodeText,
			Stream.mkString,
		);
	});

/** Closing this operation scope joins child termination before callers remove temporary output. */
const runFfmpegFx = (args: ReadonlyArray<string>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const child = yield* ChildProcess.make("ffmpeg", args, {
				stdin: "ignore",
				windowsHide: true,
				forceKillAfter: "500 millis",
			});
			// Admitted GUI writes are masked; stop the process on read failure so sibling readers settle.
			const readOutputFx = (stream: typeof child.stdout) =>
				readBoundedOutputFx(stream).pipe(
					Effect.catch((cause) =>
						child
							.kill({
								forceKillAfter: "500 millis",
							})
							.pipe(Effect.ignore, Effect.andThen(Effect.fail(cause))),
					),
				);
			const result = yield* Effect.all(
				{
					stdout: readOutputFx(child.stdout),
					stderr: readOutputFx(child.stderr),
					exitCode: child.exitCode,
				},
				{
					concurrency: "unbounded",
				},
			);
			if (result.exitCode !== 0)
				return yield* Effect.fail(
					new Error(`FFmpeg exited with code ${result.exitCode}.`, {
						cause: result,
					}),
				);
			return result;
		}),
	);

const silenceThreshold = "-50dB";
const silenceDurationSeconds = 0.1;
const retainedEdgeSilenceSeconds = 0.02;

const readEdgeTrimFilterFn = ({ stderr, stdout }: { stderr: string; stdout: string }) => {
	const durationMatch = [
		...stdout.matchAll(/^out_time_us=(\d+)$/gm),
	].at(-1);
	const durationSeconds =
		durationMatch === undefined ? undefined : Number(durationMatch[1]) / 1_000_000;
	const events = [
		...stderr.matchAll(/silence_(start|end):\s*(-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)/gi),
	];
	const intervals: Array<{
		readonly end: number;
		readonly start: number;
	}> = [];
	let start: number | undefined;
	for (const event of events) {
		const seconds = Number(event[2]);
		if (!Number.isFinite(seconds)) continue;
		if (event[1] === "start") {
			start = seconds;
			continue;
		}
		if (start === undefined) continue;
		intervals.push({
			end: seconds,
			start,
		});
		start = undefined;
	}
	const leading = intervals[0]?.start <= 0.01 ? intervals[0] : undefined;
	const trailing =
		durationSeconds === undefined ||
		Math.abs((intervals.at(-1)?.end ?? 0) - durationSeconds) > 0.05
			? undefined
			: intervals.at(-1);
	const trimStartSeconds =
		leading === undefined ? 0 : Math.max(0, leading.end - retainedEdgeSilenceSeconds);
	const trimEndSeconds =
		trailing === undefined || durationSeconds === undefined
			? durationSeconds
			: Math.min(durationSeconds, trailing.start + retainedEdgeSilenceSeconds);
	if (trimEndSeconds !== undefined && trimEndSeconds <= trimStartSeconds) return undefined;
	const options = [
		...(trimStartSeconds > 0
			? [
					`start=${trimStartSeconds.toFixed(6)}`,
				]
			: []),
		...(durationSeconds !== undefined &&
		trimEndSeconds !== undefined &&
		trimEndSeconds < durationSeconds
			? [
					`end=${trimEndSeconds.toFixed(6)}`,
				]
			: []),
	];
	return options.length === 0 ? undefined : `atrim=${options.join(":")},asetpts=PTS-STARTPTS`;
};

const isMissingCommandFn = (cause: unknown) =>
	cause instanceof PlatformError.PlatformError && cause.reason._tag === "NotFound";

export namespace transcodeAudioResourceFileFx {
	export interface Props {
		readonly skipWithoutEdgeTrim: boolean;
		readonly source: string;
		readonly target: string;
	}
}

/** Uses a PATH-visible FFmpeg to detect silent edges and stream one source into Ogg/Opus. */
export const transcodeAudioResourceFileFx = Effect.fn("transcodeAudioResourceFileFx")(
	({ skipWithoutEdgeTrim, source, target }: transcodeAudioResourceFileFx.Props) =>
		Effect.gen(function* () {
			const analysis = yield* runFfmpegFx([
				"-nostdin",
				"-hide_banner",
				"-loglevel",
				"info",
				"-stats_period",
				"3600",
				"-i",
				source,
				"-map",
				"0:a:0",
				"-vn",
				"-af",
				`silencedetect=noise=${silenceThreshold}:d=${silenceDurationSeconds}`,
				"-progress",
				"pipe:1",
				"-nostats",
				"-f",
				"null",
				"-",
			]);
			const edgeTrimFilter = readEdgeTrimFilterFn(analysis);
			if (skipWithoutEdgeTrim && edgeTrimFilter === undefined) return false;
			yield* runFfmpegFx([
				"-nostdin",
				"-hide_banner",
				"-loglevel",
				"error",
				"-y",
				"-i",
				source,
				"-map",
				"0:a:0",
				"-vn",
				"-map_metadata",
				"-1",
				...(edgeTrimFilter === undefined
					? []
					: [
							"-af",
							edgeTrimFilter,
						]),
				"-c:a",
				"libopus",
				"-ar",
				"48000",
				"-f",
				"ogg",
				target,
			]);
			return true;
		}).pipe(
			Effect.mapError((cause) =>
				isMissingCommandFn(cause)
					? new Error("FFmpeg is unavailable in PATH.", {
							cause,
						})
					: new Error("FFmpeg could not process this audio file.", {
							cause,
						}),
			),
		),
);
