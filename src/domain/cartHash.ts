import { createHash } from "node:crypto";

export interface CartHashItem {
  dishId: string;
  quantity: number;
  unitPricePaise: number;
}

export interface CartHashPayload {
  userId: string;
  restaurantId: string;
  addressId: string;
  items: CartHashItem[];
  totalPaise: number;
  deliveryFeePaise: number;
  extraAllergens: string[];
  extraDiet: string | null;
}

/**
 * Produces a deterministic SHA-256 hash of the previewed cart state, prices,
 * address, and cart-level safety constraints. Any edit, price change, or
 * address swap invalidates earlier confirmation IDs automatically.
 */
export function computeCartHash(payload: CartHashPayload): string {
  const canonical = {
    userId: payload.userId,
    restaurantId: payload.restaurantId,
    addressId: payload.addressId,
    deliveryFeePaise: payload.deliveryFeePaise,
    totalPaise: payload.totalPaise,
    extraDiet: payload.extraDiet ?? null,
    extraAllergens: [...payload.extraAllergens].map((a) => a.toLowerCase()).sort(),
    items: [...payload.items]
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
      }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
