/** One ordered, disposable replay channel. The TypeScript session never waits for it. */
export interface RustShadowTransport {
	readonly initializeFn: (sessionJson: string, identitiesJson: string) => Promise<string>;
	readonly applyRecordedFn: (
		operationJson: string,
		identitiesJson: string,
		measure: boolean,
	) => Promise<RustShadowTransport.Applied>;
	readonly closeFn: () => void;
}

export namespace RustShadowTransport {
	export interface Request {
		readonly kind: "initialize" | "apply";
		readonly source: string;
		readonly identities: string;
		readonly measure?: boolean;
	}

	export interface Applied {
		readonly source: string;
		readonly recordedApplyMs?: number;
	}

	export type Reply =
		| (Applied & {
				readonly kind: "result";
		  })
		| {
				readonly kind: "failure";
				readonly cause: unknown;
		  };
}
