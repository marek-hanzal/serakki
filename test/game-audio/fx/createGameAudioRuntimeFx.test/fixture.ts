import { vi } from "vitest";

class AudioHarness extends EventTarget {
	preload = "";
	crossOrigin: string | null = null;
	src = "";
	currentTime = 0;
	duration = 120;
	paused = true;
	readyState = 1;
	readonly load = vi.fn();
	readonly play = vi.fn(async () => {
		this.paused = false;
		this.dispatchEvent(new Event("play"));
	});
	readonly pause = vi.fn(() => {
		this.paused = true;
		this.dispatchEvent(new Event("pause"));
	});
	readonly removeAttribute = vi.fn((name: string) => {
		if (name === "src") this.src = "";
	});
}

const gainNodeFn = () => ({
	connect: vi.fn(),
	disconnect: vi.fn(),
	gain: {
		value: 1,
		cancelScheduledValues: vi.fn(),
		linearRampToValueAtTime: vi.fn(),
		setValueAtTime: vi.fn(function (
			this: {
				value: number;
			},
			value: number,
		) {
			this.value = value;
		}),
	},
});

export const createGameAudioHarnessFn = () => {
	const audios: AudioHarness[] = [];
	const gains: Array<ReturnType<typeof gainNodeFn>> = [];
	let state: AudioContextState = "suspended";
	const resume = vi.fn(async () => {
		state = "running";
	});
	const close = vi.fn(async () => {
		state = "closed";
	});
	const context = {
		get state() {
			return state;
		},
		currentTime: 2,
		destination: {},
		createGain: vi.fn(() => {
			const gain = gainNodeFn();
			gains.push(gain);
			return gain;
		}),
		createMediaElementSource: vi.fn(() => ({
			connect: vi.fn(),
		})),
		resume,
		close,
	};
	const createContext = vi.fn(() => {
		state = "suspended";
		return context;
	});
	vi.stubGlobal(
		"Audio",
		vi.fn(function AudioMock() {
			const audio = new AudioHarness();
			audios.push(audio);
			return audio;
		}),
	);
	vi.stubGlobal(
		"AudioContext",
		vi.fn(function AudioContextMock() {
			return createContext();
		}),
	);
	return {
		audios,
		close,
		createContext,
		context,
		gains,
		resume,
	};
};
