/** One ordered, disposable replay channel. The TypeScript session never waits for it. */
export interface RustShadowTransport {
	readonly initializeFn: (input: Uint8Array) => Promise<Uint8Array>;
	readonly commandFn: (input: Uint8Array) => Promise<RustShadowTransport.Applied>;
	readonly closeFn: () => void;
}

export namespace RustShadowTransport {
	export interface Request {
		readonly kind: "initialize" | "command";
		readonly source: Uint8Array;
	}

	export interface Applied {
		readonly reply: Uint8Array;
		readonly checkpoint: Uint8Array;
	}

	export type Success =
		| {
				readonly kind: "initialized";
				readonly checkpoint: Uint8Array;
		  }
		| (Applied & {
				readonly kind: "applied";
		  });
	export type Reply =
		| Success
		| {
				readonly kind: "failure";
				readonly cause: unknown;
		  };
}
