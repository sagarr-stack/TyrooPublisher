import ExcelJS from "exceljs";

const COLOURS = {
  pkHeader:   { argb: "FF1D4ED8" },
  pkFill:     { argb: "FFDBEAFE" },
  reqFill:    { argb: "FFFFF9C2" },
  optFill:    { argb: "FFFFFFFF" },
  sampleFill: { argb: "FFF8FAFC" },
  headerFont: { argb: "FF1E293B" },
  legendBg:   { argb: "FFF1F5F9" },
  titleFill:  { argb: "FF0F172A" },
  titleFont:  { argb: "FFFFFFFF" },
};

type ColKind = "pk" | "required" | "optional";

type ValidationDef =
  | { type: "dropdown"; options: string[] }
  | { type: "email" }
  | { type: "phone" }
  | { type: "integer" }
  | { type: "decimal" };

interface ColDef {
  key: string;
  kind: ColKind;
  sample?: string[];   // up to 5 sample row values
  note?: string;       // shown in instruction row when no validation hint
  width?: number;
  validation?: ValidationDef;
}

function colLetter(n: number): string {
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

const DATA_START = 5;   // first data row (rows 1-4 are title/legend/header/hint)
const MAX_ROW    = 1000;
const NUM_SAMPLES = 5;

function buildSheet(wb: ExcelJS.Workbook, sheetName: string, cols: ColDef[], title: string) {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", xSplit: 0, ySplit: 4 }],
  });

  const numCols = cols.length;

  // ── Row 1: Title ──────────────────────────────────────────────────────────
  ws.mergeCells(1, 1, 1, numCols);
  const titleCell = ws.getCell("A1");
  titleCell.value = title;
  titleCell.font  = { bold: true, size: 13, color: COLOURS.titleFont };
  titleCell.fill  = { type: "pattern", pattern: "solid", fgColor: COLOURS.titleFill };
  titleCell.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;

  // ── Row 2: Legend ─────────────────────────────────────────────────────────
  ws.mergeCells(2, 1, 2, numCols);
  const legCell = ws.getCell("A2");
  legCell.value =
    "PK (blue) = auto-generated — leave blank   " +
    "Yellow = Required   White = Optional   " +
    "▼ = dropdown available (click cell to select)   " +
    "Rows 5–9 are sample data — delete before importing";
  legCell.font = { italic: true, size: 10, color: { argb: "FF475569" } };
  legCell.fill = { type: "pattern", pattern: "solid", fgColor: COLOURS.legendBg };
  legCell.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
  ws.getRow(2).height = 22;

  // ── Row 3: Column headers ─────────────────────────────────────────────────
  cols.forEach((col, i) => {
    const cell = ws.getCell(3, i + 1);
    cell.value = col.key + (col.validation?.type === "dropdown" ? " ▼" : "");
    cell.font = {
      bold: true,
      size: 11,
      color: col.kind === "pk" ? COLOURS.pkHeader : COLOURS.headerFont,
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor:
        col.kind === "pk"       ? COLOURS.pkFill  :
        col.kind === "required" ? COLOURS.reqFill :
        COLOURS.optFill,
    };
    cell.border = { bottom: { style: "medium", color: { argb: "FFE2E8F0" } } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getColumn(i + 1).width = col.width ?? Math.max(col.key.length + 6, 18);
  });
  ws.getRow(3).height = 24;

  // ── Row 4: Hint / instruction row ─────────────────────────────────────────
  cols.forEach((col, i) => {
    const cell = ws.getCell(4, i + 1);
    let hint: string;
    if (col.kind === "pk") {
      hint = "AUTO — leave blank";
    } else if (col.validation?.type === "dropdown") {
      const opts = col.validation.options.filter(Boolean);
      hint = opts.length <= 5
        ? opts.join(" | ")
        : opts.slice(0, 4).join(" | ") + " …";
    } else if (col.validation?.type === "email") {
      hint = "e.g. user@domain.com";
    } else if (col.validation?.type === "phone") {
      hint = "10-digit number";
    } else if (col.validation?.type === "integer") {
      hint = col.note ?? "Whole number";
    } else if (col.validation?.type === "decimal") {
      hint = col.note ?? "Numeric value";
    } else {
      hint = col.note ?? (col.kind === "required" ? "Required" : "Optional");
    }
    cell.value = hint;
    cell.font = {
      italic: true,
      size: 9,
      color: {
        argb:
          col.kind === "pk"       ? "FF2563EB" :
          col.kind === "required" ? "FFB45309" :
          "FF94A3B8",
      },
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor:
        col.kind === "pk"       ? { argb: "FFeff6ff" } :
        col.kind === "required" ? { argb: "FFFEFCE8" } :
        { argb: "FFF8FAFC" },
    };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  ws.getRow(4).height = 22;

  // ── Rows 5–9: Sample data ─────────────────────────────────────────────────
  for (let ri = 0; ri < NUM_SAMPLES; ri++) {
    const rowNum = DATA_START + ri;
    cols.forEach((col, i) => {
      const cell = ws.getCell(rowNum, i + 1);
      cell.value = col.sample?.[ri] ?? "";
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: col.kind === "pk" ? { argb: "FFeff6ff" } : COLOURS.sampleFill,
      };
      cell.font = {
        size: 10,
        italic: true,
        color: col.kind === "pk" ? COLOURS.pkHeader : { argb: "FF64748B" },
      };
      cell.alignment = { horizontal: "left", vertical: "middle" };
    });
    ws.getRow(rowNum).height = 20;
  }

  // ── Data validations for rows 5–1000 ─────────────────────────────────────
  // ExcelJS v4 typings don't expose dataValidations on Worksheet; cast via any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dvs = (ws as any).dataValidations as {
    add: (sqref: string, dv: Record<string, unknown>) => void;
  };

  cols.forEach((col, i) => {
    if (!col.validation) return;
    const letter    = colLetter(i + 1);
    const sqref     = `${letter}${DATA_START}:${letter}${MAX_ROW}`;
    const firstCell = `${letter}${DATA_START}`;

    switch (col.validation.type) {
      case "dropdown":
        dvs.add(sqref, {
          type: "list",
          allowBlank: true,
          formulae: [`"${col.validation.options.filter(Boolean).join(",")}"`],
          showErrorMessage: true,
          errorStyle: "error",
          errorTitle: "Invalid Selection",
          error: `Choose from: ${col.validation.options.filter(Boolean).join(", ")}`,
        });
        break;

      case "email":
        dvs.add(sqref, {
          type: "custom",
          allowBlank: true,
          formulae: [
            `=AND(ISNUMBER(FIND("@",${firstCell})),ISNUMBER(FIND(".",${firstCell},FIND("@",${firstCell}))))`,
          ],
          showErrorMessage: true,
          errorStyle: "warning",
          errorTitle: "Invalid Email",
          error: "Enter a valid email address (e.g. user@domain.com)",
        });
        break;

      case "phone":
        dvs.add(sqref, {
          type: "custom",
          allowBlank: true,
          formulae: [`=AND(LEN(${firstCell})=10,ISNUMBER(VALUE(${firstCell})))`],
          showErrorMessage: true,
          errorStyle: "warning",
          errorTitle: "Invalid Phone",
          error: "Phone must be exactly 10 digits (numbers only)",
        });
        break;

      case "integer":
        dvs.add(sqref, {
          type: "whole",
          allowBlank: true,
          operator: "greaterThanOrEqual",
          formulae: [0],
          showErrorMessage: true,
          errorStyle: "warning",
          errorTitle: "Invalid Number",
          error: "Enter a whole number (0 or greater)",
        });
        break;

      case "decimal":
        dvs.add(sqref, {
          type: "decimal",
          allowBlank: true,
          operator: "greaterThanOrEqual",
          formulae: [0],
          showErrorMessage: true,
          errorStyle: "warning",
          errorTitle: "Invalid Number",
          error: "Enter a numeric value (0 or greater)",
        });
        break;
    }
  });

  return ws;
}

