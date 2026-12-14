# Web Application

Full-stack TypeScript web application using React (Vite), Express, Prisma, and SQLite.

## Commands

```bash
npm ci                 # Install dependencies
npm run db:generate    # Generate Prisma client
npm run db:reset       # Reset SQLite database, apply schema, and run prisma/seed.ts
npm run dev            # Run Express API (3001) + Vite dev server (3000)
npm run typecheck      # Typecheck client and server
npm run lint           # Run ESLint
npm test               # Run Vitest suite
npm run build          # Build client + server into dist/
npm start              # Serve built client + API from one Node process (PORT=3000)
```
