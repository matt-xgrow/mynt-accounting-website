const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const requiredFiles = [
  "index.html",
  "llms.txt",
  "robots.txt",
  "sitemap.xml",
  "api/leads.js",
  "assets/lead-tracking.js",
  "business/index.html",
  "personal-tax-return/index.html",
  "blog/index.html",
  "blog/missed-tax-return-deadline/index.html",
];

const htmlFiles = requiredFiles.filter((file) => file.endsWith(".html"));
const attributionKeys = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "gbraid",
  "wbraid",
  "fbclid",
  "msclkid",
];

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

requiredFiles.forEach((file) => {
  if (!fs.existsSync(path.join(root, file))) {
    fail(`Missing required file: ${file}`);
  }
});

const llms = fs.readFileSync(path.join(root, "llms.txt"), "utf8");
[
  "Mynt Accounting",
  "59 700 097 605",
  "26373698",
  "info@myntaccounting.com.au",
  "+61 418 139 247",
  "https://www.myntaccounting.com.au/",
].forEach((fact) => {
  if (!llms.includes(fact)) fail(`llms.txt is missing verified fact: ${fact}`);
});

const tracking = fs.readFileSync(path.join(root, "assets/lead-tracking.js"), "utf8");
attributionKeys.forEach((key) => {
  if (!tracking.includes(`"${key}"`)) fail(`lead-tracking.js is missing ${key}`);
});
if (!tracking.includes("sessionStorage")) fail("lead-tracking.js must persist attribution in sessionStorage");
if (!tracking.includes('"form_start"')) fail("lead-tracking.js must fire form_start");
if (!tracking.includes('"form_step"')) fail("lead-tracking.js must fire form_step");
if (!tracking.includes('typeof window.gtag === "function"')) {
  fail("lead-tracking.js must follow the existing gtag-or-dataLayer fallback");
}

const leadsApi = fs.readFileSync(path.join(root, "api/leads.js"), "utf8");
attributionKeys.forEach((key) => {
  if (!leadsApi.includes(key)) fail(`api/leads.js is missing ${key}`);
});

htmlFiles.forEach((file) => {
  const html = fs.readFileSync(path.join(root, file), "utf8");
  if (!html.includes("lead-tracking.js")) {
    fail(`${file} does not load lead-tracking.js`);
  }
  if (!html.includes('application/ld+json')) {
    fail(`${file} is missing JSON-LD`);
  }

  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  if (!blocks.length) fail(`${file} has no parseable JSON-LD blocks`);

  const types = new Set();
  blocks.forEach((block, index) => {
    let data;
    try {
      data = JSON.parse(block[1]);
    } catch (error) {
      fail(`${file} JSON-LD block ${index + 1} is invalid JSON: ${error.message}`);
      return;
    }
    const nodes = Array.isArray(data["@graph"]) ? data["@graph"] : [data];
    nodes.forEach((node) => {
      const nodeTypes = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
      nodeTypes.filter(Boolean).forEach((type) => types.add(type));
    });
  });

  ["AccountingService", "LocalBusiness", "WebSite", "BreadcrumbList"].forEach((type) => {
    if (!types.has(type)) fail(`${file} JSON-LD is missing ${type}`);
  });

  if (html.includes('class="faq-item"') && !types.has("FAQPage")) {
    fail(`${file} has FAQs but JSON-LD is missing FAQPage`);
  }
});

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log("Site verification passed.");
