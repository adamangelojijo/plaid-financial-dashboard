# Open-Source Financial Dashboard

A full-stack Node.js, Express, and PostgreSQL dashboard integrating with the Plaid API to fetch real-time financial data. Features include net worth calculation, spending trend charts, dynamic budget tracking, and investment portfolio ROI.

## Features
* **Plaid Integration:** Secure token exchange flow utilizing the Plaid Link SDK.
* **Single Page Application:** Tab-based UI natively handled by Vanilla JS and Tailwind CSS.
* **Data Visualization:** Built-in Line and Waterfall charts mapping transaction data using Chart.js.
* **Budgeting Engine:** Full CRUD interface connected to PostgreSQL to track customized spending categories.

## Prerequisites
* Node.js (v16+)
* PostgreSQL
* A free [Plaid Developer Account](https://plaid.com/)

## Installation & Setup

1. **Clone the repository and install dependencies:**
   ```bash
   git clone <your-repo-url>
   cd plaid-dashboard
   npm install express cors dotenv pg plaid
2. **Set up PostgreSQL**
    Create a database and run the following commands to structure the tables:

    CREATE TABLE plaid_items (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    access_token VARCHAR(255) NOT NULL,
    item_id VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_budgets (
    id SERIAL PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    category VARCHAR(100) NOT NULL,
    monthly_limit DECIMAL(10, 2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, category)
);
3. **Configure Environment Variables**
    Rename .env.example to .env and provide your database credentials alongside your Plaid Sandbox keys.

4. **Run the application**
    node server.js

⚠️ Important Note for Production
This application is pre-configured to use the Plaid Sandbox Environment (logging in with user_good and pass_good).
Additionally, the server.js file utilizes a hardcoded CURRENT_USER_ID dummy variable for simplicity. Before deploying to production, you must update the Plaid Environment to production and integrate a proper authentication middleware (e.g., JWT) to dynamically inject the logged-in user's ID into the API calls.