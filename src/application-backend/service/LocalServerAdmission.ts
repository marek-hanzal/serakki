import { Effect } from "effect";
import type {
	EditorCliImportSchema,
	EditorCliImportResultSchema,
} from "~/resource-authoring/schema/EditorCliImportSchema";

export interface LocalServerAdmission {
	readonly token: string;
	readonly importFn:
		| ((input: EditorCliImportSchema.Type) => Promise<EditorCliImportResultSchema.Type>)
		| undefined;
}
const key = Symbol.for("serakki.application-backend.local-server-admission");
export const installLocalServerAdmissionFx = (admission: LocalServerAdmission) =>
	Effect.sync(() => {
		Reflect.set(globalThis, key, admission);
		return () => {
			if (Reflect.get(globalThis, key) === admission) Reflect.deleteProperty(globalThis, key);
		};
	});
export const readLocalServerAdmissionFx = Effect.sync((): LocalServerAdmission | undefined =>
	Reflect.get(globalThis, key),
);
