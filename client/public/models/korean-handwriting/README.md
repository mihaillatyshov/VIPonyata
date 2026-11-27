# Korean handwriting recognition assets

Browser-only recognition used by Review's writing mode
at `/review/training/writing`. Drawing/recognition lives in `components/Handwriting/`.

Unfinished writing sessions, including current strokes, recognized slots, first
answers, correction state, word order and elapsed active time, are saved in the
browser's localStorage under `review_active_writing_v1`. Review offers Continue
or Finish after reloading. Finishing removes the active saved session. These
snapshots stay on the device; they are not uploaded for recognition.

Correction tracing uses a separate, transparent display-only canvas above the ink
canvas. The current correct symbol is shown in light gray for the user to trace.
Neither the guide pixels nor the reference text are sent to the recognition
worker: inference reads only the white canvas with the user's black strokes.
This guides shape only; it does not teach stroke order or grade tracing accuracy.

User ink is rendered with perfect-freehand at a fixed 6 logical pixels:
thinning 0, simulated pressure disabled, smoothing 0.35 and streamline 0.2.
Round caps have no taper; the live endpoint stays anchored to the pointer.
Raw points (including coalesced events) are retained for undo and redraw;
rendering is batched to animation frames and flushed on pointer release/cancel.
The same rendered ink is used for display and model input.

- Model: https://huggingface.co/Rebeccaaaaaaaa/korean-handwriting-rec
- Pinned revision: `e28b61b77df91aa024f9bbf5af962289ad0a8fa8`
- Files in upstream: `model/rec_korean_hw.onnx`, `model/ppocrv5_korean_dict.txt`
- Model SHA-256: `30b50029ba534c22ee34b4a250f7cd79b6a74ff1439e6487835520710fbb314b`
- Dictionary SHA-256: `94fc752de57272187764adaee70f02370ab6567feb9ea8ca0a03270835c707b1`
- License: Apache-2.0; upstream LICENSE included alongside the assets.
- Source: https://github.com/VerifiedIdiot/korean-handwriting-rec
- Credits and a link to the bundled license appear at the bottom of the home page.
- Preprocessing/decoder reference: `convert_check.py`, `preprocess` / `decode`.

The dictionary has 11,947 entries; CTC adds blank at index 0 and a literal space
at the final index (11,949 output classes). Always use the bundled dictionary
with these weights, not the base PaddleOCR dictionary.

The canvas adapter crops ink (any RGB channel < 250) and adds white padding:
max(4 px, ceil(ink height _ 0.08)). It then resizes to height 48 and width
max(8, ceil(48 _ crop width / crop height)), without stretching to a square or
padding to width 320. The inference/export reference accepts dynamic widths;
the training code's 320 px width cap is not applied by its evaluation pipeline.

Resizing uses half-pixel bilinear interpolation, matching OpenCV INTER_LINEAR's
geometry. Browser code rounds each output byte; OpenCV's optimized fixed-point
implementation can differ by one intensity level. Conversion is float32 BGR,
NCHW [1, 3, 48, W], normalized as (pixel / 255 - 0.5) / 0.5.
The UI preview is reconstructed directly from the input tensor.

Decode the exported softmax probabilities with greedy CTC: argmax per timestep,
collapse adjacent duplicate indices, discard blank. A blank between two equal
indices preserves both characters. No expected text, language correction,
lexicon filtering, mock predictions, or external inference service is used.

ONNX Runtime Web runs in a dedicated Worker with the WASM execution provider
and one thread. WASM assets are bundled from the same pinned npm version.
The worker terminates when leaving the page. Model loading can be retried;
editing a drawing clears its previous result and input preview.

Checks (from `client/`):

```
node --test scripts/handwritingRecognition.test.cjs
npm run lint
npm run typecheck
npm run build
```

The standalone handwriting prototype has been removed. The shared handwriting
modules, model assets, tests and dependencies remain in use by Review's writing mode.
