import { Router } from "express";

import type { Environment } from "../config/environment.js";
import { sendSuccess } from "../http/responses.js";
import type { SampleLibrary } from "../samples/sample-library.js";

export const createSamplesRouter = ({
  environment,
  library,
}: {
  readonly environment: Environment;
  readonly library: SampleLibrary;
}): Router => {
  const router = Router();

  router.get("/", (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    sendSuccess(response, 200, {
      mode: environment.demoMode === true ? "demo" : "live",
      samples: library
        .list()
        .map(({ description, id, label }) => ({ description, filename: `${id}.pdf`, id, label })),
    });
  });

  router.get("/:id/document", (request, response, next) => {
    const sample = library.findById(request.params.id);
    if (sample === undefined) {
      next();
      return;
    }
    response.setHeader("Cache-Control", "no-cache");
    response.type("application/pdf").send(Buffer.from(sample.bytes));
  });

  return router;
};
