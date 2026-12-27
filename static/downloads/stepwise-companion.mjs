// @bun
var __esm = (fn, res, err) => () => {
  if (fn)
    try {
      res = fn(fn = 0);
    } catch (e) {
      err = [e];
    }
  if (err)
    throw err[0];
  return res;
};

// node_modules/valibot/dist/index.mjs
// @__NO_SIDE_EFFECTS__
function getGlobalConfig(config$1) {
  if (!config$1 && !store$4)
    return DEFAULT_CONFIG;
  return {
    lang: config$1?.lang ?? store$4?.lang,
    message: config$1?.message,
    abortEarly: config$1?.abortEarly ?? store$4?.abortEarly,
    abortPipeEarly: config$1?.abortPipeEarly ?? store$4?.abortPipeEarly
  };
}
// @__NO_SIDE_EFFECTS__
function getGlobalMessage(lang) {
  return store$3?.get(lang);
}
// @__NO_SIDE_EFFECTS__
function getSchemaMessage(lang) {
  return store$2?.get(lang);
}
// @__NO_SIDE_EFFECTS__
function getSpecificMessage(reference, lang) {
  return store$1?.get(reference)?.get(lang);
}
// @__NO_SIDE_EFFECTS__
function _stringify(input) {
  const type = typeof input;
  if (type === "string")
    return `"${input}"`;
  if (type === "number" || type === "bigint" || type === "boolean")
    return `${input}`;
  if (type === "object" || type === "function")
    return (input && Object.getPrototypeOf(input)?.constructor?.name) ?? "null";
  return type;
}
function _addIssue(context, label, dataset, config$1, other) {
  const input = other && "input" in other ? other.input : dataset.value;
  const expected = other?.expected ?? context.expects ?? null;
  const received = other?.received ?? /* @__PURE__ */ _stringify(input);
  const issue = {
    kind: context.kind,
    type: context.type,
    input,
    expected,
    received,
    message: `Invalid ${label}: ${expected ? `Expected ${expected} but r` : "R"}eceived ${received}`,
    requirement: context.requirement,
    path: other?.path,
    issues: other?.issues,
    lang: config$1.lang,
    abortEarly: config$1.abortEarly,
    abortPipeEarly: config$1.abortPipeEarly
  };
  const isSchema = context.kind === "schema";
  const message$1 = other?.message ?? context.message ?? /* @__PURE__ */ getSpecificMessage(context.reference, issue.lang) ?? (isSchema ? /* @__PURE__ */ getSchemaMessage(issue.lang) : null) ?? config$1.message ?? /* @__PURE__ */ getGlobalMessage(issue.lang);
  if (message$1 !== undefined)
    issue.message = typeof message$1 === "function" ? message$1(issue) : message$1;
  if (isSchema)
    dataset.typed = false;
  if (dataset.issues)
    dataset.issues.push(issue);
  else
    dataset.issues = [issue];
}
// @__NO_SIDE_EFFECTS__
function _isSameValueZero(value1, value2) {
  return value1 === value2 || Number.isNaN(value1) && Number.isNaN(value2);
}
// @__NO_SIDE_EFFECTS__
function _isValidObjectKey(object$1, key) {
  return Object.prototype.hasOwnProperty.call(object$1, key) && key !== "__proto__" && key !== "prototype" && key !== "constructor";
}
// @__NO_SIDE_EFFECTS__
function _joinExpects(values$1, separator) {
  const list = [...new Set(values$1)];
  if (list.length > 1)
    return `(${list.join(` ${separator} `)})`;
  return list[0] ?? "never";
}
function _standardSchema(schema) {
  schema["~standard"] = {
    version: 1,
    vendor: "valibot",
    validate: (value$1) => schema["~run"]({ value: value$1 }, /* @__PURE__ */ getGlobalConfig())
  };
  return schema;
}
// @__NO_SIDE_EFFECTS__
function check(requirement, message$1) {
  return {
    kind: "validation",
    type: "check",
    reference: check,
    async: false,
    expects: null,
    requirement,
    message: message$1,
    "~run"(dataset, config$1) {
      if (dataset.typed && !this.requirement(dataset.value))
        _addIssue(this, "input", dataset, config$1);
      return dataset;
    }
  };
}
// @__NO_SIDE_EFFECTS__
function integer(message$1) {
  return {
    kind: "validation",
    type: "integer",
    reference: integer,
    async: false,
    expects: null,
    requirement: Number.isInteger,
    message: message$1,
    "~run"(dataset, config$1) {
      if (dataset.typed && !this.requirement(dataset.value))
        _addIssue(this, "integer", dataset, config$1);
      return dataset;
    }
  };
}
// @__NO_SIDE_EFFECTS__
function maxLength(requirement, message$1) {
  return {
    kind: "validation",
    type: "max_length",
    reference: maxLength,
    async: false,
    expects: `<=${requirement}`,
    requirement,
    message: message$1,
    "~run"(dataset, config$1) {
      if (dataset.typed && dataset.value.length > this.requirement)
        _addIssue(this, "length", dataset, config$1, { received: `${dataset.value.length}` });
      return dataset;
    }
  };
}
// @__NO_SIDE_EFFECTS__
function minLength(requirement, message$1) {
  return {
    kind: "validation",
    type: "min_length",
    reference: minLength,
    async: false,
    expects: `>=${requirement}`,
    requirement,
    message: message$1,
    "~run"(dataset, config$1) {
      if (dataset.typed && dataset.value.length < this.requirement)
        _addIssue(this, "length", dataset, config$1, { received: `${dataset.value.length}` });
      return dataset;
    }
  };
}
// @__NO_SIDE_EFFECTS__
function minValue(requirement, message$1) {
  return {
    kind: "validation",
    type: "min_value",
    reference: minValue,
    async: false,
    expects: `>=${requirement instanceof Date ? requirement.toJSON() : /* @__PURE__ */ _stringify(requirement)}`,
    requirement,
    message: message$1,
    "~run"(dataset, config$1) {
      if (dataset.typed && !(dataset.value >= this.requirement))
        _addIssue(this, "value", dataset, config$1, { received: dataset.value instanceof Date ? dataset.value.toJSON() : /* @__PURE__ */ _stringify(dataset.value) });
      return dataset;
    }
  };
}
// @__NO_SIDE_EFFECTS__
function regex(requirement, message$1) {
  return {
    kind: "validation",
    type: "regex",
    reference: regex,
    async: false,
    expects: `${requirement}`,
    requirement,
    message: message$1,
    "~run"(dataset, config$1) {
      if (dataset.typed && !this.requirement.test(dataset.value))
        _addIssue(this, "format", dataset, config$1);
      return dataset;
    }
  };
}
// @__NO_SIDE_EFFECTS__
function getFallback(schema, dataset, config$1) {
  return typeof schema.fallback === "function" ? schema.fallback(dataset, config$1) : schema.fallback;
}
// @__NO_SIDE_EFFECTS__
function getDefault(schema, dataset, config$1) {
  return typeof schema.default === "function" ? schema.default(dataset, config$1) : schema.default;
}
// @__NO_SIDE_EFFECTS__
function array(item, message$1) {
  return _standardSchema({
    kind: "schema",
    type: "array",
    reference: array,
    expects: "Array",
    async: false,
    item,
    message: message$1,
    "~run"(dataset, config$1) {
      const input = dataset.value;
      if (Array.isArray(input)) {
        dataset.typed = true;
        dataset.value = [];
        for (let key = 0;key < input.length; key++) {
          const value$1 = input[key];
          const itemDataset = this.item["~run"]({ value: value$1 }, config$1);
          if (itemDataset.issues) {
            const pathItem = {
              type: "array",
              origin: "value",
              input,
              key,
              value: value$1
            };
            for (const issue of itemDataset.issues) {
              if (issue.path)
                issue.path.unshift(pathItem);
              else
                issue.path = [pathItem];
              dataset.issues?.push(issue);
            }
            if (!dataset.issues)
              dataset.issues = itemDataset.issues;
            if (config$1.abortEarly) {
              dataset.typed = false;
              break;
            }
          }
          if (!itemDataset.typed)
            dataset.typed = false;
          dataset.value.push(itemDataset.value);
        }
      } else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function boolean(message$1) {
  return _standardSchema({
    kind: "schema",
    type: "boolean",
    reference: boolean,
    expects: "boolean",
    async: false,
    message: message$1,
    "~run"(dataset, config$1) {
      if (typeof dataset.value === "boolean")
        dataset.typed = true;
      else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function literal(literal_, message$1) {
  return _standardSchema({
    kind: "schema",
    type: "literal",
    reference: literal,
    expects: /* @__PURE__ */ _stringify(literal_),
    async: false,
    literal: literal_,
    message: message$1,
    "~run"(dataset, config$1) {
      if (/* @__PURE__ */ _isSameValueZero(dataset.value, this.literal))
        dataset.typed = true;
      else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function number(message$1) {
  return _standardSchema({
    kind: "schema",
    type: "number",
    reference: number,
    expects: "number",
    async: false,
    message: message$1,
    "~run"(dataset, config$1) {
      if (typeof dataset.value === "number" && !isNaN(dataset.value))
        dataset.typed = true;
      else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function object(entries$1, message$1) {
  return _standardSchema({
    kind: "schema",
    type: "object",
    reference: object,
    expects: "Object",
    async: false,
    entries: entries$1,
    message: message$1,
    "~run"(dataset, config$1) {
      const input = dataset.value;
      if (input && typeof input === "object") {
        dataset.typed = true;
        dataset.value = {};
        for (const key in this.entries) {
          const valueSchema = this.entries[key];
          const isKeyPresent = key in input;
          if (isKeyPresent || (valueSchema.type === "exact_optional" || valueSchema.type === "optional" || valueSchema.type === "nullish") && valueSchema.default !== undefined) {
            const value$1 = isKeyPresent ? input[key] : /* @__PURE__ */ getDefault(valueSchema);
            const valueDataset = valueSchema["~run"]({ value: value$1 }, config$1);
            if (valueDataset.issues) {
              const pathItem = {
                type: "object",
                origin: "value",
                input,
                key,
                value: value$1
              };
              for (const issue of valueDataset.issues) {
                if (issue.path)
                  issue.path.unshift(pathItem);
                else
                  issue.path = [pathItem];
                dataset.issues?.push(issue);
              }
              if (!dataset.issues)
                dataset.issues = valueDataset.issues;
              if (config$1.abortEarly) {
                dataset.typed = false;
                break;
              }
            }
            if (!valueDataset.typed)
              dataset.typed = false;
            dataset.value[key] = valueDataset.value;
          } else if (valueSchema.fallback !== undefined)
            dataset.value[key] = /* @__PURE__ */ getFallback(valueSchema);
          else if (valueSchema.type !== "exact_optional" && valueSchema.type !== "optional" && valueSchema.type !== "nullish") {
            _addIssue(this, "key", dataset, config$1, {
              input: undefined,
              expected: `"${key}"`,
              path: [{
                type: "object",
                origin: "key",
                input,
                key,
                value: input[key]
              }]
            });
            if (config$1.abortEarly)
              break;
          }
        }
      } else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function optional(wrapped, default_) {
  return _standardSchema({
    kind: "schema",
    type: "optional",
    reference: optional,
    expects: `(${wrapped.expects} | undefined)`,
    async: false,
    wrapped,
    default: default_,
    "~run"(dataset, config$1) {
      if (dataset.value === undefined) {
        if (this.default !== undefined)
          dataset.value = /* @__PURE__ */ getDefault(this, dataset, config$1);
        if (dataset.value === undefined) {
          dataset.typed = true;
          return dataset;
        }
      }
      return this.wrapped["~run"](dataset, config$1);
    }
  });
}
// @__NO_SIDE_EFFECTS__
function picklist(options, message$1) {
  return _standardSchema({
    kind: "schema",
    type: "picklist",
    reference: picklist,
    expects: /* @__PURE__ */ _joinExpects(options.map(_stringify), "|"),
    async: false,
    options,
    message: message$1,
    "~run"(dataset, config$1) {
      if (this.options.includes(dataset.value))
        dataset.typed = true;
      else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function record(key, value$1, message$1) {
  return _standardSchema({
    kind: "schema",
    type: "record",
    reference: record,
    expects: "Object",
    async: false,
    key,
    value: value$1,
    message: message$1,
    "~run"(dataset, config$1) {
      const input = dataset.value;
      if (input && typeof input === "object") {
        dataset.typed = true;
        dataset.value = {};
        for (const entryKey in input)
          if (/* @__PURE__ */ _isValidObjectKey(input, entryKey)) {
            const entryValue = input[entryKey];
            const keyDataset = this.key["~run"]({ value: entryKey }, config$1);
            if (keyDataset.issues) {
              const pathItem = {
                type: "object",
                origin: "key",
                input,
                key: entryKey,
                value: entryValue
              };
              for (const issue of keyDataset.issues) {
                issue.path = [pathItem];
                dataset.issues?.push(issue);
              }
              if (!dataset.issues)
                dataset.issues = keyDataset.issues;
              if (config$1.abortEarly) {
                dataset.typed = false;
                break;
              }
            }
            const valueDataset = this.value["~run"]({ value: entryValue }, config$1);
            if (valueDataset.issues) {
              const pathItem = {
                type: "object",
                origin: "value",
                input,
                key: entryKey,
                value: entryValue
              };
              for (const issue of valueDataset.issues) {
                if (issue.path)
                  issue.path.unshift(pathItem);
                else
                  issue.path = [pathItem];
                dataset.issues?.push(issue);
              }
              if (!dataset.issues)
                dataset.issues = valueDataset.issues;
              if (config$1.abortEarly) {
                dataset.typed = false;
                break;
              }
            }
            if (!keyDataset.typed || !valueDataset.typed)
              dataset.typed = false;
            if (keyDataset.typed)
              dataset.value[keyDataset.value] = valueDataset.value;
          }
      } else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function string(message$1) {
  return _standardSchema({
    kind: "schema",
    type: "string",
    reference: string,
    expects: "string",
    async: false,
    message: message$1,
    "~run"(dataset, config$1) {
      if (typeof dataset.value === "string")
        dataset.typed = true;
      else
        _addIssue(this, "type", dataset, config$1);
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function pipe(...pipe$1) {
  return _standardSchema({
    ...pipe$1[0],
    pipe: pipe$1,
    "~run"(dataset, config$1) {
      for (const item of pipe$1)
        if (item.kind !== "metadata") {
          if (dataset.issues && (item.kind === "schema" || item.kind === "transformation")) {
            dataset.typed = false;
            break;
          }
          if (!dataset.issues || !config$1.abortEarly && !config$1.abortPipeEarly)
            dataset = item["~run"](dataset, config$1);
        }
      return dataset;
    }
  });
}
// @__NO_SIDE_EFFECTS__
function safeParse(schema, input, config$1) {
  const dataset = schema["~run"]({ value: input }, /* @__PURE__ */ getGlobalConfig(config$1));
  return {
    typed: dataset.typed,
    success: !dataset.issues,
    output: dataset.value,
    issues: dataset.issues
  };
}
var store$4, DEFAULT_CONFIG, store$3, store$2, store$1;
var init_dist = __esm(() => {
  DEFAULT_CONFIG = {
    lang: undefined,
    message: undefined,
    abortEarly: undefined,
    abortPipeEarly: undefined
  };
});

// src/lib/progress/exportImport.ts
function parseProgress(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error("Invalid progress file: (root) \u2014 not valid JSON: " + (err instanceof Error ? err.message : String(err)));
  }
  const result = safeParse(progressExportSchema, raw);
  if (!result.success) {
    const issue = result.issues[0];
    if (issue) {
      const path = issue.path?.map((p) => String(p.key)).join(".") || "(root)";
      throw new Error("Invalid progress file: " + path + " \u2014 " + issue.message);
    }
    throw new Error("Invalid progress file: (root) \u2014 wrong shape");
  }
  return result.output;
}
function progressCounts(data) {
  return {
    finished: Object.keys(data.finished).length,
    answers: Object.keys(data.answers).length
  };
}
function stampTime(stamp, fallback) {
  const value = Date.parse(stamp ?? fallback);
  return Number.isNaN(value) ? 0 : value;
}
function pickLater(currentValue, currentStamp, currentExportedAt, incomingValue, incomingStamp, incomingExportedAt) {
  if (currentValue === undefined)
    return incomingValue;
  if (incomingValue === undefined)
    return currentValue;
  return stampTime(incomingStamp, incomingExportedAt) >= stampTime(currentStamp, currentExportedAt) ? incomingValue : currentValue;
}
function mergeProgress(current, incoming) {
  const finished = {};
  for (const id of new Set([...Object.keys(current.finished), ...Object.keys(incoming.finished)])) {
    const value = pickLater(current.finished[id], current.finished[id]?.finishedAt, current.exportedAt, incoming.finished[id], incoming.finished[id]?.finishedAt, incoming.exportedAt);
    if (value !== undefined)
      finished[id] = value;
  }
  const answers = {};
  for (const id of new Set([...Object.keys(current.answers), ...Object.keys(incoming.answers)])) {
    const value = pickLater(current.answers[id], current.answers[id]?.updatedAt, current.exportedAt, incoming.answers[id], incoming.answers[id]?.updatedAt, incoming.exportedAt);
    if (value !== undefined)
      answers[id] = value;
  }
  const settings = {};
  const reducedMotion = current.settings.reducedMotion ?? incoming.settings.reducedMotion;
  if (reducedMotion !== undefined)
    settings.reducedMotion = reducedMotion;
  return {
    schema: 1,
    exportedAt: new Date().toISOString(),
    finished,
    answers,
    settings
  };
}
var isoString, stepIndex, finishedValueSchema, projectFilesSchema, runArgvSchema, runStdinSchema, answerValueSchema, progressExportSchema;
var init_exportImport = __esm(() => {
  init_dist();
  isoString = pipe(string(), check((s) => !Number.isNaN(Date.parse(s)), "expected an ISO timestamp string"));
  stepIndex = pipe(number(), integer(), minValue(0));
  finishedValueSchema = object({
    finishedAt: isoString,
    skipped: pipe(array(stepIndex), maxLength(1000)),
    attested: pipe(array(stepIndex), maxLength(1000)),
    verified: pipe(array(stepIndex), maxLength(1000))
  });
  projectFilesSchema = optional(pipe(record(string(), pipe(string(), maxLength(1024 * 1024))), check((files) => Object.keys(files).length <= 50 && Object.keys(files).every((k) => k.length > 0), "at most 50 project files with non-empty paths")));
  runArgvSchema = optional(pipe(array(pipe(string(), maxLength(4096))), maxLength(8)));
  runStdinSchema = optional(pipe(string(), maxLength(10 * 1024)));
  answerValueSchema = object({
    picked: optional(stepIndex),
    fill: optional(record(string(), stepIndex)),
    editorText: optional(pipe(string(), maxLength(1024 * 1024))),
    runArgv: runArgvSchema,
    runStdin: runStdinSchema,
    files: projectFilesSchema,
    order: optional(array(pipe(string(), minLength(1), maxLength(80)))),
    pairs: optional(record(string(), string())),
    spotLine: optional(stepIndex),
    recallChoice: optional(record(string(), stepIndex)),
    recallText: optional(record(string(), pipe(string(), maxLength(1e4)))),
    revealed: optional(boolean()),
    skipped: optional(boolean()),
    checked: optional(boolean()),
    attested: optional(boolean()),
    verified: optional(boolean()),
    attestedText: optional(pipe(string(), maxLength(1024 * 1024))),
    verifiedText: optional(pipe(string(), maxLength(1024 * 1024))),
    examFirstAttempt: optional(boolean()),
    examDeadlineEpochMs: optional(pipe(number(), integer(), minValue(0))),
    updatedAt: isoString
  });
  progressExportSchema = object({
    schema: literal(1),
    exportedAt: isoString,
    finished: pipe(record(pipe(string(), regex(/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*$/, "expected a lesson key like go/01-hello")), finishedValueSchema), check((rec) => Object.keys(rec).length <= 5000, "at most 5000 finished lessons")),
    answers: pipe(record(pipe(string(), regex(/^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*#\d+$/, "expected an answer key like go/01-hello#2")), answerValueSchema), check((rec) => Object.keys(rec).length <= 1e4, "at most 10000 answers")),
    settings: object({
      reducedMotion: optional(picklist(["system", "reduce", "full"]))
    })
  });
});

// companion/index.ts
import { createHash as createHash2, randomBytes, timingSafeEqual } from "crypto";
import { existsSync } from "fs";
import { chmod, mkdir as mkdir2, readdir, readFile, realpath as realpath2, rename, rm as rm2, stat, unlink, writeFile as writeFile2 } from "fs/promises";
import { homedir, networkInterfaces } from "os";
import { dirname as dirname3, join as join2, resolve as resolve2 } from "path";

// src/lib/content/pathSafety.ts
import { lstat, realpath } from "fs/promises";
import { dirname, sep } from "path";
function isInsideRootRealpath(rootReal, candidateReal) {
  return candidateReal === rootReal || candidateReal.startsWith(rootReal + sep);
}
async function isSymlinkFile(path) {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch {
    return false;
  }
}
async function writeTargetEscapesRoot(rootReal, targetAbs) {
  const parentReal = await realpath(dirname(targetAbs));
  if (!isInsideRootRealpath(rootReal, parentReal))
    return true;
  if (await isSymlinkFile(targetAbs))
    return true;
  try {
    const finalReal = await realpath(targetAbs);
    if (!isInsideRootRealpath(rootReal, finalReal))
      return true;
  } catch {}
  return false;
}
async function readTargetEscapesRoot(rootReal, fileAbs) {
  if (!await isSymlinkFile(fileAbs))
    return false;
  try {
    const finalReal = await realpath(fileAbs);
    return !isInsideRootRealpath(rootReal, finalReal);
  } catch {
    return false;
  }
}

// companion/index.ts
init_exportImport();

// src/lib/runner/profiles.ts
import { createHash } from "crypto";
import { spawn } from "child_process";
import { mkdtemp, mkdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { dirname as dirname2, join, resolve, sep as sep2 } from "path";

// src/lib/runner/entrypoint.ts
function stripEmptyGoMains(code) {
  return code.replace(/func\s+main\s*\(\s*\)\s*\{\s*\}/g, "");
}

// src/lib/runner/profiles.ts
var INSTALL_URLS = {
  "dart-run": "https://dart.dev/get-dart",
  "dart-test": "https://dart.dev/get-dart",
  "go-run": "https://go.dev/doc/install",
  "go-test": "https://go.dev/doc/install",
  "rust-run": "https://www.rust-lang.org/tools/install",
  "rust-test": "https://www.rust-lang.org/tools/install",
  "python-run": "https://www.python.org/downloads/",
  "python-test": "https://www.python.org/downloads/"
};
var BINARIES = {
  "dart-run": "dart",
  "dart-test": "dart",
  "go-run": "go",
  "go-test": "go",
  "rust-run": "cargo",
  "rust-test": "cargo",
  "python-run": "python3",
  "python-test": "python3"
};
var TIMEOUTS = {
  "dart-run": 120000,
  "go-run": 120000,
  "rust-run": 120000,
  "dart-test": 300000,
  "go-test": 300000,
  "rust-test": 300000,
  "python-run": 120000,
  "python-test": 300000
};
var OUTPUT_CAP = 1e5;
function capOutput(text) {
  return text.length > OUTPUT_CAP ? text.slice(0, OUTPUT_CAP) + `
[truncated at 100 KB]` : text;
}
var MAX_ACTIVE_RUNS = 4;
var MAX_RUN_WAITERS = 16;
var RUN_WAITER_TIMEOUT_MS = 60000;
var activeRuns = 0;
var runWaiters = [];
async function acquireRunSlot() {
  if (activeRuns < MAX_ACTIVE_RUNS && runWaiters.length === 0) {
    activeRuns++;
    return true;
  }
  if (runWaiters.length >= MAX_RUN_WAITERS)
    return false;
  return new Promise((resolve) => {
    const waiter = {
      resolve,
      timer: setTimeout(() => {
        if (waiter.settled)
          return;
        waiter.settled = true;
        const idx = runWaiters.indexOf(waiter);
        if (idx >= 0)
          runWaiters.splice(idx, 1);
        resolve(false);
      }, RUN_WAITER_TIMEOUT_MS),
      settled: false
    };
    runWaiters.push(waiter);
  });
}
function releaseRunSlot() {
  while (runWaiters.length > 0) {
    const next = runWaiters.shift();
    if (next.settled)
      continue;
    next.settled = true;
    clearTimeout(next.timer);
    next.resolve(true);
    return;
  }
  activeRuns--;
  if (activeRuns < 0)
    activeRuns = 0;
}
async function binaryExists(name) {
  return new Promise((resolve) => {
    const lookup = process.platform === "win32" ? "where.exe" : "which";
    const p = spawn(lookup, [name], { stdio: "ignore" });
    p.on("error", () => resolve(false));
    p.on("close", (code) => resolve(code === 0));
  });
}
function pythonCandidates(platform) {
  return platform === "win32" ? ["python3", "python", "py"] : ["python3"];
}
var cachedPythonCommand;
async function resolvePythonCommand() {
  if (cachedPythonCommand !== undefined)
    return cachedPythonCommand;
  for (const cmd of pythonCandidates(process.platform)) {
    if (await binaryExists(cmd)) {
      cachedPythonCommand = cmd;
      return cmd;
    }
  }
  cachedPythonCommand = null;
  return null;
}
var STREAM_CAPTURE_CAP = 1e5;
var TOTAL_OUTPUT_CAP = 5 * 1024 * 1024;
function killProcessGroup(proc) {
  if (process.platform === "win32") {
    if (proc.pid !== undefined) {
      try {
        const killer = spawn("taskkill", ["/T", "/F", "/PID", String(proc.pid)], { stdio: "ignore" });
        killer.on("error", () => {
          try {
            proc.kill("SIGKILL");
          } catch {}
        });
      } catch {
        try {
          proc.kill("SIGKILL");
        } catch {}
      }
    } else {
      try {
        proc.kill("SIGKILL");
      } catch {}
    }
    return;
  }
  try {
    if (proc.pid !== undefined)
      process.kill(-proc.pid, "SIGKILL");
  } catch {
    try {
      proc.kill("SIGKILL");
    } catch {}
  }
}
async function removeTempDir(dir) {
  try {
    await rm(dir, { recursive: true, force: true });
  } catch {
    try {
      await rm(dir, { recursive: true, force: true });
    } catch {}
  }
}
async function runCmd(argv, cwd, timeoutMs, env, stdin) {
  const start = Date.now();
  return new Promise((resolve) => {
    const proc = spawn(argv[0], argv.slice(1), {
      cwd,
      env: env ? { ...process.env, ...env } : process.env,
      detached: process.platform !== "win32"
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let stdoutCaptured = 0;
    let stderrCaptured = 0;
    let totalReceived = 0;
    let overflowKilled = false;
    const onData = (isStdout) => (d) => {
      totalReceived += d.length;
      if (totalReceived > TOTAL_OUTPUT_CAP && !overflowKilled) {
        overflowKilled = true;
        killProcessGroup(proc);
      }
      const captured = isStdout ? stdoutCaptured : stderrCaptured;
      if (captured >= STREAM_CAPTURE_CAP)
        return;
      const keep = d.subarray(0, STREAM_CAPTURE_CAP - captured);
      if (isStdout) {
        stdoutChunks.push(keep);
        stdoutCaptured += keep.length;
      } else {
        stderrChunks.push(keep);
        stderrCaptured += keep.length;
      }
    };
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killProcessGroup(proc);
    }, timeoutMs);
    proc.stdout.on("data", onData(true));
    proc.stderr.on("data", onData(false));
    if (proc.stdin) {
      proc.stdin.on("error", () => {});
      try {
        proc.stdin.end(stdin ?? "");
      } catch {}
    }
    proc.on("error", (err) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString();
      const stderr = Buffer.concat(stderrChunks).toString();
      resolve({ code: 127, stdout: capOutput(stdout), stderr: capOutput(stderr + String(err)), ms: Date.now() - start, timedOut: false });
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString();
      const stderr = Buffer.concat(stderrChunks).toString();
      resolve({ code: code === null ? 1 : code, stdout: capOutput(stdout), stderr: capOutput(stderr), ms: Date.now() - start, timedOut });
    });
  });
}
async function writeFiles(root, files) {
  const resolvedRoot = resolve(root);
  for (const [rel, content] of Object.entries(files)) {
    const dest = resolve(resolvedRoot, rel);
    if (dest !== resolvedRoot && !dest.startsWith(resolvedRoot + sep2)) {
      throw new Error("test file path escapes temp root: " + rel);
    }
    await mkdir(dirname2(dest), { recursive: true });
    await writeFile(dest, content);
  }
}
async function rustCacheDir(profile, files) {
  const hash = createHash("sha256");
  hash.update(profile);
  for (const key of Object.keys(files).sort()) {
    hash.update("\x00");
    hash.update(key);
    hash.update("\x00");
    hash.update(files[key]);
  }
  const dir = join(tmpdir(), "stepwise-cargo-cache", hash.digest("hex"));
  await mkdir(dir, { recursive: true });
  return dir;
}
var GO_MOD = `module stepwise-tmp

go 1.25
`;
var CARGO_TOML = `[package]
name = "stepwise-tmp"
version = "0.1.0"
edition = "2021"

[dependencies]
`;
var PUBSPEC = `name: stepwise_tmp
description: temp lesson package
environment:
  sdk: ">=3.0.0 <4.0.0"
dev_dependencies:
  test: any
`;
async function runProfileInner(profile, input, timeoutOverrideMs) {
  const dir = await mkdtemp(join(tmpdir(), "stepwise-"));
  const timeoutMs = timeoutOverrideMs ?? TIMEOUTS[profile];
  const overlay = input.files ?? {};
  const runArgv = input.argv ?? [];
  try {
    let out;
    if (profile === "go-run") {
      if (input.demoMain !== undefined) {
        const strippedOverlay = {};
        for (const [p, c] of Object.entries(overlay))
          strippedOverlay[p] = stripEmptyGoMains(c);
        await writeFiles(dir, { "go.mod": GO_MOD, "main.go": stripEmptyGoMains(input.code), ...strippedOverlay, "demo_main.go": input.demoMain });
      } else {
        await writeFiles(dir, { "go.mod": GO_MOD, "main.go": input.code, ...overlay });
      }
      out = await runCmd(["go", "run", ".", ...runArgv], dir, timeoutMs, undefined, input.stdin);
    } else if (profile === "go-test") {
      await writeFiles(dir, { "go.mod": GO_MOD, "main.go": input.code, ...overlay, ...input.testFiles ?? {} });
      out = await runCmd(["go", "test", "./..."], dir, timeoutMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else if (profile === "rust-run") {
      const files = input.demoMain !== undefined ? { "Cargo.toml": CARGO_TOML, "src/lib.rs": input.code, ...overlay, "src/main.rs": input.demoMain } : { "Cargo.toml": CARGO_TOML, "src/main.rs": input.code, ...overlay };
      const cacheDir = await rustCacheDir(profile, files);
      await writeFiles(dir, files);
      out = await runCmd(["cargo", "run", "--quiet", ...runArgv.length > 0 ? ["--", ...runArgv] : []], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir }, input.stdin);
    } else if (profile === "rust-test") {
      const files = { "Cargo.toml": CARGO_TOML, "src/lib.rs": input.code, ...overlay, ...input.testFiles ?? {} };
      const cacheDir = await rustCacheDir(profile, files);
      await writeFiles(dir, files);
      out = await runCmd(["cargo", "test", "--quiet"], dir, timeoutMs, { CARGO_TARGET_DIR: cacheDir });
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else if (profile === "dart-run") {
      const dartMain = input.demoMain !== undefined ? (overlay["main.dart"] ?? input.code) + `
` + input.demoMain : input.code;
      await writeFiles(dir, { "pubspec.yaml": PUBSPEC, "main.dart": dartMain, ...overlay, ...input.demoMain !== undefined && overlay["main.dart"] !== undefined ? { "main.dart": dartMain } : {} });
      out = await runCmd(["dart", "main.dart", ...runArgv], dir, timeoutMs, undefined, input.stdin);
    } else if (profile === "python-run") {
      const pyMain = input.demoMain !== undefined ? (overlay["main.py"] ?? input.code) + `
` + input.demoMain : input.code;
      await writeFiles(dir, { "main.py": pyMain, ...overlay, ...input.testFiles ?? {}, ...input.demoMain !== undefined ? { "main.py": pyMain } : {} });
      const pythonCmd = await resolvePythonCommand() ?? "python3";
      out = await runCmd([pythonCmd, "main.py", ...runArgv], dir, timeoutMs, undefined, input.stdin);
    } else if (profile === "python-test") {
      await writeFiles(dir, { "main.py": input.code, ...overlay, ...input.testFiles ?? {} });
      const pythonCmd = await resolvePythonCommand() ?? "python3";
      out = await runCmd([pythonCmd, "-m", "unittest", "discover", "-s", ".", "-p", "test_*.py", "-v"], dir, timeoutMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout + out.stderr, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    } else {
      await writeFiles(dir, { "pubspec.yaml": PUBSPEC, "main.dart": input.code, ...overlay, ...input.testFiles ?? {} });
      const dartStart = Date.now();
      const pub = await runCmd(["dart", "pub", "get"], dir, timeoutMs);
      if (pub.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      if (pub.code !== 0) {
        return { kind: "tests-failed", detail: "dart pub get failed: " + pub.stderr, ms: pub.ms };
      }
      const remainingMs = timeoutMs - (Date.now() - dartStart);
      if (remainingMs <= 0)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      out = await runCmd(["dart", "test"], dir, remainingMs);
      if (out.timedOut)
        return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
      return out.code === 0 ? { kind: "tests-passed", detail: out.stdout, ms: out.ms } : { kind: "tests-failed", detail: out.stdout + out.stderr, ms: out.ms };
    }
    if (out.timedOut)
      return { kind: "timeout", limitSeconds: timeoutMs / 1000 };
    return { kind: "ran", stdout: out.stdout, stderr: out.stderr, ms: out.ms };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("test file path escapes temp root")) {
      return { kind: "skipped", reason: "A project file path escapes the temporary run directory." };
    }
    throw err;
  } finally {
    await removeTempDir(dir);
  }
}
var KNOWN_PROFILES = ["dart-run", "dart-test", "go-run", "go-test", "rust-run", "rust-test", "python-run", "python-test"];
function isKnownProfile(name) {
  return KNOWN_PROFILES.includes(name);
}
var MAX_INPUT_BYTES = 8 * 1024 * 1024;
var MAX_PROJECT_FILES = 50;
var MAX_PROJECT_FILE_BYTES = 1024 * 1024;
var MAX_PROJECT_TOTAL_BYTES = 8 * 1024 * 1024;
function isSafeProjectFilePath(path) {
  if (typeof path !== "string" || path.length === 0)
    return false;
  if (path.startsWith("/") || path.startsWith("\\"))
    return false;
  if (/^[a-zA-Z]:/.test(path))
    return false;
  if (path.includes("\x00"))
    return false;
  return !path.split(/[\\/]/).includes("..");
}
function validateProjectFiles(files) {
  if (files === undefined)
    return true;
  if (typeof files !== "object" || files === null || Array.isArray(files))
    return false;
  const entries = Object.entries(files);
  if (entries.length > MAX_PROJECT_FILES)
    return false;
  let total = 0;
  for (const [key, content] of entries) {
    if (!isSafeProjectFilePath(key))
      return false;
    if (typeof content !== "string" || content.length > MAX_PROJECT_FILE_BYTES)
      return false;
    total += key.length + content.length;
    if (total > MAX_PROJECT_TOTAL_BYTES)
      return false;
  }
  return true;
}
async function runProfile(profile, input, options) {
  if (!isKnownProfile(profile)) {
    return { kind: "tool-missing", profile, installUrl: "" };
  }
  let inputBytes = Buffer.byteLength(input.code ?? "", "utf8");
  if (input.testFiles) {
    for (const [name, content] of Object.entries(input.testFiles)) {
      inputBytes += Buffer.byteLength(name, "utf8") + Buffer.byteLength(content ?? "", "utf8");
    }
  }
  if (input.files) {
    for (const [name, content] of Object.entries(input.files)) {
      inputBytes += Buffer.byteLength(name, "utf8") + Buffer.byteLength(content ?? "", "utf8");
    }
  }
  if (input.argv !== undefined && (input.argv.length > 8 || input.argv.some((a) => typeof a !== "string" || a.length > 4096))) {
    return { kind: "skipped", reason: "argv must be at most 8 strings of at most 4096 characters each." };
  }
  if (input.stdin !== undefined && input.stdin.length > 10 * 1024) {
    return { kind: "skipped", reason: "stdin must be at most 10 KB." };
  }
  if (input.demoMain !== undefined) {
    if (typeof input.demoMain !== "string" || input.demoMain.length > 16000) {
      return { kind: "skipped", reason: "demoMain must be a string of at most 16000 characters." };
    }
    if (typeof input.demoMain === "string" && input.demoMain.trim() === "")
      input.demoMain = undefined;
    if (input.demoMain !== undefined) {
      if (input.testFiles && Object.keys(input.testFiles).length > 0) {
        return { kind: "skipped", reason: "demoMain cannot combine with testFiles: a demo run executes the lesson code through its demo main, while testFiles runs the test profiles. Send one or the other." };
      }
      inputBytes += Buffer.byteLength(input.demoMain, "utf8");
    }
  }
  if (input.files !== undefined && !validateProjectFiles(input.files)) {
    return { kind: "skipped", reason: "Project files are invalid: at most 50 files, each at most 1 MB and 8 MB total, with relative paths and no empty keys." };
  }
  if (input.stdin)
    inputBytes += Buffer.byteLength(input.stdin, "utf8");
  if (inputBytes > MAX_INPUT_BYTES) {
    return { kind: "skipped", reason: "Input too large: code plus test files exceed 8 MB." };
  }
  const isPythonProfile = profile === "python-run" || profile === "python-test";
  const binaryPresent = isPythonProfile ? await resolvePythonCommand() !== null : await binaryExists(BINARIES[profile]);
  if (!binaryPresent) {
    return { kind: "tool-missing", profile, installUrl: INSTALL_URLS[profile] };
  }
  const acquired = await acquireRunSlot();
  if (!acquired) {
    return { kind: "skipped", reason: "Runner busy: all run slots are in use and the wait queue is full or timed out. Try again shortly." };
  }
  try {
    return await runProfileInner(profile, input, options?.timeoutMs);
  } finally {
    releaseRunSlot();
  }
}
var RUNNER_LANGUAGES = [
  { language: "Dart", bin: "dart", versionArgs: ["--version"], runProfile: "dart-run", installUrl: INSTALL_URLS["dart-run"] },
  { language: "Go", bin: "go", versionArgs: ["version"], runProfile: "go-run", installUrl: INSTALL_URLS["go-run"] },
  { language: "Rust", bin: "cargo", versionArgs: ["--version"], runProfile: "rust-run", installUrl: INSTALL_URLS["rust-run"] },
  { language: "Python", bin: "python3", versionArgs: ["--version"], runProfile: "python-run", installUrl: INSTALL_URLS["python-run"] }
];

// companion/index.ts
var PROFILES = ["dart-run", "dart-test", "go-run", "go-test", "rust-run", "rust-test", "python-run", "python-test"];
var MAX_CODE = 1024 * 1024;
var CONTENT_PATH_PATTERN = /^[a-z0-9][a-z0-9-]*\/(track\.json|README\.md|modules\/[a-z0-9-]+\/(module\.json|lessons\/[a-z0-9-]+\.json))$/;
async function scanContentFiles(rootReal) {
  const files = [];
  async function walk(dirAbs, prefix, depth) {
    if (depth > 4)
      return;
    let entries;
    try {
      entries = await readdir(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = prefix ? prefix + "/" + entry.name : entry.name;
      const abs = join2(dirAbs, entry.name);
      let info;
      try {
        info = await stat(abs);
      } catch {
        continue;
      }
      if (info.isDirectory()) {
        if (depth >= 4)
          continue;
        try {
          const real = await realpath2(abs);
          if (!isInsideRootRealpath(rootReal, real) || real === rootReal)
            continue;
          await walk(real, rel, depth + 1);
        } catch {}
      } else if (info.isFile() && CONTENT_PATH_PATTERN.test(rel)) {
        try {
          const real = await realpath2(abs);
          if (!isInsideRootRealpath(rootReal, real) || real === rootReal)
            continue;
          if (info.size > MAX_CODE)
            continue;
          files.push({ path: rel, size: info.size, mtimeMs: info.mtimeMs });
        } catch {}
      }
    }
  }
  await walk(rootReal, "", 0);
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
function configPath() {
  const fromEnv = process.env.STEPWISE_COMPANION_CONFIG;
  if (fromEnv && fromEnv.length > 0)
    return fromEnv;
  return join2(homedir(), ".config", "stepwise", "companion.json");
}
function envPort() {
  const raw = process.env.STEPWISE_COMPANION_PORT;
  if (!raw)
    return;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}
function isValidCompanionHost(value) {
  if (value.length === 0 || value.length > 253)
    return false;
  if (/\s/.test(value))
    return false;
  if (/[:/@?#\\]/.test(value))
    return false;
  const labels = value.split(".");
  for (const label of labels) {
    if (label.length === 0 || label.length > 63)
      return false;
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(label))
      return false;
  }
  if (labels.every((label) => /^\d+$/.test(label))) {
    if (labels.length !== 4)
      return false;
    for (const label of labels) {
      const n = Number.parseInt(label, 10);
      if (!Number.isInteger(n) || n < 0 || n > 255)
        return false;
    }
  }
  return true;
}
function companionHost() {
  const raw = process.env.STEPWISE_COMPANION_HOST;
  if (raw === undefined)
    return "127.0.0.1";
  const trimmed = raw.trim();
  if (trimmed.length === 0)
    return "127.0.0.1";
  if (!isValidCompanionHost(trimmed)) {
    console.error('Error: Invalid STEPWISE_COMPANION_HOST "' + raw + '". Set STEPWISE_COMPANION_HOST to 127.0.0.1, 0.0.0.0, or a specific IPv4 address or hostname (no scheme, path, port, spaces, or credentials).');
    process.exit(1);
  }
  return trimmed;
}
function lanIPv4Addresses() {
  const seen = new Set;
  const addresses = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal && !seen.has(entry.address)) {
        seen.add(entry.address);
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
}
function isLoopbackHost(host) {
  const lower = host.toLowerCase();
  return lower === "127.0.0.1" || lower === "localhost" || lower === "::1" || lower === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(lower);
}
var boundHost = companionHost();
async function loadOrCreateConfig(path) {
  if (existsSync(path)) {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    const config = {
      port: parsed.port ?? 18923,
      token: typeof parsed.token === "string" && parsed.token.length > 0 ? parsed.token : randomBytes(16).toString("hex"),
      allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins.filter((o) => typeof o === "string") : [],
      autoAllowPairedOrigins: parsed.autoAllowPairedOrigins === true ? true : undefined
    };
    try {
      const st = await stat(path);
      if ((st.mode & 63) !== 0) {
        await chmod(path, 384);
        console.warn("Warning: companion config " + path + " had loose permissions; tightened to 0o600.");
      }
    } catch {}
    return { config, created: false };
  }
  const config = {
    port: envPort() ?? 18923,
    token: randomBytes(16).toString("hex"),
    allowedOrigins: []
  };
  await mkdir2(dirname3(path), { recursive: true, mode: 448 });
  await writeFile2(path, JSON.stringify(config, null, 2) + `
`, { mode: 384 });
  return { config, created: true };
}
function isValidTestFiles(value) {
  if (value === undefined)
    return true;
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return false;
  const entries = Object.entries(value);
  if (entries.length > 50)
    return false;
  return entries.every(([key, val]) => typeof val === "string" && val.length <= MAX_CODE && isSafeProjectFilePath(key));
}
function isValidProjectFiles(value) {
  if (value === undefined)
    return true;
  return validateProjectFiles(value);
}
function isValidArgv(value) {
  if (value === undefined)
    return true;
  return Array.isArray(value) && value.length <= 8 && value.every((a) => typeof a === "string" && a.length <= 4096);
}
function isValidStdin(value) {
  if (value === undefined)
    return true;
  return typeof value === "string" && value.length <= 10 * 1024;
}
function isValidDemoMain(value) {
  if (value === undefined)
    return true;
  return typeof value === "string" && value.length <= 16000;
}
var configFile = configPath();
var { config, created } = await loadOrCreateConfig(configFile);
if (config.token.length < 16) {
  console.warn("Warning: companion token is shorter than 16 characters (" + config.token.length + "). Consider rotating it in " + configFile + ".");
}
var port = envPort() ?? config.port;
var allowedOrigins = config.allowedOrigins;
var explicitAllowlist = config.allowedOrigins.length > 0 && config.autoAllowPairedOrigins !== true;
var autoPairOrigins = !explicitAllowlist;
var contentRoot = resolve2(process.env.STEPWISE_CONTENT_ROOT ?? join2(process.cwd(), "content"));
var syncStorePath = join2(dirname3(configFile), "progress-sync.json");
function emptyProgressExport() {
  return { schema: 1, exportedAt: new Date().toISOString(), finished: {}, answers: {}, settings: {} };
}
async function readSyncStore() {
  let text;
  try {
    text = await readFile(syncStorePath, "utf8");
  } catch (err) {
    if (err.code === "ENOENT")
      return emptyProgressExport();
    throw err;
  }
  try {
    return parseProgress(text);
  } catch (err) {
    const backupPath = syncStorePath + ".bak";
    console.error("Warning: progress sync store " + syncStorePath + " is unreadable (" + (err instanceof Error ? err.message : String(err)) + "). Backing it up to " + backupPath + " and starting empty.");
    await rename(syncStorePath, backupPath);
    return emptyProgressExport();
  }
}
async function writeSyncStore(data) {
  const dir = dirname3(syncStorePath);
  await mkdir2(dir, { recursive: true, mode: 448 });
  const tempPath = join2(dir, ".progress-sync-" + randomBytes(6).toString("hex") + ".tmp");
  try {
    await writeFile2(tempPath, JSON.stringify(data, null, 2) + `
`, { mode: 384 });
    await rename(tempPath, syncStorePath);
  } catch (err) {
    await unlink(tempPath).catch(() => {});
    throw err;
  }
}
var syncQueue = Promise.resolve();
function withSyncLock(fn) {
  const run = syncQueue.then(fn, fn);
  syncQueue = run.catch(() => {});
  return run;
}
var devicesPath = join2(dirname3(configFile), "devices.json");
var devices = new Map;
function classifyDevice(userAgent) {
  if (/ipad|tablet/i.test(userAgent))
    return "tablet";
  if (/mobi|android|iphone|ipod/i.test(userAgent))
    return "mobile";
  if (/windows|macintosh|linux|x11|cros/i.test(userAgent))
    return "desktop";
  return "unknown";
}
function deviceLabel(kind, origin) {
  const kindLabels = { mobile: "Phone", tablet: "Tablet", desktop: "Computer", unknown: "Device" };
  let host;
  try {
    host = new URL(origin).hostname;
  } catch {
    host = origin;
  }
  return kindLabels[kind] + " \xB7 " + host;
}
async function writeDevicesStore(sorted) {
  const dir = dirname3(devicesPath);
  await mkdir2(dir, { recursive: true, mode: 448 });
  const tempPath = join2(dir, ".devices-" + randomBytes(6).toString("hex") + ".tmp");
  try {
    await writeFile2(tempPath, JSON.stringify(sorted, null, 2) + `
`, { mode: 384 });
    await rename(tempPath, devicesPath);
  } catch (err) {
    await unlink(tempPath).catch(() => {});
    throw err;
  }
}
var deviceQueue = Promise.resolve();
function queuePersist() {
  const run = deviceQueue.then(async () => {
    try {
      await writeDevicesStore([...devices.values()].sort((a, b) => b.lastSeen - a.lastSeen));
    } catch (err) {
      console.warn("Warning: could not save devices to " + devicesPath + " (" + (err instanceof Error ? err.message : String(err)) + ").");
    }
  });
  deviceQueue = run.catch(() => {});
  return run;
}
var devicesLoadPromise = null;
function loadDevices() {
  if (!devicesLoadPromise) {
    devicesLoadPromise = (async () => {
      let text;
      try {
        text = await readFile(devicesPath, "utf8");
      } catch (err) {
        if (err.code === "ENOENT")
          return;
        console.warn("Warning: device store " + devicesPath + " could not be read (" + (err instanceof Error ? err.message : String(err)) + "). Starting with no devices.");
        return;
      }
      try {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : parsed?.devices;
        if (!Array.isArray(list))
          throw new Error("expected an array of devices");
        for (const entry of list) {
          if (typeof entry !== "object" || entry === null)
            continue;
          const candidate = entry;
          if (typeof candidate.id !== "string" || candidate.id.length === 0 || typeof candidate.origin !== "string")
            continue;
          const userAgent = typeof candidate.userAgent === "string" ? candidate.userAgent : "";
          const kind = candidate.kind === "mobile" || candidate.kind === "tablet" || candidate.kind === "desktop" || candidate.kind === "unknown" ? candidate.kind : classifyDevice(userAgent);
          devices.set(candidate.id, {
            id: candidate.id,
            origin: candidate.origin,
            kind,
            label: typeof candidate.label === "string" && candidate.label.length > 0 ? candidate.label : deviceLabel(kind, candidate.origin),
            userAgent,
            firstSeen: typeof candidate.firstSeen === "number" && Number.isFinite(candidate.firstSeen) ? candidate.firstSeen : 0,
            lastSeen: typeof candidate.lastSeen === "number" && Number.isFinite(candidate.lastSeen) ? candidate.lastSeen : 0
          });
        }
      } catch (err) {
        console.warn("Warning: device store " + devicesPath + " is unreadable (" + (err instanceof Error ? err.message : String(err)) + "). Starting with no devices.");
        devices.clear();
      }
    })();
  }
  return devicesLoadPromise;
}
async function recordDevice(req) {
  const origin = req.headers.get("origin");
  if (!origin)
    return;
  await loadDevices();
  const userAgent = req.headers.get("user-agent") ?? "";
  const id = createHash2("sha256").update(origin + "|" + userAgent).digest("hex").slice(0, 16);
  const now = Date.now();
  const existing = devices.get(id);
  if (!existing) {
    const kind = classifyDevice(userAgent);
    const label = deviceLabel(kind, origin);
    devices.set(id, { id, origin, kind, label, userAgent, firstSeen: now, lastSeen: now });
    console.log("Device connected: " + label + " (" + origin + ")");
    await queuePersist();
  } else if (now - existing.lastSeen > 60000) {
    existing.lastSeen = now;
    await queuePersist();
  }
}
function isImplicitLoopbackActive() {
  return autoPairOrigins && isLoopbackHost(boundHost);
}
function isLoopbackOrigin(origin) {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  } catch {
    return false;
  }
}
function originAllowed(origin) {
  if (origin === null)
    return true;
  if (allowedOrigins.includes(origin))
    return true;
  return isImplicitLoopbackActive() && isLoopbackOrigin(origin);
}
function jsonResponse(body, status, origin, extraHeaders) {
  const headers = { "content-type": "application/json" };
  if (origin && originAllowed(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["vary"] = "Origin";
  }
  if (extraHeaders)
    Object.assign(headers, extraHeaders);
  return new Response(JSON.stringify(body), { status, headers });
}
function originRejectedBody() {
  return { error: "origin-not-allowed", message: "Origin is not allowed." };
}
function originRejected(req) {
  const origin = req.headers.get("origin");
  if (!originAllowed(origin)) {
    return jsonResponse(originRejectedBody(), 403, null, origin ? { "access-control-allow-origin": origin, vary: "Origin" } : undefined);
  }
  return null;
}
function tokenRejected(req) {
  const provided = req.headers.get("x-stepwise-token") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(config.token);
  const tokenOk = a.length === b.length && timingSafeEqual(a, b);
  if (!tokenOk) {
    const origin = req.headers.get("origin");
    return jsonResponse({ error: "unauthorized", message: "Missing or wrong x-stepwise-token header." }, 401, null, origin ? { "access-control-allow-origin": origin, vary: "Origin" } : undefined);
  }
  return null;
}
var server;
try {
  server = Bun.serve({
    hostname: boundHost,
    port,
    async fetch(req) {
      const url = new URL(req.url);
      const origin = req.headers.get("origin");
      if (req.method === "OPTIONS") {
        const headers = {
          "access-control-allow-origin": origin ?? "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type, x-stepwise-token",
          "access-control-allow-private-network": "true",
          vary: "Origin"
        };
        return new Response(null, { status: 204, headers });
      }
      if (url.pathname === "/health" && req.method === "GET") {
        const rejected = originRejected(req);
        if (rejected)
          return rejected;
        return jsonResponse({ ok: true, profiles: PROFILES, demoMain: true, lanAddresses: lanIPv4Addresses() }, 200, origin);
      }
      if (url.pathname === "/devices" && req.method === "GET") {
        const originProblem = originRejected(req);
        if (originProblem)
          return originProblem;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        await loadDevices();
        const sortedDevices = [...devices.values()].sort((a, b) => b.lastSeen - a.lastSeen);
        return jsonResponse({ devices: sortedDevices }, 200, origin);
      }
      if (url.pathname === "/pair-verify" && req.method === "POST") {
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        if (origin && !originAllowed(origin)) {
          if (!allowedOrigins.includes(origin))
            allowedOrigins.push(origin);
          if (autoPairOrigins)
            config.autoAllowPairedOrigins = true;
          try {
            const dir = dirname3(configFile);
            await mkdir2(dir, { recursive: true, mode: 448 });
            const tempPath = join2(dir, ".companion-" + randomBytes(6).toString("hex") + ".tmp");
            try {
              await writeFile2(tempPath, JSON.stringify({ port: config.port, token: config.token, allowedOrigins: [...allowedOrigins], ...autoPairOrigins ? { autoAllowPairedOrigins: true } : {} }, null, 2) + `
`, { mode: 384 });
              await rename(tempPath, configFile);
            } catch (err) {
              await unlink(tempPath).catch(() => {});
              throw err;
            }
            console.log("Paired origin saved to allowedOrigins: " + origin);
          } catch (err) {
            console.warn("Warning: could not save paired origin " + origin + " to " + configFile + " (" + (err instanceof Error ? err.message : String(err)) + "). It will be allowed for this run only.");
          }
        }
        await recordDevice(req);
        return jsonResponse({ ok: true, profiles: PROFILES, demoMain: true }, 200, origin);
      }
      if (url.pathname === "/run" && req.method === "POST") {
        const originProblem = originRejected(req);
        if (originProblem)
          return originProblem;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        let body;
        try {
          body = await req.json();
        } catch {
          return jsonResponse({ error: "invalid-json", message: "Request body must be JSON." }, 400, origin);
        }
        const profile = body.profile;
        const code = body.code;
        if (typeof profile === "string" && profile.length > 0 && !PROFILES.includes(profile)) {
          return jsonResponse({ error: "unknown-profile", message: "No runner profile named " + profile + " in this companion/app yet. The track imports fine; code steps need a runner profile added in src/lib/runner/profiles.ts." }, 400, origin);
        }
        if (typeof profile !== "string" || !PROFILES.includes(profile) || typeof code !== "string" || code.length > MAX_CODE || !isValidTestFiles(body.testFiles) || !isValidProjectFiles(body.files) || !isValidArgv(body.argv) || !isValidStdin(body.stdin) || !isValidDemoMain(body.demoMain)) {
          return jsonResponse({ error: "invalid-request", message: "Body needs {profile, code} with code at most 1 MB, valid testFiles, optional files (at most 50 files, each at most 1 MB, 8 MB total, relative paths), argv (at most 8 strings), stdin (at most 10 KB), and optional demoMain (at most 16000 characters, cannot combine with testFiles)." }, 400, origin);
        }
        await recordDevice(req);
        const result = await runProfile(profile, { code, testFiles: body.testFiles, files: body.files, argv: body.argv, stdin: body.stdin, demoMain: body.demoMain });
        return jsonResponse(result, 200, origin);
      }
      if (url.pathname === "/import-curriculum" && req.method === "POST") {
        const originProblem = originRejected(req);
        if (originProblem)
          return originProblem;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        let body;
        try {
          body = await req.json();
        } catch {
          return jsonResponse({ error: "invalid-json", message: "Request body must be JSON." }, 400, origin);
        }
        if (typeof body.files !== "object" || body.files === null || Array.isArray(body.files)) {
          return jsonResponse({ error: "invalid-request", message: "Body needs {files: Record<string,string>}." }, 400, origin);
        }
        const written = [];
        const rejected = [];
        let count = 0;
        for (const [rawPath, value] of Object.entries(body.files)) {
          count++;
          if (count > 1000) {
            rejected.push({ path: rawPath, reason: "Batch limit is 1000 files; this file was not sent." });
            continue;
          }
          if (typeof value !== "string") {
            rejected.push({ path: rawPath, reason: "File content must be text." });
            continue;
          }
          if (value.length > 1024 * 1024) {
            rejected.push({ path: rawPath, reason: "File is over 1 MB." });
            continue;
          }
          if (!isSafeProjectFilePath(rawPath)) {
            rejected.push({ path: rawPath, reason: "Path must be relative, non-empty, and contain no parent-directory segment on either separator." });
            continue;
          }
          const normalized = rawPath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^content\//, "");
          if (!CONTENT_PATH_PATTERN.test(normalized)) {
            rejected.push({ path: rawPath, reason: "Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json with lowercase kebab ids. README.md is written to disk and ignored by the app." });
            continue;
          }
          const target = resolve2(contentRoot, normalized);
          if (!target.startsWith(contentRoot + "/")) {
            rejected.push({ path: rawPath, reason: "Path escapes the content folder." });
            continue;
          }
          try {
            await mkdir2(dirname3(target), { recursive: true });
            const rootReal = await realpath2(contentRoot);
            if (await writeTargetEscapesRoot(rootReal, target)) {
              rejected.push({ path: rawPath, reason: "Path escapes the content folder through a symlink." });
              continue;
            }
            await writeFile2(target, value, "utf8");
            written.push(normalized);
          } catch (err) {
            rejected.push({ path: rawPath, reason: "Write failed: " + (err instanceof Error ? err.message : String(err)) });
          }
        }
        return jsonResponse({ written, rejected, targetDir: contentRoot }, 200, origin);
      }
      if (url.pathname === "/delete-track" && req.method === "POST") {
        const originProblem = originRejected(req);
        if (originProblem)
          return originProblem;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        let body;
        try {
          body = await req.json();
        } catch {
          return jsonResponse({ error: "invalid-json", message: "Request body must be JSON." }, 400, origin);
        }
        if (typeof body.track !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.track)) {
          return jsonResponse({ error: "invalid-request", message: "Body needs {track: string} with a lowercase kebab track id." }, 400, origin);
        }
        const trackId = body.track;
        let rootReal;
        try {
          rootReal = await realpath2(contentRoot);
        } catch {
          return jsonResponse({ error: "delete-failed", message: "Content folder could not be read." }, 500, origin);
        }
        const target = join2(contentRoot, trackId);
        let targetReal;
        try {
          targetReal = await realpath2(target);
        } catch {
          return jsonResponse({ error: "not-found", message: 'Track "' + trackId + '" is not in the content folder.' }, 404, origin);
        }
        if (targetReal === rootReal || !isInsideRootRealpath(rootReal, targetReal)) {
          return jsonResponse({ error: "invalid-request", message: "Track path escapes the content folder." }, 400, origin);
        }
        const targetStat = await stat(target).catch(() => null);
        if (targetStat && !targetStat.isDirectory()) {
          return jsonResponse({ error: "invalid-request", message: "Track path is not a folder." }, 400, origin);
        }
        try {
          await rm2(target, { recursive: true, force: false });
        } catch (err) {
          console.error("Delete track failed: " + (err instanceof Error ? err.message : String(err)));
          return jsonResponse({ error: "delete-failed", message: "Could not delete the track folder." }, 500, origin);
        }
        return jsonResponse({ ok: true, deleted: trackId }, 200, origin);
      }
      if (url.pathname === "/sync" && req.method === "POST") {
        const originProblem = originRejected(req);
        if (originProblem)
          return originProblem;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        const MAX_SYNC_BODY = 5 * 1024 * 1024;
        const declaredLength = Number.parseInt(req.headers.get("content-length") ?? "", 10);
        if (Number.isFinite(declaredLength) && declaredLength > MAX_SYNC_BODY) {
          return jsonResponse({ error: "progress-too-large", message: "Progress file is too large." }, 413, origin);
        }
        let rawText;
        try {
          rawText = await req.text();
        } catch {
          return jsonResponse({ error: "invalid-json", message: "Request body must be JSON." }, 400, origin);
        }
        if (rawText.length > MAX_SYNC_BODY) {
          return jsonResponse({ error: "progress-too-large", message: "Progress file is too large." }, 413, origin);
        }
        let body;
        try {
          body = JSON.parse(rawText);
        } catch {
          return jsonResponse({ error: "invalid-json", message: "Request body must be JSON." }, 400, origin);
        }
        if (typeof body !== "object" || body === null || typeof body.progress !== "object" || body.progress === null) {
          return jsonResponse({ error: "invalid-request", message: "Body needs {progress: ProgressExport}." }, 400, origin);
        }
        let incoming;
        try {
          incoming = parseProgress(JSON.stringify(body.progress));
        } catch (err) {
          return jsonResponse({ error: "invalid-progress", message: "Progress body is not a valid progress export. " + (err instanceof Error ? err.message : String(err)) }, 400, origin);
        }
        try {
          const result = await withSyncLock(async () => {
            const merged = mergeProgress(await readSyncStore(), incoming);
            await writeSyncStore(merged);
            return { merged, counts: progressCounts(merged) };
          });
          await recordDevice(req);
          return jsonResponse({ ok: true, merged: result.merged, counts: result.counts }, 200, origin);
        } catch (err) {
          console.error("Progress sync failed: " + (err instanceof Error ? err.message : String(err)));
          return jsonResponse({ error: "sync-failed", message: "Could not save synced progress." }, 500, origin);
        }
      }
      if (url.pathname === "/content/catalog" && req.method === "GET") {
        const originProblem = originRejected(req);
        if (originProblem)
          return originProblem;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        let rootReal;
        try {
          rootReal = await realpath2(contentRoot);
          if (!(await stat(rootReal)).isDirectory()) {
            await recordDevice(req);
            return jsonResponse({ files: [] }, 200, origin);
          }
        } catch (err) {
          const code = err.code;
          if (code === "ENOENT" || code === "ENOTDIR") {
            await recordDevice(req);
            return jsonResponse({ files: [] }, 200, origin);
          }
          return jsonResponse({ error: "catalog-failed", message: "Could not read the content folder." }, 500, origin);
        }
        const files = await scanContentFiles(rootReal);
        await recordDevice(req);
        return jsonResponse({ files }, 200, origin);
      }
      if (url.pathname === "/content/file" && req.method === "GET") {
        const originProblem = originRejected(req);
        if (originProblem)
          return originProblem;
        const tokenProblem = tokenRejected(req);
        if (tokenProblem)
          return tokenProblem;
        const rel = url.searchParams.get("path") ?? "";
        if (!isSafeProjectFilePath(rel) || !CONTENT_PATH_PATTERN.test(rel)) {
          return jsonResponse({ error: "invalid-path", message: "Path must look like <track>/track.json, <track>/README.md, <track>/modules/<module>/module.json, or <track>/modules/<module>/lessons/<lesson>.json with lowercase kebab ids." }, 400, origin);
        }
        let rootReal;
        try {
          rootReal = await realpath2(contentRoot);
        } catch {
          return jsonResponse({ error: "not-found", message: "Content file not found." }, 404, origin);
        }
        const target = resolve2(contentRoot, rel);
        if (!target.startsWith(contentRoot + "/")) {
          return jsonResponse({ error: "invalid-path", message: "Path escapes the content folder." }, 400, origin);
        }
        if (await readTargetEscapesRoot(rootReal, target)) {
          return jsonResponse({ error: "invalid-path", message: "Path escapes the content folder through a symlink." }, 400, origin);
        }
        let real;
        let info;
        try {
          real = await realpath2(target);
          if (!isInsideRootRealpath(rootReal, real) || real === rootReal) {
            return jsonResponse({ error: "invalid-path", message: "Path escapes the content folder." }, 400, origin);
          }
          info = await stat(real);
          if (!info.isFile()) {
            return jsonResponse({ error: "not-found", message: "Content file not found." }, 404, origin);
          }
        } catch {
          return jsonResponse({ error: "not-found", message: "Content file not found." }, 404, origin);
        }
        if (info.size > MAX_CODE) {
          return jsonResponse({ error: "file-too-large", message: "File is over 1 MB." }, 413, origin);
        }
        let text;
        try {
          text = await readFile(real, "utf8");
        } catch {
          return jsonResponse({ error: "not-found", message: "Content file could not be read." }, 404, origin);
        }
        await recordDevice(req);
        return jsonResponse({ path: rel, text, size: info.size, mtimeMs: info.mtimeMs }, 200, origin);
      }
      return jsonResponse({ error: "not-found", message: "Unknown route: " + req.method + " " + url.pathname }, 404, origin);
    }
  });
} catch (err) {
  const code = err instanceof Error ? err.code : undefined;
  if (code === "EADDRINUSE") {
    console.error("Port " + port + " is already in use. Another Stepwise companion is probably already running on this machine, and you can just use it: open the dashboard and pair.");
    console.error("");
    console.error("To stop the old one instead:");
    console.error("  Linux/macOS:  lsof -ti :" + port + " | xargs kill");
    console.error("  Windows:      netstat -ano | findstr :" + port + "   then   taskkill /PID <pid> /F");
    console.error("");
    console.error("Or run this one on another port:");
    console.error("  Linux/macOS:  STEPWISE_COMPANION_PORT=<port> bun stepwise-companion.mjs");
    console.error("  Windows:      set STEPWISE_COMPANION_PORT=<port> && bun stepwise-companion.mjs");
    console.error("");
    console.error("Info for the running copy:");
    console.error("  Bundle: " + import.meta.path);
    const launcher = [join2(homedir(), ".local", "bin", "stepwise-companion"), join2(homedir(), ".local", "bin", "stepwise-companion.cmd")].find((candidate) => existsSync(candidate));
    if (launcher)
      console.error("  Launcher: " + launcher);
    console.error("  Config: " + configFile);
    console.error("  Port: " + port);
    console.error("  Pairing token: " + config.token);
    console.error("  Keep the token private: anyone with it can run code on this machine.");
  } else {
    console.error("The companion could not start: " + (err instanceof Error ? err.message : String(err)));
  }
  process.exit(1);
}
console.log("Stepwise companion listening on http://" + boundHost + ":" + server.port);
if (!isLoopbackHost(boundHost)) {
  console.log("Warning: companion is bound to " + boundHost + ", not loopback only. Anyone on this network with the token can run code here. Use only on a trusted network, and stop the companion (Ctrl+C) when done.");
  for (const address of lanIPv4Addresses()) {
    console.log("Companion LAN address: http://" + address + ":" + server.port);
  }
}
if (isImplicitLoopbackActive()) {
  console.log("Implicit loopback origins: active. On this loopback bind, pages served from localhost, 127.0.0.1, or [::1] on any port are accepted.");
} else {
  console.log("Implicit loopback origins: inactive. Pages served from localhost, 127.0.0.1, or [::1] are not accepted unless listed in allowedOrigins.");
}
console.log("Config: " + configFile);
console.log("Content root: " + contentRoot);
console.log("Pairing from a new origin saves it to allowedOrigins automatically; no restart needed.");
if (isLoopbackHost(boundHost))
  console.log("Phone or internet access: expose this companion over HTTPS (Tailscale Funnel or a tunnel \u2014 see Setup > Run code on the site). Never port-forward this plain http address.");
if (created) {
  console.log("First run: pairing token (paste into the player Companion box): " + config.token);
}
