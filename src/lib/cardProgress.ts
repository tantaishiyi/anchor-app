// 熟悉度以本人评分为准；推送次数和box高低不等于掌握。
export type FamiliarityFilter = 'all' | 'new' | 'again' | 'hard' | 'good';
export type CardShelf = 'active' | 'mastered' | 'archived';
type RatedCard = { last_rating?: string | null; category: string; familiarity?: number };
export const ACTIVE_CARD_SQL = "category NOT LIKE 'archived:%' AND COALESCE(last_rating,'') NOT IN ('easy','know')";
export const WEAK_CARD_SQL = "last_rating IN ('again','no','hard','fuzzy')";
export const REVIEW_CARD_SQL = "last_rating IN ('again','no','hard','fuzzy','good')";
export const isMastered = (r: RatedCard) => r.last_rating === 'easy' || r.last_rating === 'know';
export function cardShelf(r: RatedCard): CardShelf {
  return isMastered(r) ? 'mastered' : r.category.startsWith('archived:') ? 'archived' : 'active';
}
export function familiarityOf(r: RatedCard): Exclude<FamiliarityFilter, 'all'> | 'mastered' {
  if (isMastered(r)) return 'mastered';
  if (r.last_rating === 'again' || r.last_rating === 'no') return 'again';
  if (r.last_rating === 'hard' || r.last_rating === 'fuzzy') return 'hard';
  if (r.last_rating === 'good') return 'good';
  return 'new';
}
export const FAMILIARITY = {
  new: { t: '未筛过', c: '#b9b19c', rank: 2 },
  again: { t: '不认识', c: '#e2625a', rank: 0 },
  hard: { t: '模糊', c: '#e09a2d', rank: 1 },
  good: { t: '能想起', c: '#8aa83a', rank: 3 },
  mastered: { t: '已掌握', c: '#4ea83f', rank: 4 },
};
export const fam = (r: RatedCard) => FAMILIARITY[familiarityOf(r)];
export const rank = (r: RatedCard) => fam(r).rank;