// ── Template definitions ───────────────────────────────────────────────────────

export async function publisherTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tyroo Publisher Tracker";
  wb.created = new Date();

  buildSheet(wb, "Publishers", [
    {
      key: "id", kind: "pk",
      sample: ["AUTO", "AUTO", "AUTO", "AUTO", "AUTO"],
      note: "AUTO — system generated",
    },
    {
      key: "companyName", kind: "required", width: 28,
      sample: ["Acme Media Pvt Ltd", "DigitalHub India", "MaxReach Networks", "ClickStar Media", "InfraAds Pvt Ltd"],
    },
    {
      key: "emailId", kind: "required", width: 30,
      sample: ["contact@acmemedia.in", "bd@digitalhub.in", "reach@maxreach.in", "contact@clickstar.in", "info@infraads.in"],
      validation: { type: "email" },
    },
    {
      key: "phoneNumber", kind: "optional", width: 18,
      sample: ["9876543210", "9123456789", "9000123456", "8800990011", "9999001122"],
      validation: { type: "phone" },
    },
    {
      key: "trackierName", kind: "optional", width: 22,
      sample: ["Acme_Media", "DigitalHub", "MaxReach", "ClickStar_Media", "InfraAds"],
    },
    {
      key: "trackierId", kind: "optional", width: 16,
      sample: ["PUB001", "PUB002", "PUB003", "PUB004", "PUB005"],
    },
    {
      key: "publisherNomenclature", kind: "optional", width: 26,
      sample: ["ACME_IN_2026", "DHUB_IN_2026", "MXRCH_IN_2026", "CLKSTR_IN_2026", "INFRA_IN_2026"],
    },
  ], "Tyroo Publisher Tracker — Publisher Import Template");

  return wb.xlsx.writeBuffer();
}

