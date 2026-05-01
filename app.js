import * as pdfjsLib from "./vendor/pdfjs/pdf.mjs";

const pdfInput = document.querySelector("#pdfInput");
const dropzone = document.querySelector("#dropzone");
const fileMeta = document.querySelector("#fileMeta");
const statusEl = document.querySelector("#status");
const rawTextEl = document.querySelector("#rawText");
const scoreBadge = document.querySelector("#scoreBadge");
const checkList = document.querySelector("#checkList");
const templateSelect = document.querySelector("#templateSelect");
const templateHint = document.querySelector("#templateHint");
const resumePreview = document.querySelector("#resumePreview");
const fields = {
  name: document.querySelector("#name"),
  contact: document.querySelector("#contact"),
  summary: document.querySelector("#summary"),
  skills: document.querySelector("#skills"),
  experience: document.querySelector("#experience"),
  education: document.querySelector("#education"),
};

const sectionMatchers = {
  summary: /^(professional\s+summary|summary|profile|objective)$/i,
  skills: /^(skills|technical\s+skills|core\s+competencies|competencies)$/i,
  experience: /^(experience|professional\s+experience|work\s+experience|employment|career\s+history)$/i,
  ignored: /^(projects|key\s+projects|project\s+experience|certifications|certificates|licenses|training)$/i,
  education: /^(education|academic\s+background)$/i,
};

const fillerWords = new Set([
  "a", "an", "and", "as", "at", "for", "from", "in", "of", "on", "or",
  "the", "to", "with", "using", "including", "by",
]);

let activeResumeField = fields.experience;
let currentTemplate = "classic";

const templateProfiles = {
  classic: {
    name: "Classic ATS",
    margin: 54,
    nameSize: 18,
    contactSize: 9,
    headingSize: 11,
    bodySize: 10,
    lineHeight: 14,
    align: "center",
    headingRule: true,
  },
  executive: {
    name: "Executive Brief",
    margin: 58,
    nameSize: 19,
    contactSize: 9,
    headingSize: 11,
    bodySize: 10,
    lineHeight: 15,
    align: "left",
    headingRule: false,
  },
  technical: {
    name: "Technical Architect",
    margin: 52,
    nameSize: 18,
    contactSize: 9,
    headingSize: 11,
    bodySize: 10,
    lineHeight: 14,
    align: "left",
    headingRule: true,
  },
  compact: {
    name: "Compact Recruiter",
    margin: 42,
    nameSize: 16,
    contactSize: 8.5,
    headingSize: 10,
    bodySize: 9.5,
    lineHeight: 12.5,
    align: "center",
    headingRule: true,
  },
};

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
});

document.querySelector("#convertBtn").addEventListener("click", () => {
  convertText(rawTextEl.value);
});

document.querySelector("#clearBtn").addEventListener("click", clearAll);
document.querySelector("#downloadTxtBtn").addEventListener("click", downloadTxt);
document.querySelector("#downloadHtmlBtn").addEventListener("click", downloadHtml);
document.querySelector("#printBtn").addEventListener("click", downloadPdf);
document.querySelector("#bulletBtn").addEventListener("click", insertBulletAtCursor);
templateSelect.addEventListener("change", () => applyResumeTemplate(templateSelect.value));

Object.values(fields).forEach((field) => {
  field.addEventListener("input", updateScore);
  field.addEventListener("focus", () => {
    activeResumeField = field;
  });
  field.addEventListener("keydown", continueBulletList);
});
document.querySelector("#keywords").addEventListener("input", updateScore);
document.querySelector("#jobTitle").addEventListener("input", updateScore);

pdfInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (file) await handlePdf(file);
});

["dragenter", "dragover"].forEach((name) => {
  dropzone.addEventListener(name, (event) => {
    event.preventDefault();
    dropzone.classList.add("dragging");
  });
});

["dragleave", "drop"].forEach((name) => {
  dropzone.addEventListener(name, (event) => {
    event.preventDefault();
    dropzone.classList.remove("dragging");
  });
});

dropzone.addEventListener("drop", async (event) => {
  const file = [...event.dataTransfer.files].find((item) => item.type === "application/pdf");
  if (file) await handlePdf(file);
});

