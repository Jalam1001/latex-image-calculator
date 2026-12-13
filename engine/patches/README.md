# Engine patches

Applied by `engine/build.sh` on top of the pinned CrispEmbed commit.

## 0001-math-ocr-configurable-no-repeat-ngram.patch

CrispEmbed's math OCR greedy decoder blocks any token that would repeat a
trigram already in the output (`no_repeat_ngram = 3`, hard-coded). LaTeX
repeats trigrams all the time: in `(a+b)^{2}=a^{2}+2ab+b^{2}` the second and
third `^ { 2` are blocked, so the decoder picks the next best digit and
writes `a^{3}` and `b^{4}`. Matrices (`& { x }` repeated) break the same way.

The patch keeps the upstream default and lets the `MATH_OCR_NO_REPEAT_NGRAM`
environment variable change the n-gram size (`0` disables blocking). The app
sets it to `0`, which matches the original pix2text-mfr model run through
Hugging Face Transformers (see TEST_RESULTS.md). Candidate for upstreaming.

## 0002-math-ocr-configurable-max-steps.patch

The decoder stopped after 200 output tokens (`std::min(max_seq_len, 200)`),
so a long expression came back cut off mid-formula, for example ending in
`\times\frac{1}{4` with no closing brace. The patch lets the
`MATH_OCR_MAX_STEPS` environment variable raise the limit, up to the model's
`max_position_embeddings` (512 for pix2text-mfr). The app sets it to 512.
Without the variable the upstream limit of 200 stays.
