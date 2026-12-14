import type { Role } from "@prisma/client";
import { prisma } from "../server/db.js";
import { hashPassword } from "../server/passwords.js";

const SEEDED_PASSWORD = "password123";

const seededAccounts: Array<{ email: string; name: string; role: Role }> = [
  { email: "reader1@mylibrary.local", name: "Robin Reader", role: "reader" },
  { email: "reader2@mylibrary.local", name: "Sam Reader", role: "reader" },
  { email: "librarian@mylibrary.local", name: "Casey Librarian", role: "librarian" },
];

// Pinned baseline from PRD.md §2: at least 12 books so pagination is exercised,
// including The Odyssey and Dune with their exact metadata.
const seededBooks: Array<{
  isbn13: string;
  title: string;
  authors: string[];
  pageCount: number;
  publishYear: number;
  description: string;
}> = [
  {
    isbn13: "9780140449136",
    title: "The Odyssey",
    authors: ["Homer"],
    pageCount: 541,
    publishYear: 1996,
    description: "Homer's epic of Odysseus's long journey home after the Trojan War.",
  },
  {
    isbn13: "9780441172719",
    title: "Dune",
    authors: ["Frank Herbert"],
    pageCount: 688,
    publishYear: 1965,
    description: "Paul Atreides navigates politics, prophecy, and sand on the desert planet Arrakis.",
  },
  {
    isbn13: "9780261103283",
    title: "The Lord of the Rings",
    authors: ["J.R.R. Tolkien"],
    pageCount: 1178,
    publishYear: 1954,
    description: "The quest to destroy the One Ring and save Middle-earth.",
  },
  {
    isbn13: "9780547928227",
    title: "The Hobbit",
    authors: ["J.R.R. Tolkien"],
    pageCount: 336,
    publishYear: 1937,
    description: "Bilbo Baggins joins a company of dwarves on a quest to reclaim a mountain kingdom.",
  },
  {
    isbn13: "9780439708180",
    title: "Harry Potter and the Sorcerer's Stone",
    authors: ["J.K. Rowling"],
    pageCount: 309,
    publishYear: 1998,
    description: "A young orphan discovers he is a wizard and begins his first year at Hogwarts.",
  },
  {
    isbn13: "9780316769488",
    title: "The Catcher in the Rye",
    authors: ["J.D. Salinger"],
    pageCount: 277,
    publishYear: 1951,
    description: "Holden Caulfield wanders New York City over a few unforgettable days.",
  },
  {
    isbn13: "9780743273565",
    title: "The Great Gatsby",
    authors: ["F. Scott Fitzgerald"],
    pageCount: 180,
    publishYear: 1925,
    description: "Jay Gatsby's pursuit of Daisy Buchanan amid the Jazz Age.",
  },
  {
    isbn13: "9780553380163",
    title: "A Brief History of Time",
    authors: ["Stephen Hawking"],
    pageCount: 212,
    publishYear: 1988,
    description: "From the Big Bang to black holes, an overview of cosmology for general readers.",
  },
  {
    isbn13: "9780812550702",
    title: "Ender's Game",
    authors: ["Orson Scott Card"],
    pageCount: 349,
    publishYear: 1985,
    description: "A child prodigy trains in battle school to defend humanity against an alien threat.",
  },
  {
    isbn13: "9780061120084",
    title: "To Kill a Mockingbird",
    authors: ["Harper Lee"],
    pageCount: 336,
    publishYear: 1960,
    description: "Scout Finch's coming-of-age in a town confronting racial injustice.",
  },
  {
    isbn13: "9780451524935",
    title: "Nineteen Eighty-Four",
    authors: ["George Orwell"],
    pageCount: 328,
    publishYear: 1949,
    description: "Winston Smith rebels against the all-seeing surveillance of Big Brother.",
  },
  {
    isbn13: "9780141439518",
    title: "Pride and Prejudice",
    authors: ["Jane Austen"],
    pageCount: 480,
    publishYear: 2003,
    description: "Elizabeth Bennet and Mr. Darcy navigate manners, marriage, and misjudgment.",
  },
  {
    isbn13: "9781451673319",
    title: "Fahrenheit 451",
    authors: ["Ray Bradbury"],
    pageCount: 194,
    publishYear: 1953,
    description: "Guy Montag, a fireman who burns books, begins to question his world.",
  },
];

async function main() {
  // Verify database connectivity, then seed accounts and the catalog baseline.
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

  for (const book of seededBooks) {
    await prisma.book.upsert({
      where: { isbn13: book.isbn13 },
      update: {
        title: book.title,
        authors: JSON.stringify(book.authors),
        pageCount: book.pageCount,
        publishYear: book.publishYear,
        description: book.description,
        coverUrl: `https://example.invalid/covers/${book.isbn13}.jpg`,
      },
      create: {
        isbn13: book.isbn13,
        title: book.title,
        authors: JSON.stringify(book.authors),
        pageCount: book.pageCount,
        publishYear: book.publishYear,
        description: book.description,
        coverUrl: `https://example.invalid/covers/${book.isbn13}.jpg`,
      },
    });
  }

  console.log(
    `Seed complete: ${seededAccounts.length} local accounts, ${seededBooks.length} catalog books.`,
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });