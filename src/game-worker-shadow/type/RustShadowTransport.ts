/** One ordered, disposable replay channel. The TypeScript session never waits for it. */
export interface RustShadowTransport {
	readonly initializeFn: (sessionJson: string, identitiesJson: string) => Promise<string>;
	readonly applyRecordedFn: (operationJson: string, identitiesJson: string) => Promise<string>;
	readonly closeFn: () => void;
}

export namespace RustShadowTransport {
	export interface Request {
		readonly kind: "initialize" | "apply";
		readonly source: string;
		readonly identities: string;
	}

	export type Reply =
		| {
				readonly kind: "result";
				readonly source: string;
		  }
		| {
				readonly kind: "failure";
				readonly cause: unknown;
		  };
}
