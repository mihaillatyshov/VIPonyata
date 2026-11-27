# Japanese handwriting — DaKanji Single Kanji Recognition

Ready-trained, unmodified int8 ONNX weights from the [upstream v2.0 release](https://github.com/dariyooo/DaKanji-Single-Kanji-Recognition/releases/tag/v2.0).
No training or paid API is needed. Inference runs in a Web Worker with the existing
ONNX Runtime Web 1.31.1 WASM backend, one thread (no COOP/COEP required).
The model, labels and WASM runtime are served with this app; drawings never leave
the device. There is no recognition quota. Initial asset downloads require access
to the app; this does not add offline installation or a service worker.

## Provenance and license

- `char_classifier.onnx`: extracted from `char_classifier_onnx.zip`.
- `char_classifier_labels.txt`: extracted from `char_classifier_labels.zip` in the same release.
- [Upstream project](https://github.com/dariyooo/DaKanji-Single-Kanji-Recognition).
- MIT, Copyright (c) 2021 CaptainDario. Full notice included in `LICENSE`.
- Character recognition powered by machine learning from Dariyooo (DaAppLab).
- Public attribution and a link to the bundled license appear at the bottom of the home page.
- Upstream credits the ETL Character Database and KanjiVG for training data.
  No training datasets or fonts are redistributed here.

SHA-256:

| File | SHA-256 |
| --- | --- |
| char_classifier.onnx | 2c8d334e1541720dd1f8603a9dc3ecd270842756c99fbe24ce2de3e925e1f4a7 |
| char_classifier_labels.txt | a3b26bee5c6b37f3e76f802c8012c6b00c0dfbcda90de1a208d62386b2c6b3ba |

## Input and output

Input `image`: float32 `[1, 1, height, width]`, raw grayscale 0–255,
light ink on black. The app composites the white drawing canvas then inverts it.
The whole square canvas is retained; resize to 64×64 and normalization are baked
into the model. Korean BGR/CTC preprocessing must not be reused.

Output `probs`: float32 `[1, 6507]`, aligned with Unicode code points in the
single-line UTF-8 labels file. Use the highest-scoring class directly. The worker
never receives the expected answer, dictionary entry, or slot count.

The exercise shares the Korean implementation for slots,
undo, checking, correction of mistaken slots, results, and retrying mistakes.
Existing comparison rules still normalize kana script and preserve small kana,
dakuten, and long-vowel distinctions.

Japanese kana slots recognize automatically after a pause in drawing. Kanji slots
wait for “Следующий” or “Проверить”. The expected symbol's script controls scheduling
only; the model still receives just pixels and predicts independently. Correction
uses the script of each symbol in the matched answer variant. Korean retains
automatic recognition for every syllable block.

## Coverage limitation

This model is a closed vocabulary classifier, not arbitrary Japanese OCR.
The release does not contain these common characters:
`ぁぃぅぇぉゎゕゖゔァゥォャュョッヮヵヶヴー々〆〇`.
The Japanese exercise explicitly offers them in “Знаки вне словаря модели” for
the active slot, independently of the target answer. They are user selections,
not neural predictions. Rare kanji outside the 6507 labels also cannot be
recognized. Model accuracy varies with handwriting; its published benchmark is
not an accuracy guarantee for this canvas.

## Verification

From `client`, run `npm run test:handwriting` for preprocessing/decoding tests
and real ONNX Runtime Web WASM inference of a drawn `日` using these exact weights.
Also run `npm run test:review-writing`, `npm run test:writing`,
`npm run typecheck`, and `npm run build`.
