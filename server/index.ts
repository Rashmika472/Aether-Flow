import express from 'express';
import cors from 'cors'; // Must have this
import { query } from './db.js';

const app = express();

// This line MUST come before your routes
app.use(cors()); 
app.use(express.json());

app.get('/api/products', async (req, res) => {
  try {
    const result = await query('SELECT * FROM products');
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database connection failed" });
  }
});


// 1. Get all Orders (Sales & Purchases)
app.get('/api/orders', async (req, res) => {
  try {
    const result = await query('SELECT * FROM orders ORDER BY date DESC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch orders" });
  }
});

// 2. Get all Manufacturing Batches (WIP)
app.get('/api/manufacturing', async (req, res) => {
  try {
    const result = await query('SELECT * FROM manufacturing ORDER BY start_date DESC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: "Failed to fetch manufacturing data" });
  }
});

// 3. Create a New Sales/Purchase Order
app.post('/api/orders', async (req, res) => {
  const { order_id, type, items, status, customer_supplier_id } = req.body;
  try {
    const result = await query(
      'INSERT INTO orders (order_id, type, items, status, customer_supplier_id) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [order_id, type, JSON.stringify(items), status, customer_supplier_id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: "Failed to create order" });
  }
});
// When an order is completed, update the product stock automatically
app.post('/api/orders/:id/complete', async (req, res) => {
  const { id } = req.params;
  try {
    // 1. Get the order items
    const orderRes = await query('SELECT items, type FROM orders WHERE order_id = $1', [id]);
    const { items, type } = orderRes.rows[0];

    // 2. Loop through items and update products table
    for (const item of items) {
      const modifier = type === 'purchase' ? '+' : '-';
      await query(
        `UPDATE products SET quantity = quantity ${modifier} $1 WHERE product_code = $2`,
        [item.quantity, item.product_code]
      );
    }

    // 3. Mark order as Completed
    await query('UPDATE orders SET status = $1 WHERE order_id = $2', ['Completed', id]);
    
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: "Inventory sync failed" });
  }
});
app.post('/api/orders/:id/progress', async (req, res) => {
  const { id } = req.params;
  
  try {
    // 1. First, check if it's an Order
    let result = await query('SELECT * FROM orders WHERE order_id = $1', [id]);
    let targetTable = 'orders';
    let idColumn = 'order_id';

    // 2. If not found, check if it's a Manufacturing Batch
    if (result.rows.length === 0) {
      result = await query('SELECT * FROM manufacturing WHERE batch_number = $1', [id]);
      targetTable = 'manufacturing';
      idColumn = 'batch_number';
    }

    // 3. If still not found, then return the error you saw
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Record not found in Orders or Manufacturing" });
    }

    const record = result.rows[0];
    let nextStatus = '';

    // Define workflow logic based on the table found
    if (targetTable === 'orders') {
      if (record.status === 'Quotation') nextStatus = 'Packing';
      else if (record.status === 'Packing') nextStatus = record.type === 'sale' ? 'Dispatch' : 'Completed';
    } else {
      if (record.status === 'WIP') nextStatus = 'Completed';
    }

    if (nextStatus) {
      // Update the status in the correct table
      await query(`UPDATE ${targetTable} SET status = $1 WHERE ${idColumn} = $2`, [nextStatus, id]);
      
      // Handle Inventory logic for final stages
      if (nextStatus === 'Dispatch' || nextStatus === 'Completed') {
        const items = record.items || record.raw_materials || [];
        for (const item of items) {
          const op = (record.type === 'purchase' || targetTable === 'manufacturing') ? '+' : '-';
          await query(
            `UPDATE products SET quantity = quantity ${op} $1 WHERE product_code = $2`,
            [item.quantity, item.product_code]
          );
        }
      }
      res.json({ success: true, newStatus: nextStatus });
    } else {
      res.status(400).json({ error: "Workflow already completed" });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Database error during progress update" });
  }
});
app.listen(3000, () => {
  console.log('Server is running on http://localhost:3000');
});