import { Effect } from "effect";
import { type LocalServerAdmission } from "~/application-backend/service/LocalServerAdmission";
import { LocalServerAdmissionKey } from "~/application-backend/constant/LocalServerAdmissionKey";
export const readLocalServerAdmissionFx = Effect.sync((): LocalServerAdmission | undefined =>
	Reflect.get(globalThis, LocalServerAdmissionKey),
);
