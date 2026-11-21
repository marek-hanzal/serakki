import { Effect } from "effect";
import { LocalBackend } from "~/server/service/LocalBackend";
import { LocalBackendKey } from "~/server/constant/LocalBackendKey";
export const installLocalBackendFx = (backend: LocalBackend) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalBackendKey, backend);
		return () => {
			if (Reflect.get(globalThis, LocalBackendKey) === backend)
				Reflect.deleteProperty(globalThis, LocalBackendKey);
		};
	});
