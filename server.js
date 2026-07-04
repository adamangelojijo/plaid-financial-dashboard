// 1. IMPORT OUR PACKAGES
const express = require('express');
const cors = require('cors');
require('dotenv').config();
const { Pool } = require('pg');
const { Configuration, PlaidApi, PlaidEnvironments } = require('plaid');
const path = require('path');

// 2. INITIALIZE EXPRESS APP
const app = express();
app.use(cors());
app.use(express.json());

// Serve the frontend statically from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// 3. SET UP DATABASE CONNECTION
// Optimized for both local development and cloud deployment (Render, Heroku, etc.)
const db = new Pool({
  connectionString: process.env.DATABASE_URL || `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT}/${process.env.PGDATABASE}`,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

db.connect((err) => {
  if (err) console.error('❌ Database connection error', err.stack);
  else console.log('✅ Connected to PostgreSQL Database');
});

// 4. SET UP PLAID CLIENT
const plaidConfig = new Configuration({
  basePath: PlaidEnvironments[process.env.PLAID_ENV || 'sandbox'],
  baseOptions: {
    headers: {
      'PLAID-CLIENT-ID': process.env.PLAID_CLIENT_ID,
      'PLAID-SECRET': process.env.PLAID_SECRET,
    },
  },
});
const plaidClient = new PlaidApi(plaidConfig);

// ⚠️ OPEN SOURCE SECURITY WARNING ⚠️
// For this template, we hardcode a dummy user ID.
// In a real production app, you MUST replace this with the ID of the authenticated user
// (e.g., extracted from a JWT token or session cookie) before connecting real banking data!
const CURRENT_USER_ID = 'user_good_123';

// ---------------------------------------------------------
// 5. DEFINE OUR ROUTES (API ENDPOINTS)
// ---------------------------------------------------------

/**
 * STEP 1: Create Link Token (Includes transactions & investments)
 */
app.post('/api/create_link_token', async (req, res) => {
  try {
    const request = {
      user: { client_user_id: CURRENT_USER_ID },
      client_name: 'My Financial Dashboard',
      products: ['transactions', 'investments'], 
      country_codes: ['US'],
      language: 'en',
    };
    const response = await plaidClient.linkTokenCreate(request);
    res.json(response.data);
  } catch (error) {
    console.error('Error creating link token:', error.response?.data || error);
    res.status(500).send('Failed to create link token');
  }
});

async function getAccessTokenForUser(userId) {
  const result = await db.query('SELECT access_token FROM plaid_items WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [userId]);
  return result.rows.length > 0 ? result.rows[0].access_token : null;
}

/**
 * STEP 3: Exchange Public Token & SAVE TO DATABASE
 */
app.post('/api/set_access_token', async (req, res) => {
  try {
    const publicToken = req.body.public_token;
    const exchangeResponse = await plaidClient.itemPublicTokenExchange({
      public_token: publicToken,
    });
    
    const accessToken = exchangeResponse.data.access_token;
    const itemId = exchangeResponse.data.item_id;

    const query = `
      INSERT INTO plaid_items (user_id, access_token, item_id)
      VALUES ($1, $2, $3)
      ON CONFLICT (item_id) DO NOTHING;
    `;
    await db.query(query, [CURRENT_USER_ID, accessToken, itemId]);

    console.log('✅ Access Token safely stored in database!');
    res.json({ success: true, message: 'Access token exchanged and saved' });
  } catch (error) {
    console.error('Error exchanging token:', error.response?.data || error);
    res.status(500).send('Failed to exchange token');
  }
});

/**
 * STEP 4: Fetch Account Balances
 */
app.get('/api/accounts', async (req, res) => {
  try {
    const accessToken = await getAccessTokenForUser(CURRENT_USER_ID);
    if (!accessToken) return res.status(400).json({ error: 'No access token found.' });

    const response = await plaidClient.accountsGet({ access_token: accessToken });
    res.json(response.data.accounts);
  } catch (error) {
    console.error('Error fetching accounts:', error.response?.data || error);
    res.status(500).send('Failed to fetch accounts');
  }
});

/**
 * STEP 5: Fetch Transactions
 */
app.get('/api/transactions', async (req, res) => {
  try {
    const accessToken = await getAccessTokenForUser(CURRENT_USER_ID);
    if (!accessToken) return res.status(400).json({ error: 'No access token found.' });

    const response = await plaidClient.transactionsSync({
      access_token: accessToken,
      cursor: null,
      options: { include_personal_finance_category: true }
    });
    res.json(response.data.added);
  } catch (error) {
    console.error('Error fetching transactions:', error.response?.data || error);
    res.status(500).send('Failed to fetch transactions');
  }
});

/**
 * STEP 6: Fetch Budgets from PostgreSQL
 */
app.get('/api/budgets', async (req, res) => {
  try {
    const result = await db.query('SELECT category, monthly_limit FROM user_budgets WHERE user_id = $1 ORDER BY category ASC', [CURRENT_USER_ID]);
    res.json(result.rows);
  } catch (error) {
    console.error('Error fetching budgets:', error);
    res.status(500).send('Failed to fetch budgets');
  }
});

/**
 * STEP 7: Add or Edit a Budget (UPSERT)
 */
app.post('/api/budgets', async (req, res) => {
  try {
    const { category, monthly_limit } = req.body;
    
    if (!category || !monthly_limit) {
      return res.status(400).json({ error: 'Category and limit are required' });
    }

    const query = `
      INSERT INTO user_budgets (user_id, category, monthly_limit)
      VALUES ($1, $2, $3)
      ON CONFLICT (user_id, category) 
      DO UPDATE SET monthly_limit = EXCLUDED.monthly_limit;
    `;
    
    await db.query(query, [CURRENT_USER_ID, category, monthly_limit]);
    
    console.log(`✅ Budget for ${category} updated to $${monthly_limit}`);
    res.json({ success: true, message: 'Budget saved successfully' });
  } catch (error) {
    console.error('Error saving budget:', error);
    res.status(500).send('Failed to save budget');
  }
});

/**
 * STEP 8: Delete a Budget
 */
app.delete('/api/budgets/:category', async (req, res) => {
  try {
    const category = req.params.category;
    await db.query('DELETE FROM user_budgets WHERE user_id = $1 AND category = $2', [CURRENT_USER_ID, category]);
    console.log(`🗑️ Budget for ${category} deleted.`);
    res.json({ success: true, message: 'Budget deleted successfully' });
  } catch (error) {
    console.error('Error deleting budget:', error);
    res.status(500).send('Failed to delete budget');
  }
});

/**
 * STEP 9: Fetch Investment Holdings
 */
app.get('/api/investments', async (req, res) => {
  try {
    const accessToken = await getAccessTokenForUser(CURRENT_USER_ID);
    if (!accessToken) return res.status(400).json({ error: 'No access token found.' });

    const response = await plaidClient.investmentsHoldingsGet({ access_token: accessToken });
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching investments:', error.response?.data || error);
    res.status(500).send('Failed to fetch investments');
  }
});

// 6. START THE SERVER
const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
});