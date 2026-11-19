import { Effect } from "effect";
import { LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { LocalBackendKey } from "~studio/application-backend/constant/LocalBackendKey";
export const installLocalBackendFx = (backend: LocalBackend) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalBackendKey, backend);
		return () => {
			if (Reflect.get(globalThis, LocalBackendKey) === backend)
				Reflect.deleteProperty(globalThis, LocalBackendKey);
		};
	});
