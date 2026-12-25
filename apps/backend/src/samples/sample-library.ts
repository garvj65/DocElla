import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

import {
  buildGenericDocumentExtractionValuesSchema,
  discoveredDocumentSchemaSchema,
  type DiscoveredDocumentSchema,
  type GenericDocumentValues,
} from "@docella/schemas";
import { z } from "zod";

export interface SampleDocument {
  readonly bytes: Uint8Array;
  readonly description: string;
  readonly documentSchema: DiscoveredDocumentSchema;
  readonly id: string;
  readonly label: string;
  readonly values: GenericDocumentValues;
}

export interface SampleLibrary {
  readonly findByBytes: (bytes: Uint8Array) => SampleDocument | undefined;
  readonly findById: (id: string) => SampleDocument | undefined;
  readonly list: () => readonly SampleDocument[];
}

const sampleFileSchema = z
  .object({
    description: z.string().min(1),
    documentSchema: discoveredDocumentSchemaSchema,
    id: z.string().regex(/^[a-z0-9-]+$/u),
    label: z.string().min(1),
    values: z.unknown(),
  })
  .strict();

const digest = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

export const createSampleLibrary = (rootUrl: URL): SampleLibrary => {
  const samples = readdirSync(rootUrl)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name): SampleDocument => {
      const sample = sampleFileSchema.parse(
        JSON.parse(readFileSync(new URL(name, rootUrl), "utf8")),
      );
      return {
        ...sample,
        bytes: new Uint8Array(readFileSync(new URL(`${sample.id}.pdf`, rootUrl))),
        values: buildGenericDocumentExtractionValuesSchema(sample.documentSchema).parse(
          sample.values,
        ),
      };
    });
  const byId = new Map(samples.map((sample) => [sample.id, sample]));
  const byDigest = new Map(samples.map((sample) => [digest(sample.bytes), sample]));

  return {
    findByBytes: (bytes) => byDigest.get(digest(bytes)),
    findById: (id) => byId.get(id),
    list: () => samples,
  };
};