async function handlePdf(file) {
  try {
    setStatus("Reading PDF...");
    fileMeta.textContent = `${file.name} (${formatBytes(file.size)})`;
    const text = await extractPdfText(file);
    rawTextEl.value = cleanExtractedText(text);
    convertText(rawTextEl.value);
    setStatus("PDF converted. Review and edit the resume before exporting.");
  } catch (error) {
    console.error(error);
    setStatus("Could not extract this PDF. Try a text-based PDF, or paste text into Extracted Text.");
    switchTab("source");
  }
}

async function extractPdfText(file) {
  if (!pdfjsLib) {
    throw new Error("PDF.js did not load");
  }

  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "./vendor/pdfjs/pdf.worker.mjs";

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const lines = groupTextItems(content.items);
    pages.push(lines.join("\n"));
  }

  return pages.join("\n\n");
}

function groupTextItems(items) {
  const rows = new Map();
  for (const item of items) {
    const y = Math.round(item.transform[5]);
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push(item);
  }

  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, row]) =>
      row
        .sort((a, b) => a.transform[4] - b.transform[4])
        .map((item) => item.str.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
    )
    .filter(Boolean);
}

function cleanExtractedText(text) {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[•●▪◦]/g, "•")
    .trim();
}

function convertText(text) {
  const cleaned = cleanExtractedText(text);
  if (!cleaned) {
    setStatus("Add a PDF or paste extracted text first.");
    return;
  }

  const lines = cleaned.split("\n").map((line) => line.trim()).filter(Boolean);
  const sections = splitSections(lines);
  const inferred = inferHeader(lines);
  fields.name.value = inferred.name;
  fields.contact.value = inferred.contact;
  fields.summary.value = buildSummary(sections.summary, sections.experience);
  fields.skills.value = buildSkills(sections.skills, cleaned);
  fields.experience.value = buildExperience(sections.experience, lines);
  fields.education.value = normalizeLines(sections.education.join("\n"));
  updateScore();
  switchTab("builder");
}

function splitSections(lines) {
  const sections = {
    summary: [],
    skills: [],
    experience: [],
    education: [],
    ignored: [],
    unknown: [],
  };
  let current = "unknown";

  for (const line of lines) {
    const normalized = line.replace(/[:|]+$/g, "").trim();
    const section = Object.entries(sectionMatchers).find(([, matcher]) => matcher.test(normalized));
    if (section) {
      current = section[0];
    } else {
      sections[current].push(line);
    }
  }

  return sections;
}

