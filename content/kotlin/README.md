# Kotlin track

Lessons for learning Kotlin in Stepwise. The pack expands into this track folder and loads into your local app.

## Install the toolchain

Official install guide: https://kotlinlang.org/docs/command-line.html

Verify the install with:

```
kotlinc -version
```

You should see a line like `info: kotlinc-jvm 2.1.0 ...` with your installed version and the JVM it runs on.

## Runner setup in Stepwise

Code steps need a `kotlin-run` runner profile inside the app before they can run here.

1. Install the toolchain as above and confirm `kotlinc -version` prints the expected line.
2. Add a `kotlin-run` profile in the Stepwise repo: add it to `src/lib/runner/profiles.ts` (profile name, compile step, and run command) and to the profile list in `companion/index.ts`.
3. Rebuild the companion with `bun run companion:bundle`, then run `bun run check`.

Until that profile exists, code steps show "No runner for this language yet." Reading, say, showCode, predict, quiz, fill, diagram, match, order, trace, recall, and recap steps still work.