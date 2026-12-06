import { Hono } from "hono";
import { handle } from "hono/cloudflare-pages";
import busRoutesData from "../backend/scraped_data/bus_routes.json";
import type { BusRoute } from "../backend/src/types/bus_route";
import { filterRoutes } from "../backend/utils/filterRoutes";
import { askruleBased } from "../backend/src/chat";

const bus_routes = busRoutesData as BusRoute[];
const app = new Hono();

app.get("/api/routes", (c) => {
  const result = filterRoutes(c.req.query(), bus_routes);
  return c.json({ count: result.length, routes: result });
});

app.get("/api/destinations", (c) => {
  return c.json([...new Set(bus_routes.map((r) => r.destination))]);
});

app.get("/api/carriers", (c) => {
  const to = c.req.query("to") ?? "";
  const filtered = to ? bus_routes.filter((r) => r.destination.toLowerCase().includes(to.toLowerCase())) : bus_routes;
  return c.json([...new Set(filtered.map((r) => r.carrier))].sort());
});

app.post("/chat/ask", async (c) => {
  const { question, context } = await c.req.json();
  if (!question) return c.json({ error: "Нема прашање :/" }, 400);
  return c.json(askruleBased(question, context));
});

export const onRequest = handle(app);