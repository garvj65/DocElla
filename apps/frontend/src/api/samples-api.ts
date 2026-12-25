import { z } from "zod";

import type { FrontendEnvironment } from "../config/environment";
import { buildUrl, getJson } from "./api-client";
import { FrontendApiError } from "./api-error";

const sampleListSchema = z.object({
  mode: z.enum(["demo", "live"]),
  samples: z
    .array(
      z.object({
        description: z.string(),
        filename: z.string().regex(/^[a-z0-9-]+\.pdf$/u),
        id: z.string().regex(/^[a-z0-9-]+$/u),
        label: z.string(),
      }),
    )
    .readonly(),
});

export type SampleList = z.infer<typeof sampleListSchema>;
export type SampleSummary = SampleList["samples"][number];

export interface SamplesApi {
  list(signal?: AbortSignal): Promise<SampleList>;
  load(sample: SampleSummary): Promise<File>;
}

export const createSamplesApi = (environment: FrontendEnvironment): SamplesApi => ({
  async list(signal) {
    return sampleListSchema.parse(await getJson(environment.apiBaseUrl, "/api/samples", signal));
  },
  async load(sample) {
    const response = await fetch(
      buildUrl(environment.apiBaseUrl, `/api/samples/${sample.id}/document`),
    );
    if (!response.ok) {
      throw new FrontendApiError({
        code: "SAMPLE_UNAVAILABLE",
        message: "The sample document could not be loaded.",
        status: response.status,
      });
    }
    return new File([await response.arrayBuffer()], sample.filename, { type: "application/pdf" });
  },
});