function inferHeader(lines) {
  const emailIndex = lines.findIndex((line) => /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(line));
  const phoneRegex = /(\+?\d[\d\s().-]{7,}\d)/;
  const phoneIndex = lines.findIndex((line) => phoneRegex.test(line));
  const headerLimit = Math.max(emailIndex, phoneIndex, 4);
  const headerLines = lines.slice(0, Math.max(4, headerLimit + 1));
  const name = headerLines.find((line) =>
    /^[A-Za-z][A-Za-z .'-]{3,}$/.test(line) &&
    !/@/.test(line) &&
    !phoneRegex.test(line) &&
    !Object.values(sectionMatchers).some((matcher) => matcher.test(line))
  ) || "Your Name";

  const contact = headerLines
    .filter((line) => line !== name)
    .filter((line) => /@|linkedin|github|portfolio|https?:|www\.|\d/.test(line.toLowerCase()))
    .join(" | ");

  return { name, contact };
}

function buildSummary(summaryLines, experienceLines) {
  if (summaryLines.length) {
    return normalizeLines(summaryLines.join(" ")).slice(0, 650);
  }

  const role = document.querySelector("#jobTitle").value.trim() || "Professional";
  const topSignals = extractKeywords(experienceLines.join(" "), 8).join(", ");
  return `${role} with experience across ${topSignals || "business operations, communication, and measurable delivery"}. Skilled at turning responsibilities into clear outcomes, collaborating with stakeholders, and improving processes through practical execution.`;
}

function buildSkills(skillLines, allText) {
  const skills = skillLines.length ? skillLines.join(", ") : extractKeywords(allText, 24).join(", ");
  return skills
    .split(/[,|;]|\s{2,}/)
    .map((skill) => skill.trim())
    .filter(Boolean)
    .filter((skill, index, arr) => arr.findIndex((item) => item.toLowerCase() === skill.toLowerCase()) === index)
    .slice(0, 35)
    .join(" | ");
}

function buildExperience(experienceLines, allLines) {
  const source = experienceLines.length ? experienceLines : allLines.slice(4);
  const normalized = normalizeBullets(source.join("\n"));
  return normalized
    .split("\n")
    .map((line) => polishAchievement(line))
    .join("\n")
    .trim();
}

function polishAchievement(line) {
  const trimmed = line.trim();
  if (!/^[•*-]\s+/.test(trimmed)) return trimmed;
  const bullet = trimmed.startsWith("•") ? "•" : "-";
  const body = trimmed.replace(/^[•*-]\s*/, "");
  if (/\b(led|built|created|improved|managed|delivered|reduced|increased|analyzed|developed|implemented|coordinated)\b/i.test(body)) {
    return `${bullet} ${body}`;
  }
  return `${bullet} ${body.charAt(0).toLowerCase()}${body.slice(1)}`;
}

function normalizeBullets(text) {
  return normalizeLines(text)
    .split("\n")
    .map((line) => {
      const clean = line.replace(/^[•\-–—*]\s*/, "").trim();
      if (!clean) return "";
      if (looksLikeHeading(clean)) return clean;
      return `• ${clean}`;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

function normalizeLines(text) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function looksLikeHeading(line) {
  return line.length < 85 && (
    /\b(19|20)\d{2}\b/.test(line) ||
    /\b(intern|engineer|manager|analyst|developer|specialist|consultant|associate|lead|assistant)\b/i.test(line)
  );
}

function extractKeywords(text, limit) {
  const explicit = document.querySelector("#keywords").value
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !fillerWords.has(word));

  const counts = new Map();
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => titleCase(word));

  return [...explicit, ...ranked]
    .filter((word, index, arr) => arr.findIndex((item) => item.toLowerCase() === word.toLowerCase()) === index)
    .slice(0, limit);
}

function updateScore() {
  const resumeText = getResumeText();
  updateTemplateAvailability(resumeText);
  const checks = [
    makeCheck("Contact details present", /@/.test(fields.contact.value) && /\d/.test(fields.contact.value), 15),
    makeCheck("Uses standard ATS section headings", hasValue("summary") && hasValue("skills") && hasValue("experience") && hasValue("education"), 20),
    makeCheck("Skills include target keywords", keywordMatchScore() >= 0.6, 20),
    makeCheck("Experience uses bullet points", (fields.experience.value.match(/^[•*-] /gm) || []).length >= 3, 15),
    makeCheck("Achievements include metrics", /(\d+%|\$\d+|\d+\+|\d+x|\d{2,})/i.test(fields.experience.value), 15),
    makeCheck("Avoids tables, columns, graphics, and icons", true, 10),
    makeCheck("Resume text length is reasonable", resumeText.length > 900 && resumeText.length < 9000, 5),
    ...validateSectionContent(),
  ];

  const score = checks.reduce((sum, check) => sum + (check.ok ? check.points : 0), 0);
  scoreBadge.textContent = String(score);
  checkList.innerHTML = checks
    .map((check) => `<li class="${check.ok ? "ok" : "warn"}">${check.label}</li>`)
    .join("");
}

function updateTemplateAvailability(resumeText) {
  const hasContent = resumeText.replace(/Professional Summary|Core Skills|Professional Experience|Education/g, "").trim().length > 40;
  templateSelect.disabled = !hasContent;
  templateHint.textContent = hasContent
    ? `${templateProfiles[currentTemplate].name} selected. Choose another ATS-safe template anytime.`
    : "Templates unlock after resume content is added.";
}

function applyResumeTemplate(templateName) {
  currentTemplate = templateProfiles[templateName] ? templateName : "classic";
  templateSelect.value = currentTemplate;
  resumePreview.className = `resume template-${currentTemplate}`;
  updateTemplateAvailability(getResumeText());
}

function makeCheck(label, ok, points) {
  return { label, ok, points };
}

function validateSectionContent() {
  const summary = fields.summary.value.trim();
  const skills = fields.skills.value.trim();
  const experience = fields.experience.value.trim();
  const education = fields.education.value.trim();
  const misplacedContact = /@|linkedin|github|www\.|https?:|\+?\d[\d\s().-]{7,}\d/i;
  const degreeSignals = /\b(bachelor|master|mba|b\.?tech|m\.?tech|bsc|msc|degree|diploma|university|college|school|institute)\b/i;
  const jobSignals = /\b(intern|engineer|manager|analyst|developer|specialist|consultant|associate|lead|assistant|company|pvt|ltd|inc)\b/i;
  const actionSignals = /\b(led|built|created|improved|managed|delivered|reduced|increased|analyzed|developed|implemented|coordinated|owned|supported|designed|automated)\b/i;

  return [
    makeCheck("Summary reads like a short professional overview", summary.length >= 80 && summary.length <= 650 && !summary.includes("\n- ") && !misplacedContact.test(summary), 0),
    makeCheck("Skills look like keywords, not long paragraphs", skills.length >= 20 && skills.length <= 700 && splitSkills(skills).length >= 4 && averageSkillLength(skills) <= 38, 0),
    makeCheck("Experience contains work-focused achievements", experience.length >= 120 && actionSignals.test(experience) && !degreeSignals.test(experience.slice(0, 300)), 0),
    makeCheck("Education contains school or degree details", education.length >= 20 && degreeSignals.test(education) && !jobSignals.test(education), 0),
    makeCheck("Section content is not mixed with contact details", !misplacedContact.test([summary, skills, experience, education].join("\n")), 0),
  ];
}

function splitSkills(value) {
  return value.split(/[|,;\n]/).map((item) => item.trim()).filter(Boolean);
}

function averageSkillLength(value) {
  const skills = splitSkills(value);
  if (!skills.length) return 0;
  return skills.reduce((sum, skill) => sum + skill.length, 0) / skills.length;
}

function insertBulletAtCursor() {
  const target = activeResumeField?.tagName === "TEXTAREA" ? activeResumeField : fields.experience;
  target.focus();

  const start = target.selectionStart ?? target.value.length;
  const end = target.selectionEnd ?? start;
  const before = target.value.slice(0, start);
  const selected = target.value.slice(start, end);
  const after = target.value.slice(end);
  const lineStart = before.lastIndexOf("\n") + 1;
  const hasLineContent = before.slice(lineStart).trim().length > 0;
  const prefix = `${hasLineContent ? "\n" : ""}• `;
  const replacement = selected
    ? selected
        .split("\n")
        .map((line) => (line.trim() ? `• ${line.replace(/^[•\-–—*]\s*/, "").trim()}` : line))
        .join("\n")
    : prefix;

  target.value = `${before}${replacement}${after}`;
  const nextPosition = before.length + replacement.length;
  target.setSelectionRange(nextPosition, nextPosition);
  target.dispatchEvent(new Event("input", { bubbles: true }));
}

function continueBulletList(event) {
  if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;

  const target = event.currentTarget;
  if (target.tagName !== "TEXTAREA") return;

  const start = target.selectionStart ?? 0;
  const end = target.selectionEnd ?? start;
  const lineStart = target.value.lastIndexOf("\n", start - 1) + 1;
  const currentLine = target.value.slice(lineStart, start);
  const bulletMatch = currentLine.match(/^(\s*)[•*-]\s+/);
  if (!bulletMatch) return;

  event.preventDefault();
  const emptyBullet = /^[\s•*-]+$/.test(currentLine);
  const before = target.value.slice(0, emptyBullet ? lineStart : start);
  const after = target.value.slice(end);
  const insertion = emptyBullet ? "" : `\n${bulletMatch[1]}• `;
  target.value = `${before}${insertion}${after}`;
  const nextPosition = before.length + insertion.length;
  target.setSelectionRange(nextPosition, nextPosition);
  target.dispatchEvent(new Event("input", { bubbles: true }));
}

function hasValue(key) {
  return fields[key].value.trim().length > 20;
}

function keywordMatchScore() {
  const desired = document.querySelector("#keywords").value
    .split(/[,;\n]/)
    .map((keyword) => keyword.trim().toLowerCase())
    .filter(Boolean);
  if (!desired.length) return 1;
  const text = getResumeText().toLowerCase();
  const hits = desired.filter((keyword) => text.includes(keyword)).length;
  return hits / desired.length;
}

function getResumeText() {
  return [
    fields.name.value,
    fields.contact.value,
    "Professional Summary",
    fields.summary.value,
    "Core Skills",
    fields.skills.value,
    "Professional Experience",
    fields.experience.value,
    "Education",
    fields.education.value,
  ].join("\n\n").trim();
}

function getResumeSections() {
  return {
    name: fields.name.value.trim() || "Your Name",
    contact: fields.contact.value.trim(),
    sections: [
      ["Professional Summary", fields.summary.value],
      ["Core Skills", fields.skills.value],
      ["Professional Experience", fields.experience.value],
      ["Education", fields.education.value],
    ].map(([title, value]) => [title, value.trim()]).filter(([, value]) => value),
  };
}

function downloadTxt() {
  downloadFile("ats-resume.txt", getResumeText(), "text/plain");
}

function downloadHtml() {
  const escaped = escapeHtml(getResumeText()).replace(/\n/g, "<br>");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>ATS Resume</title><style>body{font-family:Arial,Helvetica,sans-serif;line-height:1.45;max-width:800px;margin:40px auto;color:#111}h1,h2{letter-spacing:0}</style></head><body>${escaped}</body></html>`;
  downloadFile("ats-resume.html", html, "text/html");
}

function downloadPdf() {
  const pdf = buildResumePdf(getResumeSections());
  downloadFile("ats-resume.pdf", pdf, "application/pdf");
}

function buildResumePdf(resume) {
  const template = templateProfiles[currentTemplate] || templateProfiles.classic;
  const pageWidth = 612;
  const pageHeight = 792;
  const margin = template.margin;
  const maxWidth = pageWidth - margin * 2;
  const pages = [];
  let commands = [];
  let y = pageHeight - margin;

  const newPage = () => {
    if (commands.length) pages.push(commands.join("\n"));
    commands = [];
    y = pageHeight - margin;
  };

  const ensureSpace = (height) => {
    if (y - height < margin) newPage();
  };

  const textWidth = (text, size, bold = false) => sanitizePdfText(text).length * size * (bold ? 0.56 : 0.5);

  const drawText = (text, x, yy, size = 10, bold = false) => {
    const font = bold ? "F2" : "F1";
    commands.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${yy.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET`);
  };

  const drawLine = (x1, yy, x2) => {
    commands.push(`${x1.toFixed(2)} ${yy.toFixed(2)} m ${x2.toFixed(2)} ${yy.toFixed(2)} l S`);
  };

  const drawCircle = (cx, cy, radius) => {
    const c = radius * 0.5522847498;
    commands.push(
      `${(cx + radius).toFixed(2)} ${cy.toFixed(2)} m`,
      `${(cx + radius).toFixed(2)} ${(cy + c).toFixed(2)} ${(cx + c).toFixed(2)} ${(cy + radius).toFixed(2)} ${cx.toFixed(2)} ${(cy + radius).toFixed(2)} c`,
      `${(cx - c).toFixed(2)} ${(cy + radius).toFixed(2)} ${(cx - radius).toFixed(2)} ${(cy + c).toFixed(2)} ${(cx - radius).toFixed(2)} ${cy.toFixed(2)} c`,
      `${(cx - radius).toFixed(2)} ${(cy - c).toFixed(2)} ${(cx - c).toFixed(2)} ${(cy - radius).toFixed(2)} ${cx.toFixed(2)} ${(cy - radius).toFixed(2)} c`,
      `${(cx + c).toFixed(2)} ${(cy - radius).toFixed(2)} ${(cx + radius).toFixed(2)} ${(cy - c).toFixed(2)} ${(cx + radius).toFixed(2)} ${cy.toFixed(2)} c f`
    );
  };

  const addWrapped = (text, x, size = template.bodySize, lineHeight = template.lineHeight, bold = false) => {
    const paragraphs = sanitizePdfText(text).split("\n");
    for (const paragraph of paragraphs) {
      if (!paragraph.trim()) {
        y -= lineHeight;
        continue;
      }
      const bulletLine = /^\s*[•*-]\s+/.test(paragraph);
      const content = bulletLine ? paragraph.replace(/^\s*[•*-]\s+/, "") : paragraph;
      const textX = bulletLine ? x + 15 : x;
      const lines = wrapText(content, maxWidth - (textX - margin), size, bold);
      for (const [index, line] of lines.entries()) {
        ensureSpace(lineHeight);
        if (bulletLine && index === 0) drawCircle(x + 4, y + 3, 2.1);
        drawText(line, textX, y, size, bold);
        y -= lineHeight;
      }
    }
  };

  const addHeading = (heading) => {
    ensureSpace(32);
    y -= currentTemplate === "compact" ? 5 : 8;
    drawText(heading.toUpperCase(), margin, y, template.headingSize, true);
    y -= 5;
    if (template.headingRule) drawLine(margin, y, pageWidth - margin);
    y -= currentTemplate === "compact" ? 10 : 16;
  };

  const cleanName = sanitizePdfText(resume.name).toUpperCase();
  const nameX = template.align === "left" ? margin : Math.max(margin, (pageWidth - textWidth(cleanName, template.nameSize, true)) / 2);
  drawText(cleanName, nameX, y, template.nameSize, true);
  y -= template.nameSize;

  if (resume.contact) {
    const contactLines = wrapText(resume.contact, maxWidth, template.contactSize, false);
    for (const line of contactLines) {
      const contactX = template.align === "left" ? margin : Math.max(margin, (pageWidth - textWidth(line, template.contactSize)) / 2);
      drawText(line, contactX, y, template.contactSize);
      y -= 12;
    }
  }

  y -= 3;
  drawLine(margin, y, pageWidth - margin);
  y -= currentTemplate === "compact" ? 10 : 14;

  for (const [heading, value] of resume.sections) {
    addHeading(heading);
    addWrapped(value, margin);
  }

  if (commands.length) pages.push(commands.join("\n"));
  return assemblePdf(pages, pageWidth, pageHeight);
}

function wrapText(text, maxWidth, size, bold = false) {
  const clean = sanitizePdfText(text);
  const words = clean.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  const width = (value) => value.length * size * (bold ? 0.56 : 0.5);

  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (width(next) <= maxWidth || !line) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function assemblePdf(pageContents, pageWidth, pageHeight) {
  const encoder = new TextEncoder();
  const objects = [];
  const pageCount = pageContents.length;
  const pageIds = Array.from({ length: pageCount }, (_, index) => 5 + index * 2);
  const contentIds = Array.from({ length: pageCount }, (_, index) => 6 + index * 2);

  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";

  pageContents.forEach((content, index) => {
    const pageId = pageIds[index];
    const contentId = contentIds[index];
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream`;
  });

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    if (!objects[id]) continue;
    offsets[id] = encoder.encode(pdf).length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    pdf += `${String(offsets[id] || 0).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return pdf;
}

function sanitizePdfText(value) {
  return String(value)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[●▪◦]/g, "•")
    .replace(/[^\x09\x0A\x0D\x20-\x7E•]/g, "")
    .trim();
}

function escapePdfText(value) {
  return sanitizePdfText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;",
  })[char]);
}

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === name);
  });
  document.querySelector("#builderPanel").classList.toggle("active", name === "builder");
  document.querySelector("#sourcePanel").classList.toggle("active", name === "source");
}

function clearAll() {
  rawTextEl.value = "";
  Object.values(fields).forEach((field) => {
    field.value = "";
  });
  fileMeta.textContent = "PDF text is processed in your browser.";
  setStatus("Ready for a PDF.");
  updateScore();
}

function setStatus(message) {
  statusEl.textContent = message;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function titleCase(value) {
  return value.replace(/\b[a-z]/g, (char) => char.toUpperCase());
}

updateScore();
