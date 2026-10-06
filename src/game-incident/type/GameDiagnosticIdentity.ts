/** Exact source identity of a played package or ephemeral Editor Board session. */
export type GameDiagnosticIdentity = {
	readonly sessionId: string;
	readonly applicationVersion: string;
	readonly restored: boolean;
	readonly startedAt: string;
} & (
	| {
			readonly packageId: string;
			readonly contentHash: string;
			readonly gameVersion: string;
			readonly serakkiVersion: string;
	  }
	| {
			readonly projectId: string;
			readonly projectRevision: number;
	  }
);