export async function campaignTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tyroo Publisher Tracker";

  buildSheet(wb, "Campaigns", [
    {
      key: "id", kind: "pk",
      sample: ["AUTO", "AUTO", "AUTO", "AUTO", "AUTO"],
    },
    {
      key: "campaign", kind: "required", width: 26,
      sample: ["HDFC Life Q1", "Bajaj Allianz H1", "Policybazaar Lead Gen", "Flipkart Display", "Nykaa Remarketing"],
    },
    {
      key: "companyAdvertiserName", kind: "required", width: 30,
      sample: ["HDFC Life Insurance", "Bajaj Allianz", "Policybazaar", "Flipkart", "Nykaa"],
    },
    {
      key: "agencyDirect", kind: "optional", width: 16,
      sample: ["Direct", "Agency", "Direct", "Agency", "Direct"],
      validation: { type: "dropdown", options: ["Agency", "Direct"] },
    },
    {
      key: "emailId", kind: "optional", width: 30,
      sample: ["marketing@hdfc.com", "media@bajaj.com", "leads@pb.com", "mkt@flipkart.com", "media@nykaa.com"],
      validation: { type: "email" },
    },
    {
      key: "phoneNumber", kind: "optional", width: 18,
      sample: ["9000000001", "9000000002", "9000000003", "9000000004", "9000000005"],
      validation: { type: "phone" },
    },
    {
      key: "trackierName", kind: "optional", width: 22,
      sample: ["HDFC_Life_Q1", "Bajaj_H1", "PB_Lead_Gen", "Flipkart_Display", "Nykaa_Rem"],
    },
    {
      key: "trackierId", kind: "optional", width: 16,
      sample: ["CAM001", "CAM002", "CAM003", "CAM004", "CAM005"],
    },
    {
      key: "reporting", kind: "optional", width: 16,
      sample: ["Weekly", "Daily", "Weekly", "Monthly", "Weekly"],
      validation: { type: "dropdown", options: ["Daily", "Weekly", "Fortnightly", "Monthly"] },
    },
    {
      key: "reportingFrequency", kind: "optional", width: 26,
      sample: ["Every Monday", "Daily EOD", "Every Friday", "Last day of month", "Every Tuesday"],
    },
    {
      key: "billingCycle", kind: "optional", width: 18,
      sample: ["Monthly", "Fortnightly", "Monthly", "Monthly", "Fortnightly"],
      validation: { type: "dropdown", options: ["Weekly", "Fortnightly", "Monthly"] },
    },
    {
      key: "nomenclature", kind: "optional", width: 28,
      sample: ["HDFC_LIFE_Q1_2026", "BAJAJ_H1_2026", "PB_LEAD_2026", "FK_DISPLAY_2026", "NYKAA_REM_2026"],
    },
  ], "Tyroo Publisher Tracker — Campaign Import Template");

  return wb.xlsx.writeBuffer();
}

