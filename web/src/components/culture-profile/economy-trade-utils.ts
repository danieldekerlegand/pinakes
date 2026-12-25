export interface TradeGood {
  id: string;
  name: string;
  category: string;
  originRegion: string;
  originCoordinates: { lat: number; lng: number };
  tradeRoutes: string[];
  timePeriod: string;
  economicSignificance: string;
  associatedLanguages: string[];
}

export interface TradeRoute {
  id: string;
  name: string;
  routeType: string;
  waypoints: Record<string, unknown>;
  startDate: string;
  endDate: string;
  tradedGoods: string[];
  keyCities: string[];
  controllingPowers: string[];
  associatedLanguages: string[];
  description: string;
  economicImpact: string;
}

export const CATEGORY_COLORS: Record<string, string> = {
  spice: "bg-amber-100 text-amber-800",
  textile: "bg-purple-100 text-purple-800",
  metal: "bg-muted text-foreground",
  gemstone: "bg-blue-100 text-blue-800",
  luxury: "bg-rose-100 text-rose-800",
  grain: "bg-green-100 text-green-800",
  animal: "bg-lime-100 text-lime-800",
  food: "bg-emerald-100 text-emerald-800",
  material: "bg-cyan-100 text-cyan-800",
  dye: "bg-red-100 text-red-800",
  incense: "bg-fuchsia-100 text-fuchsia-800",
  ceramic: "bg-orange-100 text-orange-800",
  medicine: "bg-teal-100 text-teal-800",
  wood: "bg-yellow-100 text-yellow-800",
};

export const ROUTE_TYPE_COLORS: Record<string, string> = {
  land: "bg-amber-100 text-amber-800",
  maritime: "bg-blue-100 text-blue-800",
  river: "bg-cyan-100 text-cyan-800",
};

export function filterTradeGoodsByLanguages(goods: TradeGood[], languageIds: string[]): TradeGood[] {
  if (!languageIds.length) return goods;
  return goods.filter((g) =>
    g.associatedLanguages.some((lang) => languageIds.includes(lang))
  );
}

export function filterTradeRoutesByLanguages(routes: TradeRoute[], languageIds: string[]): TradeRoute[] {
  if (!languageIds.length) return routes;
  return routes.filter((r) =>
    r.associatedLanguages.some((lang) => languageIds.includes(lang))
  );
}

export function getUniqueCategories(goods: TradeGood[]): string[] {
  return Array.from(new Set(goods.map((g) => g.category))).sort();
}

export function getUniqueRouteTypes(routes: TradeRoute[]): string[] {
  return Array.from(new Set(routes.map((r) => r.routeType))).sort();
}

export function formatTradeYear(dateStr: string): string {
  const num = parseInt(dateStr, 10);
  if (isNaN(num)) return dateStr;
  if (num < 0) return `${Math.abs(num)} BCE`;
  return `${num} CE`;
}
