# Feature 12: Nano Banana 3 model

## Goal

Add Google's Nano Banana 3 image model (`gemini-nano-banana-3`, released 2026-12-08) to the model selectors.

## Plan

1. Add `gemini-nano-banana-3` to the `GeminiModel` union in `src/store/types.ts`.
2. Add it as the first item of `GEMINI_MODELS`. The generation screen and the edit dialog read this list.
3. Keep the default model unchanged.
4. Run `npm run typecheck` and `npm run lint`.

## Risks

- The Google docs show Nano Banana 3 examples only for the Interactions API. Third-party sources say that `generateContent` also works. The app uses `generateContent`. Test one generation with a real API key.
- Nano Banana 3 is paid-tier only. Free-tier API keys will get an error.

## Follow-up: stable model IDs

1. Replace the retired preview IDs with the stable IDs: `gemini-3.1-flash-image` and `gemini-3-pro-image`.
2. Add Nano Banana 2.1 (`gemini-nano-banana-2.1`).
3. Store the model ID as `string` in `MiniRecord`. Convert it with `toGeminiModel` when a mini loads.
4. `toGeminiModel` maps the retired preview IDs to the stable IDs. Unknown IDs become `DEFAULT_GEMINI_MODEL`.
5. The next save of a mini writes the new ID. No IndexedDB schema change is necessary.

## Follow-up: Nano Banana 2 Lite

Add `gemini-3.1-flash-lite-image` after Nano Banana 2 in `GEMINI_MODEL_IDS` and `GEMINI_MODELS`.
