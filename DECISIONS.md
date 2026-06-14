# Technical Decisions
- **Prisma & PostgreSQL**: Chosen for rapid iteration, type safety, and robust relational querying for features like debt simplification.
- **Import Staging Pipeline**: To fulfill the requirement that the importer *never crashes*, every row of the CSV is staged in the `ImportIssue` table. Unresolved rows hold their `expenseData` as JSON, which can be interactively fixed via the frontend before finalization.
- **Debt Simplification**: The backend aggregates positive and negative balances and uses a dual-pointer greedy match to minimize transaction counts.
- **React + Tailwind**: Glassmorphic UI provides a high-end, dynamic interface.
