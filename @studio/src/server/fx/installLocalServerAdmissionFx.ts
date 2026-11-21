import { Effect } from "effect";
import { type LocalServerAdmission } from "~studio/server/service/LocalServerAdmission";
import { LocalServerAdmissionKey } from "~studio/server/constant/LocalServerAdmissionKey";
export const installLocalServerAdmissionFx = (admission: LocalServerAdmission) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalServerAdmissionKey, admission);
		return () => {
			if (Reflect.get(globalThis, LocalServerAdmissionKey) === admission)
				Reflect.deleteProperty(globalThis, LocalServerAdmissionKey);
		};
	});
