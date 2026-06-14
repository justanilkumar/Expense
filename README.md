# Shared Expense Management App (Splitwise Clone)

This is a production-ready shared expense management application similar to Splitwise.

## Features
- **User Authentication**: JWT-based sign up and login.
- **Groups**: Create groups, manage members, and track historical memberships.
- **Expenses**: Split expenses equally, exactly, by percentage, or by custom shares.
- **Settlements**: Record debt payments between group members.
- **Debt Simplification**: Calculates net balances and generates the minimum number of transactions using a greedy algorithm.
- **Currency Conversion**: Native support for INR and USD based on historical exchange rates.
- **Robust CSV Import**: Upload your raw expenses, detect up to 12 different anomalies (missing members, future dates, negative values, duplicate entries, etc.) and resolve them interactively before importing.

## How to Run

### 1. Database Setup
The backend uses Prisma and PostgreSQL.
Ensure you have a PostgreSQL database running and update the connection string in `backend/.env`.

### 2. Backend
```bash
cd backend
npm install
# Migrate the database schema
npm run db:migrate
# Generate Prisma client
npm run db:generate
# Start the server (runs on port 5001)
npm run dev
```

### 3. Frontend
```bash
cd frontend
npm install
# Start the React Vite development server
npm run dev
```

Visit the local frontend URL (usually `http://localhost:5173`).
