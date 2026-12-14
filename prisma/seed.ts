import { prisma } from "../server/db.js";

async function main() {
  // Verify database connectivity; add domain seed records as stories are implemented.
  await prisma.$queryRaw`SELECT 1`;
  console.log("Seed complete.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
