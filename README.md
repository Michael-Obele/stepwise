# Stepwise

[![License: AGPL-3.0-or-later](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue)](./LICENSE)
![Bun 1.4+](https://img.shields.io/badge/Bun-1.4%2B-f9f1e1?logo=bun&logoColor=000000)
![Svelte 5](https://img.shields.io/badge/Svelte-5-ff3e00?logo=svelte&logoColor=ffffff)

Stepwise turns JSON into coding lessons you can click through. Ask any AI to write lessons about a language, framework, tool, or topic you want to learn. Paste its JSON reply into Stepwise and the app adds the lessons. You do not write app code for each lesson.

The included Dart, Go, Rust, and Python lessons are starter content. Your progress stays in your browser, and code runs on your computer. You do not need a Stepwise account.

## What it looks like

| Home, light mode                                                                                                   | Home, dark mode                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| ![Stepwise home page in light mode, with the headline and a Go prediction demo.](./static/showcase/home-light.png) | ![Stepwise home page in dark mode, with the headline and a Go prediction demo.](./static/showcase/home-dark.png) |

| Build lessons with AI, light mode                                                                        | Build lessons with AI, dark mode                                                                       |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| ![Build with AI page in light mode, showing the prompt copy step.](./static/showcase/ai-build-light.png) | ![Build with AI page in dark mode, showing the prompt copy step.](./static/showcase/ai-build-dark.png) |

| Predict and get feedback, light mode                                                                                                 | Predict and get feedback, dark mode                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| ![A Go prediction step in light mode with the correct answer and a short explanation.](./static/showcase/predict-feedback-light.png) | ![A Go prediction step in dark mode with the correct answer and a short explanation.](./static/showcase/predict-feedback-dark.png) |

| Run code and see output, light mode                                                                                   | Run code and see output, dark mode                                                                                  |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ![A Go prediction step in light mode showing the output panel with count: 3.](./static/showcase/run-output-light.png) | ![A Go prediction step in dark mode showing the output panel with count: 3.](./static/showcase/run-output-dark.png) |

<details>
<summary>More screenshots</summary>

| Installed lessons, light mode                                                                                      | Installed lessons, dark mode                                                                                     |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| ![The installed lessons catalog in light mode with track filters and search.](./static/showcase/lessons-light.png) | ![The installed lessons catalog in dark mode with track filters and search.](./static/showcase/lessons-dark.png) |

| Companion setup, light mode                                                                                                           | Companion setup, dark mode                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| ![The Run code setup page in light mode with companion install commands and three code paths.](./static/showcase/companion-light.png) | ![The Run code setup page in dark mode with companion install commands and three code paths.](./static/showcase/companion-dark.png) |

</details>

## Make lessons with any AI

In Stepwise, open **Setup → Build with AI**:

1. Choose an existing track or start a new language track.
2. Copy the prompt. For an existing track, it includes the current catalog so the AI can continue it.
3. Ask any AI that can follow the prompt to make lessons for your topic and learner level.
4. Paste the AI's JSON reply into Stepwise and import it.

Stepwise checks the reply and adds the lessons to your local content. You do not need to upload files or add an API key.

Lessons can teach topics without running code, using worked examples, predictions, quizzes, diagrams, and other activities. Built-in code runners currently support Dart, Go, Rust, and Python. Lessons for other languages can still use the activities that do not run code. To run or test code in another language, add a runner profile to the app.

## Starter lessons

Dart, Go, and Rust have full starter tracks. Python has a short sample pack.

| Track  | Lessons | Modules |
| ------ | ------: | ------: |
| Dart   |      54 |      10 |
| Go     |      64 |      12 |
| Rust   |      59 |      11 |
| Python |       5 |       2 |

## Run Stepwise on your computer

You need [Bun](https://bun.sh/) 1.4 or newer. Install a language toolchain only if you want to run code in that language.

```bash
git clone https://github.com/Michael-Obele/stepwise.git
cd stepwise
bun install
bun run dev
```

Open the local address printed by the dev server. Code runs on your computer, not on a Stepwise server.

## Run lesson code

Run and Check steps use one of three paths:

- **Local app server:** works when you run Stepwise on your computer.
- **Companion:** runs code on your computer and can pair with a hosted Stepwise site. Start it with `bun run companion`, then enter its pairing token in a lesson.
- **Exercise folder:** download the starter and tests from an edit step, then run them yourself. This is one way to work on a step, not a separate kind of lesson.

Steps such as predict, fill-in, quiz, diagram, matching, tracing, recall, and recap do not need a language toolchain.

## Save your progress

Progress is stored in this browser. On the home page, open Settings to export, import, or reset it. Export a backup before clearing site data, because clearing it deletes local progress.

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