const DEFAULT_POCS   = ["Bharat Arora", "Vishal Saini", "Manish Pandey", "Heena Khurana", "PubTeam"];
const DEFAULT_MODELS = ["CPI", "CPL", "CPQL", "CPA", "CPS", "CPD", "CPC", "CPM", "CPFT"];

export async function briefTemplate(pocNames?: string[], modelNames?: string[]) {
  const pocs   = pocNames?.length   ? pocNames   : DEFAULT_POCS;
  const models = modelNames?.length ? modelNames : DEFAULT_MODELS;

  const wb = new ExcelJS.Workbook();
  wb.creator = "Tyroo Publisher Tracker";

  buildSheet(wb, "Briefs", [
    {
      key: "id", kind: "pk",
      sample: ["AUTO", "AUTO", "AUTO", "AUTO", "AUTO"],
    },
    {
      key: "client", kind: "required", width: 22,
      sample: ["HDFC Life", "Policybazaar", "Flipkart", "Bajaj Allianz", "Nykaa"],
    },
    {
      key: "salesPOC", kind: "required", width: 22,
      sample: ["Bharat Arora", "Vishal Saini", "Ankita Sharma", "Rahul Verma", "Priya Kapoor"],
      validation: { type: "dropdown", options: pocs },
    },
    {
      key: "campaign", kind: "required", width: 28,
      sample: ["HDFC Life Q1", "PB Lead Gen", "Flipkart Display", "Bajaj Allianz H1", "Nykaa Remarketing"],
    },
    {
      key: "agency", kind: "optional", width: 18,
      sample: ["GroupM", "Direct", "Madison", "Direct", "Dentsu"],
    },
    {
      key: "briefDate", kind: "optional", width: 16,
      note: "Format: YYYY-MM-DD",
      sample: ["2026-05-01", "2026-05-05", "2026-05-08", "2026-05-10", "2026-05-12"],
    },
    {
      key: "emailSubject", kind: "optional", width: 30,
      sample: ["HDFC Life Q1 Brief", "PB Lead Gen Brief", "Flipkart Display Brief", "Bajaj H1 Brief", "Nykaa May Brief"],
    },
    {
      key: "model", kind: "optional", width: 14,
      sample: ["CPL", "CPI", "CPS", "RevShare", "CPL"],
      validation: { type: "dropdown", options: models },
    },
    {
      key: "kpi", kind: "optional", width: 28,
      sample: ["Leads > 500/month", "Installs > 1000", "Sales > 200", "GWP > 10L", "Leads > 300"],
    },
    {
      key: "monthlyBudget", kind: "optional", width: 18,
      sample: ["500000", "250000", "300000", "1000000", "150000"],
      validation: { type: "decimal" },
    },
    {
      key: "duration", kind: "optional", width: 16,
      sample: ["3 months", "6 months", "2 months", "12 months", "3 months"],
    },
    {
      key: "channels", kind: "optional", width: 28,
      sample: ["Email, Push, Native", "Display, Social", "Email, Display", "Native, Push", "Social, Email"],
    },
    {
      key: "targeting", kind: "optional", width: 28,
      sample: ["Male 25-45, Metro", "All India 18+", "Female 20-40", "25-55 Salaried", "18-35 Urban"],
    },
    {
      key: "clientBrief", kind: "optional", width: 36,
      sample: ["Quality leads from Tier-1 cities", "App installs with first transaction", "Sales from existing users", "Premium policy renewals", "Beauty product re-buyers"],
    },
    {
      key: "publisherBrief", kind: "optional", width: 36,
      sample: ["HDFC Life term insurance leads", "Installs with first txn proof", "Flipkart re-engagement", "Bajaj premium policy leads", "Nykaa repeat purchase"],
    },
    {
      key: "feasibilityCheck", kind: "optional", width: 20,
      sample: ["Doable", "In-Process", "Doable", "Not-Doable", "In-Process"],
      validation: { type: "dropdown", options: ["Doable", "In-Process", "Not-Doable"] },
    },
    {
      key: "briefRevertDate", kind: "optional", width: 18,
      note: "Format: YYYY-MM-DD",
      sample: ["2026-05-05", "2026-05-10", "2026-05-12", "2026-05-15", "2026-05-18"],
    },
    {
      key: "planSharedDate", kind: "optional", width: 18,
      note: "Format: YYYY-MM-DD",
      sample: ["2026-05-08", "2026-05-14", "2026-05-15", "", "2026-05-20"],
    },
    {
      key: "commentsPubTeam", kind: "optional", width: 30,
      sample: ["Shared with 10 publishers", "3 publishers confirmed", "Plan in progress", "Evaluating feasibility", "Awaiting publisher briefs"],
    },
    {
      key: "campaignStartedDate", kind: "optional", width: 22,
      note: "Format: YYYY-MM-DD",
      sample: ["2026-05-12", "2026-05-20", "", "", ""],
    },
    {
      key: "commentsSalesTeam", kind: "optional", width: 28,
      sample: ["Client approved budget", "Pending IO", "Client reviewing plan", "IO expected next week", "Negotiation ongoing"],
    },
    {
      key: "briefStatus", kind: "optional", width: 16,
      sample: ["Active", "Active", "Pending", "Pending", "Active"],
      validation: { type: "dropdown", options: ["Active", "Pending", "Closed", "On Hold"] },
    },
    {
      key: "trackierIdIfLive", kind: "optional", width: 18,
      sample: ["Yes", "No", "No", "No", "No"],
      validation: { type: "dropdown", options: ["Yes", "No"] },
    },
    {
      key: "trackerId", kind: "optional", width: 16,
      sample: ["TRK001", "", "", "", ""],
    },
  ], "Tyroo Publisher Tracker — Brief Import Template");

  return wb.xlsx.writeBuffer();
}

