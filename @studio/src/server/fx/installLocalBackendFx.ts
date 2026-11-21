import { Effect } from "effect";
import { LocalBackend } from "~studio/server/service/LocalBackend";
import { LocalBackendKey } from "~studio/server/constant/LocalBackendKey";
export const installLocalBackendFx = (backend: LocalBackend) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalBackendKey, backend);
		return () => {
			if (Reflect.get(globalThis, LocalBackendKey) === backend)
				Reflect.deleteProperty(globalThis, LocalBackendKey);
		};
	});
