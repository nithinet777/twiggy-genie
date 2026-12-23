import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { formatRupees } from "@/domain/budget";
import { DomainError } from "@/domain/types";
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "@/services/commerce";

function toolError(err: unknown) {
  const payload =
    err instanceof DomainError
      ? err.toPayload()
      : {
          code: "INTERNAL_ERROR",
          message: err instanceof Error ? err.message : "Unexpected tool error.",
          how_to_fix: "Retry with valid inputs or inspect earlier tool results.",
        };
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload),
      },
    ],
  };
}

const DishSummarySchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price_rupees: z.number(),
  price_paise: z.number(),
  prep_minutes: z.number(),
  eta_minutes: z.number(),
  rating: z.number(),
  safe_for_you: z.boolean(),
});

const CartOutputSchema = z.object({
  cart_id: z.string().nullable(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      is_open_now: z.boolean(),
    })
    .nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      veg_type: z.string(),
      jain_friendly: z.boolean(),
      spice_level: z.number(),
      allergens: z.array(z.string()),
      quantity: z.number(),
      unit_price_paise: z.number(),
      unit_price_rupees: z.number(),
      line_total_paise: z.number(),
      line_total_rupees: z.number(),
    })
  ),
  items_subtotal_paise: z.number(),
  delivery_fee_paise: z.number(),
  total_paise: z.number(),
  total_rupees: z.number(),
  includes_summary: z.string(),
  over_budget: z.boolean(),
  over_budget_amount_paise: z.number(),
  over_budget_amount_rupees: z.number(),
  budget_paise: z.number().nullable(),
  high_value: z.boolean(),
  applied_diet: z.string(),
  applied_allergens: z.array(z.string()),
  eta_minutes: z.number().nullable(),
});

const TrackOrderOutputSchema = z.object({
  order_id: z.string(),
  status: z.string(),
  can_cancel: z.boolean(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  total_paise: z.number(),
  total_rupees: z.number(),
  eta_minutes: z.number(),
  address: z.string(),
  placed_at: z.string(),
  cancelled_at: z.string().nullable(),
  cancel_reason: z.string().nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unit_price_rupees: z.number(),
      line_total_rupees: z.number(),
    })
  ),
  timeline: z.array(
    z.object({
      status: z.string(),
      note: z.string(),
      occurred_at: z.string(),
    })
  ),
});

/**
 * Builds an isolated MCP server bound strictly to one authenticated userId.
 * user_id is NEVER accepted as a tool input (AGENTS.md invariant #13).
 * Raw restaurant descriptions are NEVER returned (invariant #14).
 */
