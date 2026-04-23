// packages/db/prisma/seed.ts
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding database...");

  // ── Admin User ─────────────────────────────────────────────────────────────
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || "ChangeMe123!";
  const adminEmail = process.env.SEED_ADMIN_EMAIL || "admin@asm.local";

  const existing = await prisma.user.findUnique({ where: { email: adminEmail } });

  if (!existing) {
    const hash = await bcrypt.hash(adminPassword, 12);
    const admin = await prisma.user.create({
      data: {
        email: adminEmail,
        name: "System Admin",
        passwordHash: hash,
        role: "ADMIN",
        isActive: true,
      },
    });
    console.log(`✅ Admin user created: ${admin.email}`);
  } else {
    console.log(`⏭  Admin user already exists: ${adminEmail}`);
  }

  // ── Default Agent ──────────────────────────────────────────────────────────
  const existingAgent = await prisma.agentProfile.findFirst({
    where: { name: "Agent Alpha" },
  });

  if (!existingAgent) {
    const agent = await prisma.agentProfile.create({
      data: {
        name: "Agent Alpha",
        description: "Primary discovery agent for Texas SMB verticals",
        lifecycle: "ACTIVE",
        version: "1.0.0",
        skills: ["scrape_google_maps", "scrape_linkedin", "email_outreach"],
        sourceAccess: ["google_maps", "linkedin", "tdlr"],
        verticals: ["restaurants", "law_firms", "hvac", "medical"],
        spendCap: 500,
        stopLoss: 200,
      },
    });
    console.log(`✅ Default agent created: ${agent.name}`);
  }

  // ── Sample Policy ──────────────────────────────────────────────────────────
  const existingPolicy = await prisma.adminPolicy.findFirst({
    where: { name: "Texas Restaurants — Google Maps" },
  });

  if (!existingPolicy) {
    const policy = await prisma.adminPolicy.create({
      data: {
        name: "Texas Restaurants — Google Maps",
        description: "Discover restaurant leads across major Texas cities",
        vertical: "restaurants",
        source: "google_maps",
        dorkTemplate: "restaurants near {city} Texas",
        maxLeadsPerRun: 50,
        maxCostPerRun: 10,
        dailySpendCap: 100,
        stopLossAmount: 500,
        minScoreToEmail: 65,
        priority: 8,
        cronSchedule: "0 9 * * 1-5",
        status: "ACTIVE",
      },
    });

    // Create spend controls
    await prisma.spendControl.createMany({
      data: [
        { policyId: policy.id, type: "DAILY_CAP", limitAmount: 100, period: "daily" },
        { policyId: policy.id, type: "STOP_LOSS", limitAmount: 500 },
        { policyId: policy.id, type: "PER_RUN_CAP", limitAmount: 10 },
      ],
    });

    console.log(`✅ Sample policy created: ${policy.name}`);
  }

  // ── Source Health records ──────────────────────────────────────────────────
  const sources = ["google_maps", "linkedin", "facebook", "tdlr"];
  for (const source of sources) {
    await prisma.sourceHealth.upsert({
      where: { source },
      update: {},
      create: { source, priority: 5 },
    });
  }
  console.log(`✅ Source health records initialized`);

  // ── Email Templates ────────────────────────────────────────────────────────
  const templates = [
    {
      name: "Restaurant Cold Outreach",
      vertical: "restaurants",
      subject: "Quick question about {{company}}",
      bodyHtml: `<p>Hi {{contact}},</p>
<p>I came across {{company}} while researching restaurants in {{city}} and wanted to reach out.</p>
<p>We help local restaurants [VALUE PROP]. I'd love to show you how we've helped similar businesses in Texas.</p>
<p>Would you have 15 minutes this week for a quick call?</p>
<p>Best,<br>{{sender_name}}</p>`,
      bodyText: `Hi {{contact}},\n\nI came across {{company}} while researching restaurants in {{city}} and wanted to reach out.\n\nWe help local restaurants [VALUE PROP]. Would you have 15 minutes this week?\n\nBest,\n{{sender_name}}`,
      minScore: 60,
    },
    {
      name: "Law Firm Cold Outreach",
      vertical: "law_firms",
      subject: "Growth opportunity for {{company}}",
      bodyHtml: `<p>Hi {{contact}},</p>
<p>I noticed {{company}} on LinkedIn and was impressed by your practice.</p>
<p>We specialize in helping law firms [VALUE PROP]. Several firms in {{city}} have seen strong results.</p>
<p>Worth a 15-minute call?</p>
<p>Best,<br>{{sender_name}}</p>`,
      bodyText: `Hi {{contact}},\n\nI noticed {{company}} on LinkedIn. We help law firms [VALUE PROP]. Worth a 15-minute call?\n\nBest,\n{{sender_name}}`,
      minScore: 65,
    },
    {
      name: "Generic SMB Outreach",
      vertical: null,
      subject: "Reaching out re: {{company}}",
      bodyHtml: `<p>Hi {{contact}},</p>
<p>I came across {{company}} and wanted to connect.</p>
<p>[VALUE PROP]</p>
<p>Would love 15 minutes to explore if there's a fit.</p>
<p>Best,<br>{{sender_name}}</p>`,
      bodyText: `Hi {{contact}},\n\nI came across {{company}} and wanted to connect.\n\n[VALUE PROP]\n\nWould love 15 minutes.\n\nBest,\n{{sender_name}}`,
      minScore: 50,
    },
  ];

  for (const tmpl of templates) {
    const exists = await prisma.emailTemplate.findUnique({ where: { name: tmpl.name } });
    if (!exists) {
      await prisma.emailTemplate.create({ data: tmpl as Parameters<typeof prisma.emailTemplate.create>[0]["data"] });
      console.log(`✅ Email template created: ${tmpl.name}`);
    }
  }

  console.log("\n✅ Seed complete.");
  console.log(`\n📋 Login credentials:`);
  console.log(`   Email:    ${adminEmail}`);
  console.log(`   Password: ${adminPassword}`);
  console.log(`\n⚠️  Change the admin password immediately after first login!\n`);
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
