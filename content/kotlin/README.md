# Kotlin track

Lessons for learning Kotlin in Stepwise. The pack expands into this track folder and loads into your local app.

## Install the toolchain

Official install guide: https://kotlinlang.org/docs/command-line.html

Verify the install with:

```
kotlinc -version
```

You should see a line like `info: kotlinc-jvm 2.1.0 ...` with your installed version and the JVM it runs on.

## Runner profile

Code steps need a kotlin-run runner profile inside the app before they can run. Until a maintainer adds that profile, reading, predict, quiz, fill, match, order, trace, and recall steps work, while run and edit steps will say no runner yet.