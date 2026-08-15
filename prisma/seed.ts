/**
 * Seed data for local development and demos.
 *
 * Everything is generated relative to "today" so the calendar always has a
 * believable mix of past and upcoming consultations, and every appointment is
 * placed on a real slot inside its agent's published working hours.
 *
 * Re-runnable: it clears the tables it owns before inserting.
 */

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { addDays, civilDateIn, weekdayOf, zonedTimeToUtc, type CivilDate } from "../src/lib/timezone";

const prisma = new PrismaClient();

const TIMEZONE = "Asia/Manila";
const DEMO_PASSWORD = "Password123";

/** Peso amounts are stored in centavos. */
const pesos = (amount: number) => amount * 100;

/** The next date on or after `from` that falls on `weekday`. */
function nextWeekday(from: CivilDate, weekday: number): CivilDate {
  let cursor = from;
  for (let i = 0; i < 7; i += 1) {
    if (weekdayOf(cursor) === weekday) return cursor;
    cursor = addDays(cursor, 1);
  }
  return from;
}

async function main() {
  console.log("Seeding Inlife booking system…");

  // Child rows first so foreign keys stay satisfied.
  await prisma.applicationEvent.deleteMany();
  await prisma.application.deleteMany();
  await prisma.appointment.deleteMany();
  await prisma.availabilityRule.deleteMany();
  await prisma.timeOff.deleteMany();
  await prisma.agentProduct.deleteMany();
  await prisma.product.deleteMany();
  await prisma.agentProfile.deleteMany();
  await prisma.customerProfile.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const today = civilDateIn(new Date(), TIMEZONE);

  // -------------------------------------------------------------------------
  // Products
  // -------------------------------------------------------------------------

  const productSpecs = [
    {
      code: "LIFE-SECURE",
      name: "LifeSecure Term Plan",
      category: "LIFE",
      description:
        "Straightforward term life cover with a fixed premium for the length of the term. Pays a lump sum to nominated beneficiaries.",
      consultationMinutes: 45,
      minCoverageAmount: pesos(250_000),
      maxCoverageAmount: pesos(10_000_000),
    },
    {
      code: "LIFE-LEGACY",
      name: "Legacy Whole Life",
      category: "LIFE",
      description:
        "Permanent cover that builds guaranteed cash value over time. Suited to estate planning and long-term wealth transfer.",
      consultationMinutes: 60,
      minCoverageAmount: pesos(500_000),
      maxCoverageAmount: pesos(20_000_000),
    },
    {
      code: "HEALTH-SHIELD",
      name: "HealthShield Critical Illness",
      category: "HEALTH",
      description:
        "Lump-sum benefit on diagnosis of a covered critical illness, payable on top of any hospital plan.",
      consultationMinutes: 45,
      minCoverageAmount: pesos(200_000),
      maxCoverageAmount: pesos(5_000_000),
    },
    {
      code: "ACC-GUARD",
      name: "AccidentGuard Personal",
      category: "ACCIDENT",
      description:
        "Accidental death and disablement cover with daily hospital income. The quickest plan to underwrite.",
      consultationMinutes: 30,
      minCoverageAmount: pesos(100_000),
      maxCoverageAmount: pesos(3_000_000),
    },
    {
      code: "EDU-BUILDER",
      name: "EduBuilder Savings Plan",
      category: "EDUCATION",
      description:
        "Goal-based savings that pays out in stages across a child's college years, with life cover for the paying parent.",
      consultationMinutes: 60,
      minCoverageAmount: pesos(300_000),
      maxCoverageAmount: pesos(8_000_000),
    },
    {
      code: "RET-HORIZON",
      name: "Horizon Retirement Income",
      category: "RETIREMENT",
      description:
        "Converts regular contributions into a guaranteed monthly income from a chosen retirement age.",
      consultationMinutes: 60,
      minCoverageAmount: pesos(500_000),
      maxCoverageAmount: pesos(15_000_000),
    },
    {
      code: "INV-GROWTH",
      name: "Growth-Linked Investment Plan",
      category: "INVESTMENT",
      description:
        "Unit-linked plan combining life cover with fund choices across bond, balanced and equity portfolios.",
      consultationMinutes: 60,
      minCoverageAmount: pesos(250_000),
      maxCoverageAmount: pesos(12_000_000),
      isActive: false,
    },
  ];

  const products = await Promise.all(
    productSpecs.map((spec) =>
      prisma.product.create({ data: { isActive: true, ...spec } }),
    ),
  );

  const productByCode = new Map(products.map((product) => [product.code, product]));
  console.log(`  ${products.length} products`);

  // -------------------------------------------------------------------------
  // Administrator
  // -------------------------------------------------------------------------

  await prisma.user.create({
    data: {
      email: "admin@inlife.example",
      passwordHash,
      fullName: "Rosa Villanueva",
      phone: "+63 2 8123 4567",
      role: "ADMIN",
    },
  });

  // -------------------------------------------------------------------------
  // Agents
  // -------------------------------------------------------------------------

  const agentSpecs = [
    {
      email: "marco.reyes@inlife.example",
      fullName: "Marco Reyes",
      phone: "+63 917 555 0101",
      licenseNumber: "INL-2019-4471",
      title: "Senior Insurance Agent",
      bio: "Twelve years advising families on life and education cover. Fluent in English, Filipino and Cebuano.",
      slotDurationMinutes: 45,
      bufferMinutes: 15,
      minNoticeHours: 12,
      maxAdvanceDays: 60,
      dailyBookingLimit: 6,
      // Monday to Friday, 09:00-12:00 and 13:00-17:00.
      windows: [1, 2, 3, 4, 5].flatMap((weekday) => [
        { weekday, startMinute: 9 * 60, endMinute: 12 * 60 },
        { weekday, startMinute: 13 * 60, endMinute: 17 * 60 },
      ]),
      productCodes: ["LIFE-SECURE", "LIFE-LEGACY", "EDU-BUILDER", "HEALTH-SHIELD"],
    },
    {
      email: "aileen.santos@inlife.example",
      fullName: "Aileen Santos",
      phone: "+63 917 555 0102",
      licenseNumber: "INL-2021-8830",
      title: "Health & Protection Specialist",
      bio: "Focused on critical illness and hospital income plans, with a background in hospital administration.",
      slotDurationMinutes: 30,
      bufferMinutes: 10,
      minNoticeHours: 6,
      maxAdvanceDays: 45,
      dailyBookingLimit: 8,
      // Tuesday to Saturday, 10:00-18:00.
      windows: [2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        startMinute: 10 * 60,
        endMinute: 18 * 60,
      })),
      productCodes: ["HEALTH-SHIELD", "ACC-GUARD", "LIFE-SECURE"],
    },
    {
      email: "dennis.cruz@inlife.example",
      fullName: "Dennis Cruz",
      phone: "+63 917 555 0103",
      licenseNumber: "INL-2017-2204",
      title: "Retirement & Wealth Adviser",
      bio: "Helps professionals and business owners plan retirement income and structure long-term savings.",
      slotDurationMinutes: 60,
      bufferMinutes: 15,
      minNoticeHours: 24,
      maxAdvanceDays: 90,
      dailyBookingLimit: 4,
      // Monday, Wednesday, Thursday 08:00-16:00.
      windows: [1, 3, 4].map((weekday) => ({
        weekday,
        startMinute: 8 * 60,
        endMinute: 16 * 60,
      })),
      productCodes: ["RET-HORIZON", "LIFE-LEGACY", "EDU-BUILDER"],
    },
  ];

  const agents = [];

  for (const spec of agentSpecs) {
    const { windows, productCodes, email, fullName, phone, ...profile } = spec;

    const user = await prisma.user.create({
      data: {
        email,
        fullName,
        phone,
        passwordHash,
        role: "AGENT",
        agentProfile: {
          create: {
            ...profile,
            timezone: TIMEZONE,
            acceptsNewClients: true,
            availabilityRules: { create: windows },
            products: {
              create: productCodes
                .map((code) => productByCode.get(code))
                .filter((product): product is NonNullable<typeof product> => Boolean(product))
                .map((product) => ({ productId: product.id })),
            },
          },
        },
      },
      include: { agentProfile: true },
    });

    agents.push({ user, profile: user.agentProfile! });
  }

  console.log(`  ${agents.length} agents`);

  // A week of leave for Dennis, starting a fortnight out.
  const leaveStart = addDays(today, 14);
  await prisma.timeOff.create({
    data: {
      agentId: agents[2].profile.id,
      startAt: zonedTimeToUtc(leaveStart, 0, TIMEZONE),
      endAt: zonedTimeToUtc(addDays(leaveStart, 5), 0, TIMEZONE),
      reason: "Annual leave",
    },
  });

  // -------------------------------------------------------------------------
  // Clients
  // -------------------------------------------------------------------------

  const customerSpecs = [
    {
      email: "jenny.lim@example.com",
      fullName: "Jenny Lim",
      phone: "+63 917 555 0201",
      city: "Quezon City",
      notes: "Newly married, comparing term life options.",
    },
    {
      email: "paolo.mendoza@example.com",
      fullName: "Paolo Mendoza",
      phone: "+63 917 555 0202",
      city: "Makati",
      notes: "Self-employed; interested in retirement income.",
    },
    {
      email: "grace.tan@example.com",
      fullName: "Grace Tan",
      phone: "+63 917 555 0203",
      city: "Cebu City",
      notes: "Two children, asking about education plans.",
    },
    {
      email: "rafael.ong@example.com",
      fullName: "Rafael Ong",
      phone: "+63 917 555 0204",
      city: "Davao City",
      notes: "Family history of illness — wants critical illness cover.",
    },
    {
      email: "maria.delacruz@example.com",
      fullName: "Maria Dela Cruz",
      phone: "+63 917 555 0205",
      city: "Pasig",
      notes: "Referred by an existing policyholder.",
    },
  ];

  const customers = await Promise.all(
    customerSpecs.map(({ city, notes, ...user }) =>
      prisma.user.create({
        data: {
          ...user,
          passwordHash,
          role: "CUSTOMER",
          customerProfile: { create: { city, notes, contactPref: "EMAIL" } },
        },
      }),
    ),
  );

  console.log(`  ${customers.length} clients`);

  // -------------------------------------------------------------------------
  // Appointments
  // -------------------------------------------------------------------------

  interface AppointmentSpec {
    agentIndex: number;
    customerIndex: number;
    productCode: string;
    /** Days from today; negative is in the past. */
    dayOffset: number;
    /** Weekday to snap to, so the booking lands inside working hours. */
    weekday: number;
    startMinute: number;
    mode: string;
    status: string;
    customerNotes?: string;
    agentNotes?: string;
  }

  const appointmentSpecs: AppointmentSpec[] = [
    {
      agentIndex: 0,
      customerIndex: 0,
      productCode: "LIFE-SECURE",
      dayOffset: -21,
      weekday: 2,
      startMinute: 10 * 60,
      mode: "VIDEO",
      status: "COMPLETED",
      customerNotes: "Wanting to understand how term length affects the premium.",
      agentNotes: "Recommended 20-year term at ₱2M. Client to confirm beneficiary details.",
    },
    {
      agentIndex: 2,
      customerIndex: 1,
      productCode: "RET-HORIZON",
      dayOffset: -14,
      weekday: 3,
      startMinute: 9 * 60,
      mode: "IN_PERSON",
      status: "COMPLETED",
      customerNotes: "Self-employed, no company pension.",
      agentNotes: "Modelled retirement at 60. Proceeding with an application.",
    },
    {
      agentIndex: 1,
      customerIndex: 3,
      productCode: "HEALTH-SHIELD",
      dayOffset: -7,
      weekday: 4,
      startMinute: 14 * 60,
      mode: "PHONE",
      status: "COMPLETED",
      agentNotes: "Disclosed family history. Underwriting will need medical records.",
    },
    {
      agentIndex: 0,
      customerIndex: 2,
      productCode: "EDU-BUILDER",
      dayOffset: -3,
      weekday: 5,
      startMinute: 15 * 60,
      mode: "VIDEO",
      status: "NO_SHOW",
      customerNotes: "Asking about payouts across four years of college.",
    },
    {
      agentIndex: 0,
      customerIndex: 2,
      productCode: "EDU-BUILDER",
      dayOffset: 2,
      weekday: 1,
      startMinute: 9 * 60,
      mode: "VIDEO",
      status: "CONFIRMED",
      customerNotes: "Rebooking after missing the last one.",
    },
    {
      agentIndex: 1,
      customerIndex: 4,
      productCode: "ACC-GUARD",
      dayOffset: 3,
      weekday: 2,
      startMinute: 11 * 60,
      mode: "PHONE",
      status: "CONFIRMED",
      customerNotes: "Referred by Jenny Lim.",
    },
    {
      agentIndex: 1,
      customerIndex: 0,
      productCode: "HEALTH-SHIELD",
      dayOffset: 5,
      weekday: 4,
      startMinute: 16 * 60,
      mode: "VIDEO",
      status: "PENDING",
      customerNotes: "Adding critical illness on top of my term plan.",
    },
    {
      agentIndex: 2,
      customerIndex: 1,
      productCode: "LIFE-LEGACY",
      dayOffset: 8,
      weekday: 1,
      startMinute: 13 * 60,
      mode: "IN_PERSON",
      status: "PENDING",
      customerNotes: "Follow-up on estate planning.",
    },
  ];

  const appointments = [];

  for (const [index, spec] of appointmentSpecs.entries()) {
    const agent = agents[spec.agentIndex];
    const product = productByCode.get(spec.productCode)!;
    const date = nextWeekday(addDays(today, spec.dayOffset), spec.weekday);
    const startAt = zonedTimeToUtc(date, spec.startMinute, TIMEZONE);
    const duration = product.consultationMinutes ?? agent.profile.slotDurationMinutes;

    const appointment = await prisma.appointment.create({
      data: {
        reference: `APT-DEMO${String(index + 1).padStart(2, "0")}`,
        agentId: agent.profile.id,
        customerId: customers[spec.customerIndex].id,
        productId: product.id,
        startAt,
        endAt: new Date(startAt.getTime() + duration * 60_000),
        mode: spec.mode,
        status: spec.status,
        location:
          spec.mode === "IN_PERSON"
            ? "Inlife Branch, 12F Ayala Tower One, Makati"
            : spec.mode === "VIDEO"
              ? "https://meet.inlife.example/room/demo"
              : null,
        customerNotes: spec.customerNotes,
        agentNotes: spec.agentNotes,
        cancelledAt: null,
        createdById: customers[spec.customerIndex].id,
      },
    });

    appointments.push(appointment);
  }

  console.log(`  ${appointments.length} appointments`);

  // -------------------------------------------------------------------------
  // Applications
  // -------------------------------------------------------------------------

  const applicationSpecs = [
    {
      reference: "APP-DEMO01",
      agentIndex: 0,
      customerIndex: 0,
      productCode: "LIFE-SECURE",
      appointmentIndex: 0,
      status: "APPROVED",
      coverageAmount: pesos(2_000_000),
      premiumAmount: pesos(2_450),
      frequency: "MONTHLY",
      beneficiaries: "Spouse — Andrew Lim (100%)",
      notes: "20-year term. Non-smoker rates applied.",
      trail: ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "APPROVED"],
    },
    {
      reference: "APP-DEMO02",
      agentIndex: 2,
      customerIndex: 1,
      productCode: "RET-HORIZON",
      appointmentIndex: 1,
      status: "UNDER_REVIEW",
      coverageAmount: pesos(3_000_000),
      premiumAmount: pesos(18_000),
      frequency: "QUARTERLY",
      beneficiaries: "Estate",
      notes: "Retirement age 60. Awaiting proof of income.",
      trail: ["DRAFT", "SUBMITTED", "UNDER_REVIEW"],
    },
    {
      reference: "APP-DEMO03",
      agentIndex: 1,
      customerIndex: 3,
      productCode: "HEALTH-SHIELD",
      appointmentIndex: 2,
      status: "SUBMITTED",
      coverageAmount: pesos(1_500_000),
      premiumAmount: pesos(3_100),
      frequency: "MONTHLY",
      beneficiaries: "Spouse — Cielo Ong (60%), Son — Miguel Ong (40%)",
      notes: "Medical records requested from St. Luke's.",
      trail: ["DRAFT", "SUBMITTED"],
    },
    {
      reference: "APP-DEMO04",
      agentIndex: 0,
      customerIndex: 2,
      productCode: "EDU-BUILDER",
      appointmentIndex: null,
      status: "DRAFT",
      coverageAmount: pesos(1_200_000),
      premiumAmount: pesos(6_500),
      frequency: "MONTHLY",
      beneficiaries: "Daughter — Chloe Tan (100%)",
      notes: "Waiting on the client's preferred payout schedule.",
      trail: ["DRAFT"],
    },
    {
      reference: "APP-DEMO05",
      agentIndex: 1,
      customerIndex: 4,
      productCode: "ACC-GUARD",
      appointmentIndex: null,
      status: "DECLINED",
      coverageAmount: pesos(800_000),
      premiumAmount: pesos(950),
      frequency: "MONTHLY",
      beneficiaries: "Mother — Elena Dela Cruz (100%)",
      notes: "Declined at underwriting — occupation outside accepted classes.",
      trail: ["DRAFT", "SUBMITTED", "UNDER_REVIEW", "DECLINED"],
    },
  ];

  for (const spec of applicationSpecs) {
    const agent = agents[spec.agentIndex];
    const now = Date.now();
    const isDecided = spec.status === "APPROVED" || spec.status === "DECLINED";

    await prisma.application.create({
      data: {
        reference: spec.reference,
        agentId: agent.profile.id,
        customerId: customers[spec.customerIndex].id,
        productId: productByCode.get(spec.productCode)!.id,
        appointmentId:
          spec.appointmentIndex === null ? null : appointments[spec.appointmentIndex].id,
        status: spec.status,
        coverageAmount: spec.coverageAmount,
        premiumAmount: spec.premiumAmount,
        frequency: spec.frequency,
        effectiveDate:
          spec.status === "APPROVED"
            ? zonedTimeToUtc(addDays(today, 7), 0, TIMEZONE)
            : null,
        submittedAt: spec.trail.includes("SUBMITTED")
          ? new Date(now - 10 * 24 * 3_600_000)
          : null,
        decidedAt: isDecided ? new Date(now - 2 * 24 * 3_600_000) : null,
        decisionNotes: isDecided ? spec.notes : null,
        detailsJson: JSON.stringify({
          beneficiaries: spec.beneficiaries,
          notes: spec.notes,
        }),
        events: {
          create: spec.trail.map((status, index) => ({
            fromStatus: index === 0 ? null : spec.trail[index - 1],
            toStatus: status,
            note: index === 0 ? "Application created." : null,
            actorId: agent.user.id,
            // Space the trail out so the audit log reads in order.
            createdAt: new Date(now - (spec.trail.length - index) * 3 * 24 * 3_600_000),
          })),
        },
      },
    });
  }

  console.log(`  ${applicationSpecs.length} applications`);

  console.log("\nDone. Sign in with any of these (password: %s):", DEMO_PASSWORD);
  console.log("  Admin    admin@inlife.example");
  console.log("  Agent    marco.reyes@inlife.example");
  console.log("  Agent    aileen.santos@inlife.example");
  console.log("  Agent    dennis.cruz@inlife.example");
  console.log("  Client   jenny.lim@example.com");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
