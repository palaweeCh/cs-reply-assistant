import type { Queryable } from "../db/pool.js";
import type { Order, OrderDetails } from "./order.types.js";

interface OrderRow {
  id: string;
  channel: Order["channel"];
  status: Order["status"];
  ordered_at: Date;
  details: OrderDetails;
}

const ORDER_COLUMNS = "id, channel, status, ordered_at, details";

function toOrder(row: OrderRow): Order {
  return { id: row.id, channel: row.channel, status: row.status, orderedAt: row.ordered_at.toISOString(), ...row.details };
}

function detailsOf(order: Order): OrderDetails {
  const { items, discounts, shipping, payment, timeline, notes } = order;
  return { items, discounts, shipping, payment, timeline, notes };
}

/** Inserts or replaces an order by id; an unchanged order is left untouched. */
export async function upsertOrder(queryable: Queryable, order: Order): Promise<void> {
  await queryable.query(
    `INSERT INTO orders (id, channel, status, ordered_at, details)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE
        SET channel = EXCLUDED.channel, status = EXCLUDED.status, ordered_at = EXCLUDED.ordered_at,
            details = EXCLUDED.details, updated_at = now()
      WHERE (orders.channel, orders.status, orders.ordered_at, orders.details)
            IS DISTINCT FROM (EXCLUDED.channel, EXCLUDED.status, EXCLUDED.ordered_at, EXCLUDED.details)`,
    [order.id, order.channel, order.status, order.orderedAt, detailsOf(order)],
  );
}

/** Removes orders no longer in the data (their order sections cascade); returns how many. */
export async function deleteOrdersNotIn(queryable: Queryable, keepIds: string[]): Promise<number> {
  const { rowCount } = await queryable.query("DELETE FROM orders WHERE NOT (id = ANY($1::text[]))", [keepIds]);
  return rowCount ?? 0;
}

export async function findOrder(queryable: Queryable, orderId: string): Promise<Order | null> {
  const { rows } = await queryable.query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders WHERE id = $1`, [orderId]);
  return rows[0] ? toOrder(rows[0]) : null;
}

/** All orders, newest first (orders_ordered_at_idx). */
export async function listOrders(queryable: Queryable): Promise<Order[]> {
  const { rows } = await queryable.query<OrderRow>(`SELECT ${ORDER_COLUMNS} FROM orders ORDER BY ordered_at DESC, id`);
  return rows.map(toOrder);
}

export async function countOrders(queryable: Queryable): Promise<number> {
  const { rows } = await queryable.query<{ count: number }>("SELECT COUNT(*) AS count FROM orders");
  return rows[0]?.count ?? 0;
}
