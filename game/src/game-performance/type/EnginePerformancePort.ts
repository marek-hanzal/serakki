/** Browser and utility hosts bind their concrete message-port APIs at the process entry. */
export interface EnginePerformancePort {
	readonly postMessageFn: (value: unknown) => void;
	readonly subscribeFn: (onMessageFn: (value: unknown) => void) => () => void;
	readonly closeFn: () => void;
}
