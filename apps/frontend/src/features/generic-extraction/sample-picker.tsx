import { FileText } from "lucide-react";
import { useEffect, useState } from "react";

import type { SampleList, SamplesApi, SampleSummary } from "../../api/samples-api";

export function SamplePicker({
  disabled,
  onPick,
  samplesApi,
}: {
  readonly disabled: boolean;
  readonly onPick: (sample: SampleSummary) => void;
  readonly samplesApi: SamplesApi;
}) {
  const [list, setList] = useState<SampleList | undefined>();

  useEffect(() => {
    const controller = new AbortController();
    samplesApi.list(controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) setList(loaded);
      },
      () => {
        // Samples are a convenience. Uploading still works without them.
      },
    );
    return () => {
      controller.abort();
    };
  }, [samplesApi]);

  if (list === undefined || list.samples.length === 0) return null;

  return (
    <section className="enterprise-panel p-5 sm:p-6">
      <h2 className="text-sm font-semibold text-slate-950">Try a sample</h2>
      {list.mode === "demo" ? (
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
          This is demo mode. The extracted answers were written in advance and no model is called.
          Everything after that runs live: reading the PDF, checking each answer against it, and
          finding the place on the page.
        </p>
      ) : null}
      <ul className="mt-4 grid gap-3 md:grid-cols-3">
        {list.samples.map((sample) => (
          <li key={sample.id}>
            <button
              className="flex h-full w-full items-start gap-3 rounded border border-slate-200 bg-white p-3 text-left transition hover:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-200 disabled:opacity-50"
              disabled={disabled}
              type="button"
              onClick={() => {
                onPick(sample);
              }}
            >
              <FileText aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
              <span>
                <span className="block text-sm font-medium text-slate-900">{sample.label}</span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-600">
                  {sample.description}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
