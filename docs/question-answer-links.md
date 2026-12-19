# Link question numbers to answers

Use the shared capture reader; add per-edition data to its existing `capture-library/<book>/navigation.json` only. Keep the existing `imageBase`, contents entries, and all page images unchanged. An image-base mismatch disables the map so a recapture cannot silently inherit old overlays.

1. Find the exercise on the printed page and the same exercise heading in the answers. Record the **capture** number of each image, checked against the printed page. Question numbers can repeat in different exercises, so use the exercise heading and item number together.
2. On each original image, mark a tight rectangle around the printed question number (including its period if present), not the question or answer text. Normalize the pixel rectangle to `[left / width, top / height, boxWidth / width, boxHeight / height]`.
3. Give each match a stable lowercase ID, such as a section slug plus the question number. Add one object to `questionPairs` with `id`, a descriptive `label`, `question: {page, rect}` and `answer: {page, rect}`. List ambiguous or absent matches as unchecked; do not make a best-guess link.
4. Check first, middle and last numbers on each page, both directions, including at a larger zoom. Verify that neighbouring hit areas do not overlap and that the printed page number still returns to the appropriate contents page. Opening a linked answer positions and highlights its number; clicking it returns to the exact question.

OCR can propose coordinates, not confirm them. Check each exercise and its answer key before publishing. Downloads are a separate feature and this mapping does not change file access.
