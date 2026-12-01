import { Op, literal, Sequelize } from 'sequelize';

const SEARCH_ALIASES: Record<string, string> = {
  pcm: 'paracetamol',
};

/**
 * Normalizes a raw user search query into clean tokens and resolves common aliases.
 */
export function normalizeSearchQuery(rawQuery: string): {
  fullQuery: string;
  tokens: string[];
} {
  let normalized = String(rawQuery || '')
    .trim()
    .replace(/\s+/g, ' ');

  const lower = normalized.toLowerCase();
  if (SEARCH_ALIASES[lower]) {
    normalized = SEARCH_ALIASES[lower];
  }

  const tokens = normalized
    .split(' ')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => SEARCH_ALIASES[t.toLowerCase()] || t);

  return {
    fullQuery: tokens.join(' '),
    tokens,
  };
}

/**
 * Builds the Sequelize WHERE conditions matching product name, generic name,
 * composition, brand, manufacturer, category, dosage, packSize, and HSN code.
 */
export function buildMedicineSearchWhere(tokens: string[]) {
  return tokens.map((term) => ({
    [Op.or]: [
      { name: { [Op.like]: `%${term}%` } },
      { genericName: { [Op.like]: `%${term}%` } },
      { composition: { [Op.like]: `%${term}%` } },
      { manufacturer: { [Op.like]: `%${term}%` } },
      { dosage: { [Op.like]: `%${term}%` } },
      { packSize: { [Op.like]: `%${term}%` } },
      { hsnCode: { [Op.like]: `%${term}%` } },
      { '$categoryDetail.name$': { [Op.like]: `%${term}%` } },
      { '$brand.name$': { [Op.like]: `%${term}%` } },
    ],
  }));
}

/**
 * Builds an SQL ORDER BY clause prioritizing exact name matches, name prefixes,
 * name substrings, brand/manufacturer matches, and composition/generic matches.
 */
export function buildMedicineRelevanceOrder(
  fullQuery: string,
  sequelizeInstance: Sequelize
): any[] {
  const qLower = fullQuery.trim().toLowerCase();
  if (!qLower) return [['id', 'DESC']];

  const exactLit = sequelizeInstance.escape(qLower);
  const prefixLit = sequelizeInstance.escape(`${qLower}%`);
  const containsLit = sequelizeInstance.escape(`%${qLower}%`);

  const scoreExpr = `(
    CASE
      WHEN LOWER(Medicine.name) = ${exactLit} THEN 100
      WHEN LOWER(Medicine.name) LIKE ${prefixLit} THEN 85
      WHEN LOWER(Medicine.name) LIKE ${containsLit} THEN 70
      WHEN LOWER(COALESCE(brand.name, '')) LIKE ${prefixLit} THEN 60
      WHEN LOWER(COALESCE(Medicine.manufacturer, '')) LIKE ${prefixLit} THEN 55
      WHEN LOWER(COALESCE(Medicine.genericName, '')) LIKE ${containsLit} THEN 50
      WHEN LOWER(COALESCE(Medicine.composition, '')) LIKE ${containsLit} THEN 45
      WHEN LOWER(COALESCE(brand.name, '')) LIKE ${containsLit} THEN 40
      WHEN LOWER(COALESCE(categoryDetail.name, '')) LIKE ${containsLit} THEN 30
      ELSE 10
    END
  )`;

  return [
    [literal(scoreExpr), 'DESC'],
    [literal('CASE WHEN Medicine.stock > 0 THEN 1 ELSE 0 END'), 'DESC'],
    ['name', 'ASC'],
  ];
}
