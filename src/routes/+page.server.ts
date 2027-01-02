import {
  getLesson,
  getTrackCatalog,
  listTracks,
} from "#lib/content/load.server";
import { highlightCode } from "#lib/content/highlight.server";
import { lessonTypeEntries } from "#lib/content/lessonTypes";
import type { PredictStep } from "#lib/content/types";
import type { MapDemoData } from "#lib/components/landing/mapDemo";

export interface HomeTrack {
  id: string;
  title: string;
  modules: number;
  lessons: number;
  complete: boolean;
}

export const load = async () => {
  const listed = await listTracks();
  const tracks: HomeTrack[] = [];
  const catalogs = new Map<
    string,
    Awaited<ReturnType<typeof getTrackCatalog>>
  >();

  const results = await Promise.all(
    listed.map(async (track) => {
      try {
        return { track, catalog: await getTrackCatalog(track.id) };
      } catch {
        // A broken track folder should not break the homepage.
        return null;
      }
    }),
  );

  for (const result of results) {
    if (!result) continue;
    const { track, catalog } = result;
    catalogs.set(track.id, catalog);
    tracks.push({
      id: track.id,
      title: track.title,
      modules: catalog.modules.length,
      lessons: catalog.lessons.length,
      complete: catalog.lessons.length >= 40,
    });
  }

  tracks.sort(
    (a, b) => b.lessons - a.lessons || a.title.localeCompare(b.title),
  );

  const totalLessons = tracks.reduce((sum, track) => sum + track.lessons, 0);
  const totalModules = tracks.reduce((sum, track) => sum + track.modules, 0);

  // Keep the sample as a clearly labelled preview: Go when present, else the
  // largest readable track. Never use it as the primary start action.
  const sampleTrack =
    tracks.find((track) => track.id === "go" && track.lessons > 0) ??
    tracks.find((track) => track.lessons > 0);
  let sample: MapDemoData | null = null;

  if (sampleTrack) {
    const catalog = catalogs.get(sampleTrack.id);
    if (catalog) {
      for (const [index, item] of catalog.lessons.entries()) {
        try {
          const { lesson, module } = await getLesson(
            sampleTrack.id,
            item.lessonId,
          );
          const stepIndex = lesson.steps.findIndex(
            (step) => step.type === "predict",
          );
          if (stepIndex < 0) continue;
          const step = lesson.steps[stepIndex] as PredictStep;
          sample = {
            trackId: sampleTrack.id,
            trackTitle: sampleTrack.title,
            moduleTitle: module.title,
            lessonId: lesson.id,
            lessonTitle: lesson.title,
            lessonNumber: index + 1,
            lessonTotal: sampleTrack.lessons,
            stepNumber: stepIndex + 1,
            stepTotal: lesson.steps.length,
            minutes: lesson.minutes,
            lang: step.lang,
            code: step.code,
            highlightedCode: await highlightCode(step.code, step.lang),
            question: step.question,
            choices: step.choices,
            answerIndex: step.answerIndex,
            whyChosen: step.whyChosen,
            whyOthers: step.whyOthers,
          };
          break;
        } catch {
          // Try the next lesson if this one is unreadable.
        }
      }
    }
  }

  return {
    tracks,
    totalLessons,
    totalModules,
    lessonTypeCount: lessonTypeEntries.length,
    sample,
  };
};
