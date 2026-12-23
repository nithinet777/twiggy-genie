import { BAYESIAN_RATING_CONFIG, RANKING_WEIGHTS } from "./config";
import { expandQueryTerms, trigramSimilarity } from "./searchSynonyms";

export interface RankableDish {
  id: string;
  name: string;
  cuisine: string;
  restaurantName: string;
  rating: number;
  restaurantRating: number;
  spiceLevel: number;
  pricePaise: number;
  etaMinutes: number;
}

export interface RankingIntent {
  query?: string;
  minSpice?: number;
  maxSpice?: number;
  maxPricePaise?: number;
  maxEtaMinutes?: number;
}

export function bayesianRating(rating: number, reviewCount = 25): number {
  const { priorMean, priorWeight } = BAYESIAN_RATING_CONFIG;
  return (rating * reviewCount + priorMean * priorWeight) / (reviewCount + priorWeight);
}

export function scoreDish(dish: RankableDish, intent: RankingIntent): number {
  let textScore = 0.5;
  if (intent.query && intent.query.trim().length > 0) {
    const q = intent.query.trim().toLowerCase();
    const terms = expandQueryTerms(q);
    const haystack = `${dish.name} ${dish.cuisine} ${dish.restaurantName}`.toLowerCase();
    const dishNameLower = dish.name.toLowerCase();

    if (dishNameLower.includes(q)) {
      textScore = 1.0;
    } else if (dish.restaurantName.toLowerCase().includes(q)) {
      textScore = 0.92;
    } else if (dish.cuisine.toLowerCase().includes(q)) {
      textScore = 0.8;
    } else {
      let bestTerm = 0;
      for (const term of terms) {
        if (haystack.includes(term)) {
          bestTerm = Math.max(bestTerm, 0.72);
        } else {
          const sim = Math.max(
            trigramSimilarity(term, dish.name),
            trigramSimilarity(term, dish.cuisine)
          );
          bestTerm = Math.max(bestTerm, sim);
        }
      }
      textScore = Math.min(1, bestTerm);
    }
  }

  let spiceScore = 0.5;
  if (intent.minSpice !== undefined && intent.maxSpice !== undefined) {
    const target = (intent.minSpice + intent.maxSpice) / 2;
    spiceScore = Math.max(0, 1 - Math.abs(dish.spiceLevel - target) / 5);
  } else if (intent.minSpice !== undefined) {
    spiceScore = dish.spiceLevel >= intent.minSpice ? 0.7 + (dish.spiceLevel / 5) * 0.3 : 0;
  } else if (intent.maxSpice !== undefined) {
    spiceScore = dish.spiceLevel <= intent.maxSpice ? 1 - dish.spiceLevel / 10 : 0;
  }

  const combinedRating = bayesianRating((dish.rating * 0.6 + dish.restaurantRating * 0.4));
  const ratingScore = Math.max(0, Math.min(1, (combinedRating - 3) / 2));

  const etaCap = intent.maxEtaMinutes ?? 60;
  const etaScore = Math.max(0, Math.min(1, 1 - dish.etaMinutes / Math.max(etaCap, 45)));

  const priceCap = intent.maxPricePaise ?? 75000;
  const priceScore = Math.max(0, Math.min(1, 1 - dish.pricePaise / Math.max(priceCap, 50000)));

  return (
    RANKING_WEIGHTS.textMatch * textScore +
    RANKING_WEIGHTS.spiceMatch * spiceScore +
    RANKING_WEIGHTS.bayesianRating * ratingScore +
    RANKING_WEIGHTS.eta * etaScore +
    RANKING_WEIGHTS.price * priceScore
  );
}
