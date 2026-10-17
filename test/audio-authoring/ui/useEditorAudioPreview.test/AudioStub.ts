import { vi } from "vitest";

export class AudioStub extends EventTarget {
	static instances: AudioStub[] = [];
	static initialPlayResult: Promise<void> | undefined;
	static initialDuration = 10;
	src: string;
	paused = true;
	ended = false;
	error: {
		readonly code: number;
		readonly message: string;
	} | null = null;
	currentTime = 0;
	duration = AudioStub.initialDuration;
	volume = 1;
	playResult?: Promise<void>;
	readonly load = vi.fn(() => {
		this.currentTime = 0;
		this.paused = true;
		this.error = null;
	});
	readonly removeAttribute = vi.fn((name: string) => {
		if (name === "src") this.src = "";
	});
	readonly playVolumes: number[] = [];

	constructor(src = "") {
		super();
		this.src = src;
		this.playResult = AudioStub.initialPlayResult;
		AudioStub.instances.push(this);
	}

	readonly play = vi.fn(() => {
		this.playVolumes.push(this.volume);
		this.paused = false;
		this.dispatchEvent(new Event("play"));
		return this.playResult ?? Promise.resolve();
	});

	readonly pause = vi.fn(() => {
		this.paused = true;
		this.dispatchEvent(new Event("pause"));
	});
}