export async function momReportTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tyroo Publisher Tracker";

  buildSheet(wb, "MOM_Report", [
    {
      key: "id", kind: "pk",
      sample: ["AUTO", "AUTO", "AUTO", "AUTO", "AUTO"],
    },
    {
      key: "campaign", kind: "required", width: 26,
      sample: ["HDFC Life Q1", "Bajaj Allianz H1", "PB Lead Gen", "Flipkart Display", "Nykaa Remarketing"],
    },
    {
      key: "publisher", kind: "required", width: 28,
      note: "Must match Company Name exactly",
      sample: ["Acme Media Pvt Ltd", "DigitalHub India", "MaxReach Networks", "ClickStar Media", "InfraAds Pvt Ltd"],
    },
    {
      key: "model", kind: "required", width: 16,
      sample: ["Leads", "RevShare", "Leads", "Disbursal", "Leads"],
      validation: { type: "dropdown", options: ["RevShare", "Leads", "Disbursal"] },
    },
    {
      key: "gwp", kind: "optional", width: 16,
      note: "RevShare only: Gross Written Premium",
      sample: ["", "1000000", "", "", ""],
      validation: { type: "decimal" },
    },
    {
      key: "percentage", kind: "optional", width: 16,
      note: "RevShare only: % of GWP",
      sample: ["", "5", "", "", ""],
      validation: { type: "decimal" },
    },
    {
      key: "budget", kind: "optional", width: 16,
      note: "Auto-calc for RevShare (GWP × %). Override if needed",
      sample: ["500000", "50000", "300000", "400000", "150000"],
      validation: { type: "decimal" },
    },
    {
      key: "units", kind: "optional", width: 14,
      note: "Leads/Disbursal: number of units",
      sample: ["1000", "", "600", "800", "300"],
      validation: { type: "integer" },
    },
    {
      key: "rpa", kind: "optional", width: 14,
      note: "Revenue Per Acquisition",
      sample: ["500", "", "500", "500", "500"],
      validation: { type: "decimal" },
    },
    {
      key: "cpa", kind: "optional", width: 14,
      note: "Cost Per Acquisition",
      sample: ["400", "", "400", "400", "400"],
      validation: { type: "decimal" },
    },
    {
      key: "cost", kind: "optional", width: 16,
      note: "Auto-calc: Units × CPA. Override if needed",
      sample: ["400000", "50000", "240000", "320000", "120000"],
      validation: { type: "decimal" },
    },
    {
      key: "margin", kind: "optional", width: 16,
      note: "Auto-calc: Budget − Cost",
      sample: ["100000", "0", "60000", "80000", "30000"],
      validation: { type: "decimal" },
    },
    {
      key: "marginPct", kind: "optional", width: 14,
      note: "Auto-calc: Margin ÷ Budget × 100",
      sample: ["20", "0", "20", "20", "20"],
      validation: { type: "decimal" },
    },
    {
      key: "ioStatus", kind: "optional", width: 18,
      sample: ["Received", "Pending", "Received", "Pending", "Received"],
      validation: { type: "dropdown", options: ["Pending", "Received"] },
    },
    {
      key: "poStatus", kind: "optional", width: 18,
      sample: ["Raised", "Pending", "Raised", "Pending", "Raised"],
      validation: { type: "dropdown", options: ["Pending", "Raised"] },
    },
    {
      key: "budgetSent", kind: "optional", width: 16,
      sample: ["TRUE", "FALSE", "TRUE", "FALSE", "TRUE"],
      validation: { type: "dropdown", options: ["TRUE", "FALSE"] },
    },
    {
      key: "liveStatus", kind: "optional", width: 14,
      sample: ["TRUE", "FALSE", "TRUE", "FALSE", "TRUE"],
      validation: { type: "dropdown", options: ["TRUE", "FALSE"] },
    },
    {
      key: "dailyDiscussion", kind: "optional", width: 18,
      sample: ["FALSE", "FALSE", "TRUE", "FALSE", "FALSE"],
      validation: { type: "dropdown", options: ["TRUE", "FALSE"] },
    },
    {
      key: "remarks", kind: "optional", width: 28,
      sample: ["On track", "Awaiting creatives", "Scaling up", "IO pending", "Budget approved"],
    },
  ], "Tyroo Publisher Tracker — MOM Report Import Template");

  return wb.xlsx.writeBuffer();
}

