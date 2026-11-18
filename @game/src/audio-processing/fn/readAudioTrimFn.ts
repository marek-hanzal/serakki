const SilenceAmplitude = 10 ** (-50 / 20);
const MinimumSilenceFrames = 4_800;
const RetainedSilenceFrames = 960;

/** An edge is silent only while every channel stays below -50 dB; internal pauses survive. */
export const readAudioTrimFn = (channels: ReadonlyArray<Float32Array>) => {
	const frames = channels[0]?.length ?? 0;
	let first = 0;
	while (
		first < frames &&
		channels.every((channel) => Math.abs(channel[first]) <= SilenceAmplitude)
	)
		first++;
	// A silent file still represents an authored duration, rather than an empty resource.
	if (first === frames)
		return {
			start: 0,
			end: frames,
		};
	let end = frames;
	while (
		end > first &&
		channels.every((channel) => Math.abs(channel[end - 1]) <= SilenceAmplitude)
	)
		end--;
	return {
		start: first >= MinimumSilenceFrames ? first - RetainedSilenceFrames : 0,
		end: frames - end >= MinimumSilenceFrames ? end + RetainedSilenceFrames : frames,
	};
};
