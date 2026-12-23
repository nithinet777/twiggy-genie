import { getEtaMinutesPerKm } from "./config";

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

/**
 * ETA = prep_minutes + ceil(haversine_km * ETA_MINUTES_PER_KM).
 * Default ETA_MINUTES_PER_KM = 2.5 (~24 km/h average Indian urban traffic).
 */
export function calculateEtaMinutes(params: {
  prepMinutes: number;
  restaurantLat: number;
  restaurantLng: number;
  userLat: number;
  userLng: number;
  minutesPerKm?: number;
}): { etaMinutes: number; distanceKm: number; travelMinutes: number } {
  const minutesPerKm = params.minutesPerKm ?? getEtaMinutesPerKm();
  const distanceKm = haversineDistanceKm(
    params.restaurantLat,
    params.restaurantLng,
    params.userLat,
    params.userLng
  );
  const travelMinutes = Math.ceil(distanceKm * minutesPerKm);
  const etaMinutes = Math.max(1, Math.ceil(params.prepMinutes) + travelMinutes);
  return {
    etaMinutes,
    distanceKm: Number(distanceKm.toFixed(2)),
    travelMinutes,
  };
}
