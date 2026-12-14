import type { Role } from "@prisma/client";
import { prisma } from "../server/db.js";
import { hashPassword } from "../server/passwords.js";

const SEEDED_PASSWORD = "password123";

const seededAccounts: Array<{ email: string; name: string; role: Role }> = [
  { email: "reader1@mylibrary.local", name: "Robin Reader", role: "reader" },
  { email: "reader2@mylibrary.local", name: "Sam Reader", role: "reader" },
  { email: "librarian@mylibrary.local", name: "Casey Librarian", role: "librarian" },
];

async function main() {
  // Verify database connectivity; add domain seed records as stories are implemented.
  await prisma.$queryRaw`SELECT 1`;

  for (const account of seededAccounts) {
    await prisma.user.upsert({
      where: { email: account.email },
      update: { name: account.name, role: account.role },
      create: {
        email: account.email,
        name: account.name,
        role: account.role,
        passwordHash: hashPassword(SEEDED_PASSWORD),
      },
    });
  }

  console.log(`Seed complete: ${seededAccounts.length} local accounts.`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
