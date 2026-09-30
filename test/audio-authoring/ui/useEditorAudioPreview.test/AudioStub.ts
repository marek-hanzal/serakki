import { vi } from "vitest";

export class AudioStub extends EventTarget {
	static instances: AudioStub[] = [];
	readonly src: string;
	paused = true;
	currentTime = 0;
	duration = 10;
	volume = 1;
	playResult?: Promise<void>;
	readonly load = vi.fn();
	readonly removeAttribute = vi.fn();

	constructor(src: string) {
		super();
		this.src = src;
		AudioStub.instances.push(this);
	}

	readonly play = vi.fn(() => {
		if (this.playResult !== undefined) return this.playResult;
		this.paused = false;
		this.dispatchEvent(new Event("play"));
		return Promise.resolve();
	});

	readonly pause = vi.fn(() => {
		this.paused = true;
		this.dispatchEvent(new Event("pause"));
	});
}
