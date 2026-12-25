import type { DocumentLayoutProvider } from "../document-layout/document-layout-types.js";
import { AppError } from "../errors/app-error.js";
import { ERROR_CODES } from "../errors/error-codes.js";
import type { DocumentExtractionService } from "../extraction/extraction-types.js";
import {
  toLayoutRequest,
  type GenericDocumentExtractionService,
  type GenericGroundingService,
} from "../generic-extraction/generic-extraction-types.js";
import type { SampleLibrary } from "./sample-library.js";

const samplesOnlyError = (): AppError =>
  new AppError({
    code: ERROR_CODES.DEMO_MODE_SAMPLES_ONLY,
    message: "Demo mode works with the built-in samples only.",
    status: 422,
  });

// Only the model's answers are recorded. Layout, grounding and review run for real.
export const createDemoExtractionService = ({
  groundingService,
  layoutService,
  library,
}: {
  readonly groundingService: GenericGroundingService;
  readonly layoutService: Pick<DocumentLayoutProvider, "analyze">;
  readonly library: SampleLibrary;
}): GenericDocumentExtractionService => ({
  extract: async (request) => {
    const sample = library.findByBytes(request.bytes);
    if (sample === undefined) throw samplesOnlyError();
    return groundingService.ground({
      documentSchema: sample.documentSchema,
      inputTruncated: false,
      layout: await layoutService.analyze(toLayoutRequest(request)),
      values: sample.values,
    });
  },
});

export const createDemoFixedExtractionService = (): DocumentExtractionService => ({
  extract: () => Promise.reject(samplesOnlyError()),
});