export async function pubOutreachTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tyroo Publisher Tracker";

  buildSheet(wb, "Publisher_Outreach", [
    {
      key: "id", kind: "pk",
      sample: ["AUTO", "AUTO", "AUTO", "AUTO", "AUTO"],
    },
    {
      key: "companyName", kind: "required", width: 26,
      sample: ["NewAge Media", "TrafficPro India", "BrandKart Pvt Ltd", "AdZone Digital", "LinkReach Media"],
    },
    {
      key: "contactName", kind: "optional", width: 22,
      sample: ["Rajesh Kumar", "Priya Singh", "Amit Patel", "Sunita Rao", "Vikram Nair"],
    },
    {
      key: "emailId", kind: "optional", width: 30,
      sample: ["rajesh@newage.in", "priya@trafficpro.in", "amit@brandkart.in", "sunita@adzone.in", "vikram@linkreach.in"],
      validation: { type: "email" },
    },
    {
      key: "phoneNumber", kind: "optional", width: 18,
      sample: ["9876543210", "9123456789", "9000123456", "8800990011", "9999001122"],
      validation: { type: "phone" },
    },
    {
      key: "website", kind: "optional", width: 26,
      sample: ["www.newage.in", "www.trafficpro.in", "www.brandkart.in", "www.adzone.in", "www.linkreach.in"],
    },
    {
      key: "vertical", kind: "optional", width: 18,
      sample: ["Finance", "Insurance", "E-commerce", "Gaming", "Health"],
      validation: { type: "dropdown", options: ["Finance", "Insurance", "E-commerce", "Gaming", "Education", "Health", "Travel", "Other"] },
    },
    {
      key: "trafficType", kind: "optional", width: 24,
      sample: ["Email, Native", "Display, Push", "Social, Email", "Gaming Ads", "Native, Display"],
    },
    {
      key: "stage", kind: "optional", width: 16,
      sample: ["Contacted", "Lead", "Interested", "Negotiating", "Contacted"],
      validation: { type: "dropdown", options: ["Lead", "Contacted", "Interested", "Negotiating", "Onboarded", "Rejected"] },
    },
    {
      key: "priority", kind: "optional", width: 14,
      sample: ["High", "Medium", "High", "Low", "Medium"],
      validation: { type: "dropdown", options: ["High", "Medium", "Low"] },
    },
    {
      key: "followUpDate", kind: "optional", width: 18,
      note: "Format: YYYY-MM-DD",
      sample: ["2026-06-01", "2026-06-10", "2026-06-05", "2026-06-15", "2026-06-20"],
    },
    {
      key: "lastContact", kind: "optional", width: 18,
      note: "Format: YYYY-MM-DD",
      sample: ["2026-05-20", "2026-05-22", "2026-05-18", "2026-05-15", "2026-05-25"],
    },
    {
      key: "notes", kind: "optional", width: 36,
      sample: ["Interested in Finance vertical", "Follow up after June", "Email sent, awaiting reply", "Not interested currently", "Shared media kit"],
    },
  ], "Tyroo Publisher Tracker — Publisher BD Outreach Import Template");

  return wb.xlsx.writeBuffer();
}

