#!/usr/bin/env node
/**
 * Spec-first workflow validator & living-documentation reporter.
 *
 * Modes:
 *   --mode=package   Validate the spec-first-workflow repository itself
 *                    (manifests, hooks, skill frontmatter, internal links).
 *   --mode=project   Validate an adopting project's knowledge docs & test
 *                    traceability (IDs, Record details, Verification tables,
 *                    links, test tags, and living documentation report).
 *
 * Zero external dependencies; requires Node.js >= 18.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function parseArgs(argv) {
  const opts = {
    mode: "auto",
    root: process.cwd(),
    tests: [],
    strict: false,
    report: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--strict") {
      opts.strict = true;
    } else if (arg.startsWith("--mode=")) {
      opts.mode = arg.slice("--mode=".length);
    } else if (arg === "--mode" && argv[i + 1]) {
      opts.mode = argv[++i];
    } else if (arg.startsWith("--root=")) {
      opts.root = path.resolve(arg.slice("--root=".length));
    } else if (arg === "--root" && argv[i + 1]) {
      opts.root = path.resolve(argv[++i]);
    } else if (arg.startsWith("--tests=")) {
      opts.tests.push(arg.slice("--tests=".length));
    } else if (arg === "--tests" && argv[i + 1]) {
      opts.tests.push(argv[++i]);
    } else if (arg.startsWith("--report=")) {
      opts.report = arg.slice("--report=".length);
    } else if (arg === "--report" && argv[i + 1]) {
      opts.report = argv[++i];
    } else if (arg === "--help" || arg === "-h") {
      opts.help = true;
    }
  }
  return opts;
}

function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

function walkFiles(dir, predicate = () => true) {
  const out = [];
  if (!exists(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out.sort();
}

function stripFencedCodeBlocks(markdown) {
  const lines = markdown.split(/\r?\n/);
  const kept = [];
  let inFence = false;
  let fenceChar = "";
  let fenceLen = 0;
  for (const line of lines) {
    const trimmed = line.trimStart();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
        kept.push("");
        continue;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
        kept.push("");
        continue;
      }
    }
    if (inFence) {
      kept.push("");
    } else {
      // Strip inline code spans so placeholder links inside backticks aren't flagged
      kept.push(line.replace(/`[^`]*`/g, ""));
    }
  }
  return kept.join("\n");
}

function slugifyHeading(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-");
}

function extractHeadings(markdown) {
  const headings = new Set();
  const stripped = stripFencedCodeBlocks(markdown);
  for (const line of stripped.split(/\r?\n/)) {
    const m = line.match(/^#{1,6}\s+(.+)$/);
    if (m) {
      headings.add(slugifyHeading(m[1]));
    }
  }
  return headings;
}

function extractMarkdownLinks(markdown) {
  const stripped = stripFencedCodeBlocks(markdown);
  const links = [];
  const regex = /(?<!!)\[([^\]]+)\]\(([^)]+)\)/g;
  let match;
  while ((match = regex.exec(stripped)) !== null) {
    const rawTarget = match[2].trim();
    if (!rawTarget) continue;
    links.push({ label: match[1], target: rawTarget });
  }
  return links;
}

function isTemplateOrExternalLink(target) {
  if (/^(https?:|mailto:|#)/i.test(target)) return target.startsWith("#") ? false : true;
  if (target.includes("<") || target.includes(">") || target.includes("...")) return true;
  if (/^RULE-NNN|^FLOW-NNN|^DEC-NNN/.test(target)) return true;
  return false;
}

function checkMarkdownLinks(filePath, rootDir, errors) {
  const content = fs.readFileSync(filePath, "utf8");
  const links = extractMarkdownLinks(content);
  const relFile = path.relative(rootDir, filePath).replaceAll("\\", "/");

  for (const { target } of links) {
    if (isTemplateOrExternalLink(target)) continue;
    const [rawPath, anchor] = target.split("#");
    const resolved = rawPath
      ? path.resolve(path.dirname(filePath), decodeURIComponent(rawPath))
      : filePath;

    if (!exists(resolved)) {
      errors.push(`${relFile}: broken link target "${target}"`);
      continue;
    }

    if (anchor && fs.statSync(resolved).isFile() && resolved.endsWith(".md")) {
      const targetContent = fs.readFileSync(resolved, "utf8");
      const headings = extractHeadings(targetContent);
      if (!headings.has(anchor.toLowerCase())) {
        errors.push(`${relFile}: missing heading anchor "#${anchor}" in "${rawPath || relFile}"`);
      }
    }
  }
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    if (kv) {
      data[kv[1]] = kv[2].replace(/^["']|["']$/g, "").trim();
    }
  }
  return data;
}

function validatePackage(rootDir) {
  const errors = [];
  const warnings = [];

  for (const required of ["AGENTS.md", "README.md", "docs/process.md", "docs/knowledge.md", "docs/testing.md", "skills/workflow-context.md"]) {
    if (!exists(path.join(rootDir, required))) {
      errors.push(`Missing required package file: ${required}`);
    }
  }

  // Validate JSON manifests
  for (const jsonRel of ["plugin.json", "hooks/hooks.json"]) {
    const full = path.join(rootDir, jsonRel);
    if (!exists(full)) {
      errors.push(`Missing manifest: ${jsonRel}`);
      continue;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(full, "utf8"));
      if (jsonRel === "plugin.json" && (!parsed.name || !parsed.version)) {
        errors.push(`${jsonRel}: must define "name" and "version"`);
      }
      if (jsonRel.endsWith("hooks.json") && !parsed.hooks?.SessionStart?.length) {
        errors.push(`${jsonRel}: must define hooks.SessionStart`);
      }
    } catch (err) {
      errors.push(`${jsonRel}: invalid JSON (${err.message})`);
    }
  }

  if (!exists(path.join(rootDir, "hooks/session-start.sh"))) {
    errors.push("Missing hooks/session-start.sh");
  }

  // Validate skills
  const skillsDir = path.join(rootDir, "skills");
  if (exists(skillsDir)) {
    const skillDirs = fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    for (const dirName of skillDirs) {
      const skillFile = path.join(skillsDir, dirName, "SKILL.md");
      if (!exists(skillFile)) {
        errors.push(`skills/${dirName}: missing SKILL.md`);
        continue;
      }
      const content = fs.readFileSync(skillFile, "utf8");
      const fm = parseFrontmatter(content);
      if (!fm) {
        errors.push(`skills/${dirName}/SKILL.md: missing YAML frontmatter`);
      } else {
        if (fm.name !== dirName) {
          errors.push(`skills/${dirName}/SKILL.md: frontmatter name "${fm.name}" does not match folder "${dirName}"`);
        }
        if (!fm.description) {
          errors.push(`skills/${dirName}/SKILL.md: missing frontmatter description`);
        }
      }
      if (!content.includes("../workflow-context.md")) {
        errors.push(`skills/${dirName}/SKILL.md: must reference ../workflow-context.md`);
      }
    }
  }

  // Check markdown links across package docs and skills (excluding docs/templates and examples/)
  const mdFiles = [
    path.join(rootDir, "README.md"),
    path.join(rootDir, "AGENTS.md"),
    path.join(rootDir, "CONTRIBUTING.md"),
    ...walkFiles(path.join(rootDir, "docs"), (f) => f.endsWith(".md") && !f.includes(`${path.sep}templates${path.sep}`)),
    ...walkFiles(path.join(rootDir, "skills"), (f) => f.endsWith(".md")),
    ...walkFiles(path.join(rootDir, ".github"), (f) => f.endsWith(".md")),
  ].filter((f) => exists(f));

  for (const md of mdFiles) {
    checkMarkdownLinks(md, rootDir, errors);
  }

  return { mode: "package", errors, warnings, stats: { checkedMarkdownFiles: mdFiles.length } };
}

function getSectionContent(markdown, headingName) {
  const lines = markdown.split(/\r?\n/);
  let capture = false;
  const out = [];
  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      if (capture) break;
      if (h2[1].trim().toLowerCase() === headingName.toLowerCase()) {
        capture = true;
        continue;
      }
    }
    if (capture) out.push(line);
  }
  return out.join("\n");
}

function parseMarkdownTable(sectionText) {
  const lines = sectionText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("|"));
  if (lines.length < 2) return [];
  const splitRow = (line) =>
    line
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  const rows = [];
  for (let i = 2; i < lines.length; i++) {
    const cells = splitRow(lines[i]);
    if (cells.length === 1 && !cells[0]) continue;
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] ?? "";
    });
    rows.push(obj);
  }
  return rows;
}

function validateRecordDetails(fileRel, content, errors) {
  const section = getSectionContent(content, "Record details");
  if (!section.trim()) {
    errors.push(`${fileRel}: missing "## Record details" section`);
    return;
  }
  const rows = parseMarkdownTable(section);
  const fields = rows.map((r) => (r.field ?? "").toLowerCase()).filter(Boolean);
  const allowed = new Set(["owner", "last changed in"]);
  for (const field of fields) {
    if (!allowed.has(field)) {
      errors.push(`${fileRel}: forbidden Record details field "${field}" (only Owner and Last changed in allowed)`);
    }
  }
  if (!fields.includes("owner")) errors.push(`${fileRel}: Record details missing "Owner"`);
  if (!fields.includes("last changed in")) errors.push(`${fileRel}: Record details missing "Last changed in"`);
}

function discoverTestFiles(rootDir, explicitDirs) {
  const dirs = explicitDirs.length
    ? explicitDirs.map((d) => path.resolve(rootDir, d))
    : [rootDir];
  const testPattern = /(?:^|[\\/])(?:test|tests|spec|specs|e2e)[\\/]|(?:\.test\.|\.spec\.|_test\.|^test_|\.feature$)/i;
  const codeExts = /\.(js|mjs|cjs|ts|tsx|jsx|py|rb|go|java|kt|cs|rs|php|feature)$/i;
  const files = [];
  for (const dir of dirs) {
    files.push(
      ...walkFiles(dir, (f) => {
        const rel = path.relative(rootDir, f);
        return codeExts.test(f) && testPattern.test(rel);
      })
    );
  }
  return [...new Set(files)].sort();
}

function scanTestTags(rootDir, testFiles) {
  const tagMap = new Map(); // caseId -> [{ file, line }]
  const caseRegex = /\b((?:RULE|FLOW)-\d{3}\/(?:E\d+|A\d+|M))\b/g;

  for (const file of testFiles) {
    const rel = path.relative(rootDir, file).replaceAll("\\", "/");
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((lineText, idx) => {
      let match;
      while ((match = caseRegex.exec(lineText)) !== null) {
        const caseId = match[1];
        if (!tagMap.has(caseId)) tagMap.set(caseId, []);
        tagMap.get(caseId).push({ file: rel, line: idx + 1 });
      }
    });
  }
  return tagMap;
}

function isRetiredRecord(content) {
  return /^>\s*\*?Retired\b/im.test(content) || /^Retired in\b/im.test(content);
}

function validateProject(rootDir, opts) {
  const errors = [];
  const warnings = [];
  const cases = []; // { id, recordId, recordTitle, file, summary, verificationText, retired, testRefs }
  const seenIds = new Map();

  const rulesDir = path.join(rootDir, "docs/rules");
  const flowsDir = path.join(rootDir, "docs/flows");
  const decsDir = path.join(rootDir, "docs/decisions");

  const ruleFiles = walkFiles(rulesDir, (f) => f.endsWith(".md"));
  const flowFiles = walkFiles(flowsDir, (f) => f.endsWith(".md"));
  const decFiles = walkFiles(decsDir, (f) => f.endsWith(".md"));

  const allKnowledgeFiles = [
    ...(exists(path.join(rootDir, "GLOSSARY.md")) ? [path.join(rootDir, "GLOSSARY.md")] : []),
    ...ruleFiles,
    ...flowFiles,
    ...decFiles,
  ];

  // Validate rules
  for (const file of ruleFiles) {
    const rel = path.relative(rootDir, file).replaceAll("\\", "/");
    const base = path.basename(file);
    const content = fs.readFileSync(file, "utf8");
    const retired = isRetiredRecord(content);

    const fileIdMatch = base.match(/^(RULE-\d{3})-/);
    const titleMatch = content.match(/^#\s+(RULE-\d{3})\s+-\s+(.+)$/m);
    if (!fileIdMatch) {
      errors.push(`${rel}: filename must start with RULE-NNN-`);
      continue;
    }
    const ruleId = fileIdMatch[1];
    if (!titleMatch || titleMatch[1] !== ruleId) {
      errors.push(`${rel}: H1 title must start with "# ${ruleId} - <title>"`);
    }
    if (seenIds.has(ruleId)) {
      errors.push(`${rel}: duplicate ID ${ruleId} (already used in ${seenIds.get(ruleId)})`);
    } else {
      seenIds.set(ruleId, rel);
    }

    const ruleTitle = titleMatch ? titleMatch[2].trim() : base;
    validateRecordDetails(rel, content, errors);
    checkMarkdownLinks(file, rootDir, errors);

    if (retired) continue;

    const examples = parseMarkdownTable(getSectionContent(content, "Examples"));
    const verification = parseMarkdownTable(getSectionContent(content, "Verification"));
    const verByExample = new Map(verification.map((r) => [(r.example ?? "").trim(), (r.check ?? "").trim()]));
    const exampleIds = new Set();

    for (const row of examples) {
      const exId = (row.id ?? "").trim();
      if (!/^E\d+$/.test(exId)) {
        errors.push(`${rel}: invalid example ID "${exId}" (expected E1, E2, ...)`);
        continue;
      }
      if (exampleIds.has(exId)) {
        errors.push(`${rel}: duplicate example row ID "${exId}"`);
        continue;
      }
      exampleIds.add(exId);

      const verCheck = verByExample.get(exId);
      if (verCheck === undefined) {
        errors.push(`${rel}: Verification table missing row for "${exId}"`);
      }

      const summary =
        row.given || row.when || row.then
          ? [row.given && `Given ${row.given}`, row.when && `When ${row.when}`, row.then && `Then ${row.then}`]
              .filter(Boolean)
              .join("; ")
          : [row.situation, row["required outcome"]].filter(Boolean).join(" -> ");

      cases.push({
        id: `${ruleId}/${exId}`,
        recordId: ruleId,
        recordTitle: ruleTitle,
        file: rel,
        summary,
        verificationText: verCheck ?? "Missing Verification row",
        excluded: /not handled|excluded/i.test(row["required outcome"] || row.then || ""),
      });
    }
  }

  // Validate flows
  for (const file of flowFiles) {
    const rel = path.relative(rootDir, file).replaceAll("\\", "/");
    const base = path.basename(file);
    const content = fs.readFileSync(file, "utf8");
    const retired = isRetiredRecord(content);

    const fileIdMatch = base.match(/^(FLOW-\d{3})-/);
    const titleMatch = content.match(/^#\s+(FLOW-\d{3})\s+-\s+(.+)$/m);
    if (!fileIdMatch) {
      errors.push(`${rel}: filename must start with FLOW-NNN-`);
      continue;
    }
    const flowId = fileIdMatch[1];
    if (!titleMatch || titleMatch[1] !== flowId) {
      errors.push(`${rel}: H1 title must start with "# ${flowId} - <title>"`);
    }
    if (seenIds.has(flowId)) {
      errors.push(`${rel}: duplicate ID ${flowId} (already used in ${seenIds.get(flowId)})`);
    } else {
      seenIds.set(flowId, rel);
    }

    const flowTitle = titleMatch ? titleMatch[2].trim() : base;
    validateRecordDetails(rel, content, errors);
    checkMarkdownLinks(file, rootDir, errors);

    if (retired) continue;

    const verification = parseMarkdownTable(getSectionContent(content, "Verification"));
    const verByPath = new Map(verification.map((r) => [(r.path ?? "").trim(), (r.check ?? "").trim()]));

    const mainCheck = verByPath.get("M");
    if (mainCheck === undefined) {
      errors.push(`${rel}: Verification table missing row for main path "M"`);
    }
    const goalText = (getSectionContent(content, "Goal").trim().split(/\r?\n\s*\r?\n/)[0] ?? "")
      .replace(/\r?\n+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    cases.push({
      id: `${flowId}/M`,
      recordId: flowId,
      recordTitle: flowTitle,
      file: rel,
      summary: goalText || "Main path",
      verificationText: mainCheck ?? "Missing Verification row",
      excluded: false,
    });

    const altPaths = parseMarkdownTable(getSectionContent(content, "Alternative paths"));
    const altIds = new Set();
    for (const row of altPaths) {
      const altId = (row.id ?? "").trim();
      if (!/^A\d+$/.test(altId)) {
        errors.push(`${rel}: invalid alternative path ID "${altId}" (expected A1, A2, ...)`);
        continue;
      }
      if (altIds.has(altId)) {
        errors.push(`${rel}: duplicate alternative path ID "${altId}"`);
        continue;
      }
      altIds.add(altId);

      const verCheck = verByPath.get(altId);
      if (verCheck === undefined) {
        errors.push(`${rel}: Verification table missing row for "${altId}"`);
      }

      const summary =
        row.given || row.when || row.then
          ? [row.given && `Given ${row.given}`, row.when && `When ${row.when}`, row.then && `Then ${row.then}`]
              .filter(Boolean)
              .join("; ")
          : [row.situation, row.outcome].filter(Boolean).join(" -> ");

      cases.push({
        id: `${flowId}/${altId}`,
        recordId: flowId,
        recordTitle: flowTitle,
        file: rel,
        summary,
        verificationText: verCheck ?? "Missing Verification row",
        excluded: /not handled|excluded/i.test(row.outcome || row.then || ""),
      });
    }
  }

  // Validate decisions
  for (const file of decFiles) {
    const rel = path.relative(rootDir, file).replaceAll("\\", "/");
    const base = path.basename(file);
    const content = fs.readFileSync(file, "utf8");
    const fileIdMatch = base.match(/^(DEC-\d{3})-/);
    const titleMatch = content.match(/^#\s+(DEC-\d{3})\s+-\s+(.+)$/m);
    if (!fileIdMatch) {
      errors.push(`${rel}: filename must start with DEC-NNN-`);
      continue;
    }
    const decId = fileIdMatch[1];
    if (!titleMatch || titleMatch[1] !== decId) {
      errors.push(`${rel}: H1 title must start with "# ${decId} - <title>"`);
    }
    if (seenIds.has(decId)) {
      errors.push(`${rel}: duplicate ID ${decId} (already used in ${seenIds.get(decId)})`);
    } else {
      seenIds.set(decId, rel);
    }
    validateRecordDetails(rel, content, errors);
    checkMarkdownLinks(file, rootDir, errors);
  }

  // Check GLOSSARY.md links if present
  if (exists(path.join(rootDir, "GLOSSARY.md"))) {
    checkMarkdownLinks(path.join(rootDir, "GLOSSARY.md"), rootDir, errors);
  }

  // Scan tests and match case IDs
  const testFiles = discoverTestFiles(rootDir, opts.tests);
  const tagMap = scanTestTags(rootDir, testFiles);
  const knownCaseIds = new Set(cases.map((c) => c.id));

  for (const [tagId, locs] of tagMap.entries()) {
    if (!knownCaseIds.has(tagId)) {
      const locStr = locs.map((l) => `${l.file}:${l.line}`).join(", ");
      errors.push(`Dangling test case tag "${tagId}" in ${locStr} (no matching rule example or flow path)`);
    }
  }

  for (const c of cases) {
    c.testRefs = tagMap.get(c.id) ?? [];
    const hasNoLinkedCheck = /no linked check/i.test(c.verificationText);
    if (c.testRefs.length === 0 && !c.excluded) {
      const msg = `${c.id} (${c.file}): no tagged test found`;
      if (opts.strict) {
        errors.push(msg);
      } else if (!hasNoLinkedCheck) {
        errors.push(`${c.id} (${c.file}): Verification claims "${c.verificationText}" but no tagged test was found`);
      } else {
        warnings.push(`${msg} (explicit gap in Verification)`);
      }
    }
    // If Verification contains a relative file path link, verify it exists
    for (const { target } of extractMarkdownLinks(c.verificationText)) {
      if (!isTemplateOrExternalLink(target)) {
        const [rawPath] = target.split("#");
        const resolved = path.resolve(path.dirname(path.join(rootDir, c.file)), rawPath);
        if (!exists(resolved)) {
          errors.push(`${c.id} (${c.file}): Verification link "${target}" does not exist`);
        }
      }
    }
  }

  return {
    mode: "project",
    errors,
    warnings,
    cases,
    stats: {
      knowledgeFiles: allKnowledgeFiles.length,
      totalCases: cases.length,
      coveredCases: cases.filter((c) => c.testRefs.length > 0).length,
      testFilesScanned: testFiles.length,
    },
  };
}

export function formatLivingReport(result) {
  const lines = [
    "# Living Documentation & Case Coverage Report",
    "",
    `- Knowledge files checked: ${result.stats.knowledgeFiles}`,
    `- Test files scanned: ${result.stats.testFilesScanned}`,
    `- Cases covered by tagged tests: ${result.stats.coveredCases}/${result.stats.totalCases}`,
    "",
    "| Case | Record | Summary | Status | Test location(s) |",
    "|---|---|---|---|---|",
  ];

  for (const c of result.cases) {
    const status =
      c.testRefs.length > 0
        ? "covered"
        : c.excluded
        ? "excluded"
        : "gap (No linked check)";
    const locs = c.testRefs.length
      ? c.testRefs.map((r) => `\`${r.file}:${r.line}\``).join("<br>")
      : c.verificationText;
    const safeSummary = c.summary.replace(/\|/g, "\\|");
    lines.push(`| \`${c.id}\` | ${c.recordTitle} | ${safeSummary} | ${status} | ${locs} |`);
  }
  lines.push("");
  return lines.join("\n");
}

export function runCheck(opts) {
  let mode = opts.mode;
  if (mode === "auto") {
    const looksLikePackage =
      exists(path.join(opts.root, "plugin.json")) &&
      exists(path.join(opts.root, "skills/workflow-context.md"));
    mode = looksLikePackage ? "package" : "project";
  }

  const result = mode === "package" ? validatePackage(opts.root) : validateProject(opts.root, opts);

  if (opts.report && result.mode === "project") {
    const reportMd = formatLivingReport(result);
    if (opts.report === "-") {
      result.reportText = reportMd;
    } else {
      const outPath = path.resolve(opts.root, opts.report);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, reportMd, "utf8");
      result.reportPath = outPath;
    }
  }

  return result;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      "Usage: node scripts/check-spec-first.mjs [--mode=package|project|auto] [--root=DIR] [--tests=DIR] [--strict] [--report=FILE|-]"
    );
    process.exit(0);
  }
  const result = runCheck(opts);
  if (result.reportText) {
    console.log(result.reportText);
  }
  console.log(`[spec-first] mode=${result.mode} stats=${JSON.stringify(result.stats)}`);
  for (const w of result.warnings) {
    console.warn(`WARN: ${w}`);
  }
  for (const e of result.errors) {
    console.error(`ERROR: ${e}`);
  }
  if (result.errors.length > 0) {
    process.exit(1);
  }
}