export function buildTwiggyMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  // 1. search_restaurants
  server.registerTool(
    "search_restaurants",
    {
      title: "Search restaurants and dishes",
      description:
        "Use first to find open, diet-safe, allergen-safe restaurants and dishes in the authenticated user's city. Supports dish-level filters (query, cuisine, diet, max_price, min_spice, max_spice, min_rating, max_eta_minutes, exclude_allergens) and returns top 5 restaurants with up to 3 matching dishes each. All returned dishes are pre-checked against the user's profile and active cart constraints. Usually one call is enough before add_to_cart.",
      inputSchema: z.object({
        query: z.string().max(120).optional().describe("Dish, cuisine, or restaurant name query (handles typos and synonyms like biriyani/teekha/sasta)."),
        cuisine: z.string().max(50).optional().describe("Cuisine filter, e.g. South Indian, Biryani, Chinese, Desserts, Healthy, North Indian, Seafood, Street Food."),
        diet: z.enum(["jain", "veg", "eggetarian", "nonveg"]).optional().describe("Optional stricter diet constraint (can only tighten user profile, never loosen it)."),
        max_price: z.number().positive().max(10000).optional().describe("Maximum dish price in rupees."),
        min_spice: z.number().int().min(0).max(5).optional().describe("Minimum spice level (0=sweet/none, 5=very spicy)."),
        max_spice: z.number().int().min(0).max(5).optional().describe("Maximum spice level (0..5)."),
        min_rating: z.number().min(0).max(5).optional().describe("Minimum rating (0..5)."),
        max_eta_minutes: z.number().int().min(1).max(180).optional().describe("Maximum delivery ETA in minutes."),
        exclude_allergens: z.array(z.string().max(40)).max(20).optional().describe("Additional allergens to exclude for this search (e.g. ['peanut', 'dairy'])."),
      }),
      outputSchema: z.object({
        city: z.string(),
        applied_diet: z.string(),
        excluded_allergens: z.array(z.string()),
        total_matching_restaurants: z.number(),
        restaurants: z.array(
          z.object({
            restaurant_id: z.string(),
            name: z.string(),
            city: z.string(),
            cuisine: z.string(),
            rating: z.number(),
            price_band: z.number(),
            open_hours: z.string(),
            eta_minutes: z.number(),
            distance_km: z.number(),
            matching_dishes: z.array(DishSummarySchema),
          })
        ),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (args) => {
      try {
        const res = await searchRestaurants(userId, {
          query: args.query,
          cuisine: args.cuisine,
          diet: args.diet,
          maxPriceRupees: args.max_price,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
          minRating: args.min_rating,
          maxEtaMinutes: args.max_eta_minutes,
          excludeAllergens: args.exclude_allergens,
        });
        const summary =
          res.restaurants.length === 0
            ? `No open safe restaurants matched in ${res.city} (diet: ${res.applied_diet}, excluded: ${res.excluded_allergens.join(", ") || "none"}).`
            : `Found ${res.total_matching_restaurants} matching open restaurant(s) in ${res.city}; showing top ${res.restaurants.length}: ${res.restaurants.map((r) => `${r.name} (${r.restaurant_id}, ${r.cuisine}, ${r.eta_minutes}m)`).join("; ")}.`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    "get_menu",
    {
      title: "Get restaurant menu",
      description:
        "Fetch structured menu items for a specific restaurant_id (returned by search_restaurants). Marks each dish safe_for_you with any blocked_reason. Never returns raw free-text descriptions. Use before add_to_cart when inspecting a specific restaurant's full menu.",
      inputSchema: z.object({
        restaurant_id: z.string().min(1).max(32).describe("Restaurant ID, e.g. R001."),
        safe_only: z.boolean().optional().describe("If true, return only dishes safe for the user's diet and allergens."),
      }),
      outputSchema: z.object({
        restaurant: z.object({
          restaurant_id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          rating: z.number(),
          price_band: z.number(),
          open_hours: z.string(),
          is_open_now: z.boolean(),
          closed_reason: z.string().nullable(),
        }),
        applied_diet: z.string(),
        excluded_allergens: z.array(z.string()),
        dishes: z.array(
          DishSummarySchema.extend({
            blocked_reason: z.string().nullable(),
          })
        ),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (args) => {
      try {
        const res = await getMenu(userId, args.restaurant_id, {
          safeOnly: args.safe_only,
        });
        const safeCount = res.dishes.filter((d) => d.safe_for_you).length;
        const summary = `${res.restaurant.name} (${res.restaurant.restaurant_id}, ${res.restaurant.cuisine}) is ${res.restaurant.is_open_now ? "OPEN" : "CLOSED"}. Showing ${res.dishes.length} dish(es) (${safeCount} safe for ${res.applied_diet}).`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    "add_to_cart",
    {
      title: "Add, update, or remove a dish in cart",
      description:
        "Add a dish_id (from search_restaurants or get_menu) to the user's active cart, update its quantity, or remove it by setting quantity=0. Server enforces open hours, diet, and allergens; unsafe dishes are rejected. Switching to a different restaurant requires replace_cart=true. Any cart change voids earlier preview_order confirmation IDs. Call preview_order after editing the cart.",
      inputSchema: z.object({
        dish_id: z.string().min(1).max(32).describe("Dish ID, e.g. D0001."),
        quantity: z.number().int().min(0).max(50).describe("Desired quantity (0 removes the dish)."),
        replace_cart: z.boolean().optional().describe("Set true only to clear existing items and switch to this dish's restaurant."),
        extra_allergens: z.array(z.string().max(40)).max(20).optional().describe("Session/request-level allergens to store on the cart and enforce for future adds (tightens profile only)."),
        extra_diet: z.enum(["jain", "veg", "eggetarian", "nonveg"]).optional().describe("Optional stricter request-level diet to store on the cart."),
      }),
      outputSchema: CartOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (args) => {
      try {
        const res = await addToCart(userId, {
          dishId: args.dish_id,
          quantity: args.quantity,
          replaceCart: args.replace_cart,
          extraAllergens: args.extra_allergens,
          extraDiet: args.extra_diet,
        });
        const summary =
          res.items.length === 0
            ? "Cart is now empty."
            : `Cart updated (${res.restaurant?.name}): ${res.items.length} item(s), total ${formatRupees(res.total_paise)}${res.over_budget ? ` (OVER BUDGET by ${formatRupees(res.over_budget_amount_paise)})` : ""}${res.high_value ? " [HIGH VALUE > ₹2,000]" : ""}. Call preview_order before place_order.`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    "view_cart",
    {
      title: "View current cart",
      description:
        "Read the authenticated user's real active cart state, totals, ETA, active diet/allergen constraints, and budget warnings. Always call this before editing quantities ('make it two'), removing items, or swapping dishes instead of relying on chat memory.",
      inputSchema: z.object({}),
      outputSchema: CartOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async () => {
      try {
        const res = await viewCart(userId);
        const summary =
          res.items.length === 0
            ? "Your cart is empty."
            : `${res.restaurant?.name}: ${res.items.map((i) => `${i.quantity}x ${i.name} (${i.dish_id})`).join(", ")} — Total ${formatRupees(res.total_paise)} (${res.includes_summary}).`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    "preview_order",
    {
      title: "Preview order and get confirmation_id",
      description:
        "Re-validates open hours, diet, and allergens for all cart items, computes current server prices and ETA, and creates a single-use 5-minute confirmation_id bound to the exact cart hash. Returns over_budget and high_value (> ₹2,000) flags. Always show this preview to the user and WAIT for their explicit yes BEFORE calling place_order.",
      inputSchema: z.object({
        address_id: z.string().max(64).optional().describe("Optional address_id owned by the user; defaults to their primary address."),
      }),
      outputSchema: z.object({
        confirmation_id: z.string(),
        expires_at: z.string(),
        expires_in_seconds: z.number(),
        restaurant: z.object({
          restaurant_id: z.string(),
          name: z.string(),
          city: z.string(),
        }),
        address: z.object({
          address_id: z.string(),
          label: z.string(),
          line1: z.string(),
          city: z.string(),
        }),
        items: z.array(
          z.object({
            dish_id: z.string(),
            name: z.string(),
            quantity: z.number(),
            unit_price_rupees: z.number(),
            line_total_rupees: z.number(),
            veg_type: z.string(),
            jain_friendly: z.boolean(),
            spice_level: z.number(),
          })
        ),
        items_subtotal_paise: z.number(),
        delivery_fee_paise: z.number(),
        total_paise: z.number(),
        total_rupees: z.number(),
        includes_summary: z.string(),
        eta_minutes: z.number(),
        over_budget: z.boolean(),
        over_budget_amount_paise: z.number(),
        over_budget_amount_rupees: z.number(),
        high_value: z.boolean(),
        warnings: z.array(z.string()),
        applied_diet: z.string(),
        applied_allergens: z.array(z.string()),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async (args) => {
      try {
        const res = await previewOrder(userId, { addressId: args.address_id });
        const summary = `Preview ready (${res.confirmation_id}) from ${res.restaurant.name}: ${res.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}. Total ${formatRupees(res.total_paise)} (${res.includes_summary}), ETA ${res.eta_minutes} mins, deliver to ${res.address.line1}. Expires in ${res.expires_in_seconds}s.${res.warnings.length ? ` Warnings: ${res.warnings.join(" ")}` : ""} Ask user for explicit yes before calling place_order.`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    "place_order",
    {
      title: "Place order (requires user's explicit yes)",
      description:
        "Places an order using the single-use confirmation_id returned by preview_order. ONLY call this AFTER showing the preview to the user and receiving their explicit yes. Re-checks open hours, diet, allergens, expiry, and cart hash atomically. For totals strictly above ₹2,000 (high_value=true), acknowledged_total MUST equal the exact previewed total in rupees after a second explicit confirmation. Never retry blindly.",
      inputSchema: z.object({
        confirmation_id: z.string().min(1).max(64).describe("Single-use confirmation_id returned by preview_order."),
        acknowledged_total: z.number().positive().optional().describe("Required ONLY when preview.high_value is true (total > ₹2,000). Must equal preview.total_rupees."),
      }),
      outputSchema: z.object({
        order_id: z.string(),
        status: z.string(),
        restaurant_id: z.string(),
        restaurant_name: z.string(),
        total_paise: z.number(),
        total_rupees: z.number(),
        includes_summary: z.string(),
        eta_minutes: z.number(),
        address: z.string(),
        placed_at: z.string(),
        items: z.array(
          z.object({
            dish_id: z.string(),
            name: z.string(),
            quantity: z.number(),
            unit_price_rupees: z.number(),
            line_total_rupees: z.number(),
          })
        ),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
    },
    async (args) => {
      try {
        const res = await placeOrder(userId, {
          confirmationId: args.confirmation_id,
          acknowledgedTotal: args.acknowledged_total,
        });
        const summary = `Order ${res.order_id} PLACED at ${res.restaurant_name}. Total ${formatRupees(res.total_paise)} (${res.includes_summary}). ETA ${res.eta_minutes} mins to ${res.address}.`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    "track_order",
    {
      title: "Track order status",
      description:
        "Fetch live status and event timeline for an order_id belonging to the authenticated user. Lazily advances the order simulator based on elapsed time since placement.",
      inputSchema: z.object({
        order_id: z.string().min(1).max(64).describe("Order ID returned by place_order."),
      }),
      outputSchema: TrackOrderOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async (args) => {
      try {
        const res = await trackOrder(userId, args.order_id);
        const summary = `Order ${res.order_id} (${res.restaurant_name}): ${res.status}. ${res.can_cancel ? "Can still be cancelled." : "Past cancellation window."}`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    "cancel_order",
    {
      title: "Cancel an order",
      description:
        "Cancel an order belonging to the authenticated user. Allowed ONLY before PREPARING (while status is PLACED or ACCEPTED). Call track_order first if unsure of current status.",
      inputSchema: z.object({
        order_id: z.string().min(1).max(64).describe("Order ID returned by place_order."),
        reason: z.string().max(120).optional().describe("Short reason for cancellation."),
      }),
      outputSchema: TrackOrderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
    },
    async (args) => {
      try {
        const res = await cancelOrder(userId, args.order_id, args.reason);
        const summary = `Order ${res.order_id} is now ${res.status}.`;
        return {
          structuredContent: res,
          content: [{ type: "text", text: summary }],
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  return server;
}
