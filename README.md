# Stepwise

Stepwise turns JSON lesson files into interactive lessons. Ask any AI to make lessons for a programming language, framework, tool, or other technical topic, then paste the JSON into Stepwise. You do not need to write app code for each lesson.

The included Dart, Go, Rust, and Python lessons are starter content. They are examples to learn from, not a limit on what you can teach.

![A Stepwise lesson asks you to predict what a Go program prints.](./static/showcase/crop-predict.png)

## Make lessons with AI

In Stepwise, open **Setup → Build with AI**:

1. Choose an existing track or start a new language track.
2. Copy the prompt. For an existing track, it includes the current catalog so the AI can continue it.
3. Ask any AI that can follow the prompt to create lessons about your topic and learner level.
4. Paste the AI's JSON reply into Stepwise and import it.

Stepwise checks the reply and adds the lessons to your local content. Stepwise does not need an account or API key. You do not need to upload files.

Lessons can teach topics without running code, using examples, predictions, quizzes, diagrams, and other activities. Built-in code runners currently support Dart, Go, Rust, and Python. Lessons for other languages can still use the activities that do not run code. Running or testing code in another language needs a runner profile in the app.

## Starter lessons

| Track  | Lessons | Modules |
| ------ | ------: | ------: |
| Dart   |      51 |      10 |
| Go     |      61 |      12 |
| Rust   |      53 |      11 |
| Python |       3 |       1 |

## Run Stepwise on your computer

You need [Bun](https://bun.sh/) 1.4 or newer. Install a language toolchain only if you want to run code in that language.

```bash
git clone https://github.com/Michael-Obele/stepwise.git
cd stepwise
bun install
bun run dev
```

Open the local address printed by the dev server. Progress stays in your browser. Lesson code runs on your computer, not on a Stepwise server.

## Run lesson code

Run and Check steps use one of three paths:

- **Local app server:** works when you run Stepwise on your computer.
- **Companion:** runs code on your computer and can pair with a hosted Stepwise site. Start it with `bun run companion`, then enter its pairing token in a lesson.
- **Exercise folder:** download the starter and tests from an edit step, then run them yourself. This is an optional way to work through a step, not a separate kind of lesson.

Steps such as predict, fill-in, quiz, diagram, matching, tracing, recall, and recap do not need a language toolchain.

## Save your progress

Progress is stored in this browser. On the home page, open Settings to export, import, or reset it. Export a backup before clearing site data, because clearing it removes local progress.

## Develop or add lessons

Install dependencies and run the checks:

```bash
bun install
bun run check
bun test
bun run content:check
```

Lessons are JSON files under `content/<track>/modules/<module>/lessons/`. Read [content/AUTHORING.md](./content/AUTHORING.md) before adding or changing lessons. Register each new lesson in its parent `module.json`, then run `bun run content:check`.

To build and preview the app:

```bash
bun run build
bun run preview
```

## Help and contributions

For lesson format and content checks, see [content/AUTHORING.md](./content/AUTHORING.md). For a bug or suggestion, [open an issue](https://github.com/Michael-Obele/stepwise/issues). Code contributions can be sent as pull requests.

## License

Stepwise code, lessons, and docs use the [AGPL-3.0-or-later license](./LICENSE). See [THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md) for dependency licenses.
