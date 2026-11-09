import { createRequire } from "node:module";

interface NativeEngine {
	apply_json(operationJson: string): string;
	apply_measured_json(operationJson: string): string;
	apply_recorded_json(operationJson: string, identitiesJson: string): string;
	apply_recorded_measured_json(
		operationJson: string,
		identitiesJson: string,
	): {
		readonly source: string;
		readonly recordedApplyMs: number;
	};
	checkpoint_json(): string;
	bootstrap_json(): string;
	free(): void;
}

interface NativeEngineClass {
	new (source: string): NativeEngine;
	fromSession(sessionJson: string, identitiesJson: string): NativeEngine;
}

const requireNativeFn = createRequire(import.meta.url);

const openFn = (makeFn: () => NativeEngine) => {
	try {
		return makeFn();
	} catch (cause) {
		if (!(cause instanceof Error)) throw cause;
		let detail: unknown;
		try {
			detail = JSON.parse(cause.message);
		} catch {
			throw cause;
		}
		if (typeof detail === "object" && detail !== null && "code" in detail) throw detail;
		throw cause;
	}
};

/** Loads the exact staged Node-API artifact. Call only inside the native owner or a standalone tool. */
export const loadNativeRustEngineFn = (filename: string) => {
	const {
		NativeEngine,
	}: {
		readonly NativeEngine: NativeEngineClass;
	} = requireNativeFn(filename);
	return {
		fromBootstrapFn: (source: string) => openFn(() => new NativeEngine(source)),
		fromSessionFn: (sessionJson: string, identitiesJson: string) =>
			openFn(() => NativeEngine.fromSession(sessionJson, identitiesJson)),
	};
};
