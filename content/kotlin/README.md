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
2. In `src/lib/runner/profiles.ts`, add `kotlin-run` to the `ProfileName` union, `INSTALL_URLS`, `BINARIES`, `TIMEOUTS`, `KNOWN_PROFILES`, and `RUNNER_LANGUAGES`. Add an explicit `runProfileInner` branch for compiling and running Kotlin (do not rely on the final else branch).
3. In `src/lib/runner/clientRun.ts`, map `kotlin` to `kotlin-run` in `runProfileForLang`. Add a `kotlin-test` profile and `profileForTest`/`testProfileFor` mappings if edit steps should run tests.
4. Add the profile names to the `PROFILES` list in `companion/index.ts`, rebuild the companion with `bun run companion:bundle`, and run `bun run check`.

Until that profile exists, code-executing steps show "No runner for this language yet." Reading, say, showCode, predict, quiz, fill, diagram, parsons, order, match, trace, spotbug, recall, and recap steps still display.