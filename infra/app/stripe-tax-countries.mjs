// Plan-time public Stripe documentation read; this process receives no credentials.
import { register } from "tsx/esm/api";

register();
await import("../../src/stripe/script/readTaxCountries.ts");
