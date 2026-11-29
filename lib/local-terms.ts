// How local shoppers actually search for clothes: in Gujarati script ("કપડાની દુકાન", "ચણિયાચોળી") and in Gujarati
// typed with English letters, with everyday spellings ("kapda ni dukan", "chaniya chori", "seravani", "lengha").
// Used only in Google-facing titles, descriptions and structured data — never shown on the site or app.
// Longer phrases first, so "lehenga choli" wins over "lehenga".
const TERMS: [en: string, gu: string, gujlish: string[]][] = [
  ["chaniya choli", "ચણિયાચોળી", ["chaniya choli", "chaniya chori", "chaniyacholi", "chania choli", "chaniya cholli", "ghagra choli"]],
  ["lehenga choli", "લહેંગા ચોળી", ["lehenga choli", "lengha choli", "lahenga choli", "lehnga choli", "ghaghra choli"]],
  ["kurta pajama", "કુર્તા પાયજામા", ["kurta pajama", "kurta payjama", "kurto pajamo", "jabbho lengho", "jhabbho pajamo"]],
  ["dress material", "ડ્રેસ મટીરીયલ", ["dress material", "dres material", "dress matirial", "dress nu kapad"]],
  ["salwar suit", "સલવાર સૂટ", ["salwar suit", "salvar suit", "panjabi dress", "punjabi dress"]],
  ["night wear", "નાઇટ ડ્રેસ", ["night dress", "nighty", "naity"]],
  ["co-ord", "કો-ઓર્ડ સેટ", ["co ord set", "cord set"]],
  ["lehenga", "લહેંગા", ["lehenga", "lengha", "lahenga", "lehnga", "ghaghro"]],
  ["ghagra", "ઘાઘરા", ["ghagra", "ghaghro", "chaniyo"]],
  ["saree", "સાડી", ["saree", "sadi", "saadi", "sari"]],
  ["sari", "સાડી", ["sadi", "saadi"]],
  ["sherwani", "શેરવાની", ["sherwani", "seravani", "shervani", "sharvani", "serwani", "dulha dress"]],
  ["kurti", "કુર્તી", ["kurti", "kurtiyo"]],
  ["kurta", "કુર્તા", ["kurta", "kurto", "jabbho", "jhabbho"]],
  ["sharara", "શરારા", ["sharara", "sarara"]],
  ["plazo", "પ્લાઝો", ["plazo", "palazo", "plajo"]],
  ["palazzo", "પ્લાઝો", ["palazo", "plazo"]],
  ["afghani", "અફઘાની", ["afghani", "afgani"]],
  ["patiala", "પટિયાલા", ["patiala", "patiyala"]],
  ["gown", "ગાઉન", ["gown", "gaun"]],
  ["frock", "ફ્રોક", ["frock", "frok"]],
  ["dress", "ડ્રેસ", ["dress", "dres"]],
  ["jeans", "જીન્સ", ["jeans", "jins"]],
  ["t-shirt", "ટી-શર્ટ", ["t shirt", "tshirt", "ti shart"]],
  ["shirt", "શર્ટ", ["shirt", "shart", "sharat"]],
  ["blazer", "બ્લેઝર", ["blazer", "blejar"]],
  ["jacket", "જેકેટ", ["jacket", "jaket"]],
  ["footwear", "બૂટ ચંપલ", ["but champal", "boot chappal", "champal", "chappal", "joota chappal"]],
  ["shoes", "બૂટ", ["boot", "but", "joota", "shoes"]],
  ["sandals", "સેન્ડલ", ["sandal", "sendal"]],
  ["chappal", "ચંપલ", ["chappal", "champal"]],
  ["fabric", "કાપડ", ["kapad", "kapdu", "kapda", "kapad bhandar"]],
  ["wedding", "લગ્નના કપડાં", ["lagan na kapda", "lagna na kapda", "lagn na kapda", "shadi na kapda"]],
  ["bridal", "દુલ્હન ના કપડાં", ["dulhan na kapda", "dulhan dress"]],
  ["navratri", "નવરાત્રી ચણિયાચોળી", ["navratri chaniya choli", "navratri dress", "garba dress"]],
  ["festive", "તહેવાર ના કપડાં", ["tahevar na kapda", "diwali na kapda"]],
  ["ethnic", "પરંપરાગત કપડાં", ["deshi kapda", "paramparik kapda"]],
  ["traditional", "પરંપરાગત કપડાં", ["deshi kapda", "paramparik kapda"]],
  ["winter", "શિયાળાના કપડાં", ["shiyala na kapda", "garam kapda", "sweater"]],
  ["kids", "બાળકોના કપડાં", ["balako na kapda", "balak na kapda", "bachcha na kapda", "chhokra chhokri na kapda"]],
  ["girls", "છોકરીઓના કપડાં", ["chhokri na kapda", "chokri na kapda", "dikri na kapda", "baby girl dress"]],
  ["boys", "છોકરાઓના કપડાં", ["chhokra na kapda", "chokra na kapda", "dikra na kapda"]],
  ["ladies", "લેડીઝ કપડાં", ["ladies kapda", "ladies na kapda", "bairao na kapda"]],
  ["women", "મહિલાઓના કપડાં", ["mahila na kapda", "bairao na kapda", "ladies kapda"]],
  ["mens", "પુરુષોના કપડાં", ["gents kapda", "purush na kapda", "bhaio na kapda"]],
  ["men", "પુરુષોના કપડાં", ["gents kapda", "purush na kapda", "bhaio na kapda"]],
];

/** Terms found in an English label, in label order (whole words, singular or plural). */
function match(label: string) {
  let rest = ` ${label.toLowerCase().replace(/[&/,|()]/g, " ")} `;
  const found: [at: number, gu: string, gujlish: string[]][] = [];
  for (const [en, gu, gujlish] of TERMS) {
    const m = new RegExp(`(^|[^a-z])(${en}(?:e?s)?)(?=[^a-z]|$)`).exec(rest);
    if (!m) continue;
    const at = m.index + m[1].length;
    // Blank the matched words so "lehenga" can't match again inside "lehenga choli".
    rest = rest.slice(0, at) + " ".repeat(m[2].length) + rest.slice(at + m[2].length);
    if (!found.some(([, g]) => g === gu)) found.push([at, gu, gujlish]);
  }
  return found.sort((a, b) => a[0] - b[0]);
}

/** Gujarati words for the clothing terms in an English label ("Lehenga Choli" → "લહેંગા ચોળી"); "" if none. */
export const gujaratiTerms = (label: string) => match(label).map(([, gu]) => gu).join(" ");

/** Gujarati-in-English-letters spellings for the terms in a label ("Chaniya Choli" → chaniya chori, chania choli…). */
export const gujlishTerms = (label: string) => [...new Set(match(label).flatMap(([, , g]) => g))];

/** Everyday phrases people type for a clothes shop, in Gujarati and in English letters; with the town when known. */
export function shopSearchTerms(city?: string, cityLocal?: string): string[] {
  const gu = ["કપડાની દુકાન", "કપડાંની દુકાન", "કાપડની દુકાન", "રેડીમેડ કપડાં", "કપડાં નો શોરૂમ"];
  const latin = ["kapda ni dukan", "kapada ni dukan", "kapdani dukan", "kapad ni dukan", "kapda shop", "kapda store", "readymade kapda", "kapda no showroom", "kapad bhandar"];
  return [
    ...(cityLocal ? gu.map((t) => `${t} ${cityLocal}`) : []),
    ...(city ? latin.map((t) => `${t} ${city.toLowerCase()}`) : []),
    ...gu,
    ...latin,
  ];
}