export async function briefOutreachTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Tyroo Publisher Tracker";

  buildSheet(wb, "Brief_Outreach", [
    {
      key: "id", kind: "pk",
      sample: ["AUTO", "AUTO", "AUTO", "AUTO", "AUTO"],
    },
    {
      key: "briefId", kind: "required", width: 36,
      note: "Copy the id column from the Briefs export",
      sample: ["(paste Brief UUID here)", "(paste Brief UUID here)", "(paste Brief UUID here)", "(paste Brief UUID here)", "(paste Brief UUID here)"],
    },
    {
      key: "publisherId", kind: "required", width: 36,
      note: "Copy the id column from the Publishers export",
      sample: ["(paste Publisher UUID here)", "(paste Publisher UUID here)", "(paste Publisher UUID here)", "(paste Publisher UUID here)", "(paste Publisher UUID here)"],
    },
    {
      key: "briefStage", kind: "optional", width: 18,
      sample: ["Check", "Execution", "Followup", "Check", "Execution"],
      validation: { type: "dropdown", options: ["Check", "Execution", "Followup"] },
    },
    {
      key: "date", kind: "optional", width: 16,
      note: "Format: YYYY-MM-DD",
      sample: ["2026-05-26", "2026-05-26", "2026-05-25", "2026-05-24", "2026-05-23"],
    },
    {
      key: "emailReachout", kind: "optional", width: 18,
      sample: ["TRUE", "TRUE", "TRUE", "FALSE", "TRUE"],
      validation: { type: "dropdown", options: ["TRUE", "FALSE"] },
    },
    {
      key: "emailStatus", kind: "optional", width: 28,
      sample: ["Replied positively", "No reply after 2 days", "Out of office", "", "Opened, no reply"],
    },
    {
      key: "emailSuccess", kind: "optional", width: 16,
      sample: ["TRUE", "FALSE", "FALSE", "", "FALSE"],
      validation: { type: "dropdown", options: ["TRUE", "FALSE"] },
    },
    {
      key: "callReachout", kind: "optional", width: 16,
      sample: ["TRUE", "FALSE", "TRUE", "FALSE", "TRUE"],
      validation: { type: "dropdown", options: ["TRUE", "FALSE"] },
    },
    {
      key: "callStatus", kind: "optional", width: 30,
      sample: ["Connected, interested", "", "Not reachable", "", "Busy, call later"],
    },
    {
      key: "callSuccess", kind: "optional", width: 16,
      sample: ["TRUE", "", "FALSE", "", "FALSE"],
      validation: { type: "dropdown", options: ["TRUE", "FALSE"] },
    },
    {
      key: "comments", kind: "optional", width: 32,
      sample: ["Will revert by Friday", "Sent email, awaiting reply", "Try again next week", "Not reachable", "Shared brief PDF"],
    },
    {
      key: "notConnectedReason", kind: "optional", width: 26,
      sample: ["", "", "Phone switched off", "Number invalid", ""],
    },
    {
      key: "rejectedReason", kind: "optional", width: 26,
      sample: ["", "", "", "", "Capacity full this month"],
    },
  ], "Tyroo Publisher Tracker — Brief Outreach Import Template");

  return wb.xlsx.writeBuffer();
}
