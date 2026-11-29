// The store's real girls' wear catalog (photos in public/cloths, garment-only cutouts in public/products made by
// scripts/cloth_cutout.py). Imported once by migrate(); afterwards everything is edited in Admin → Products / Categories.
import type { CategoryDef, Product, Size } from "./types";

export const DEFAULT_CATEGORIES: CategoryDef[] = [
  { slug: "ethnic-sets", label: "Plazo & Sharara Sets", tagline: "Embroidered kurtis with flowing plazo and dupatta", image: "/products/cookie-179-teal-model.webp", active: true },
  { slug: "lehenga-choli", label: "Lehenga Choli", tagline: "Twirl-ready lehengas for weddings and festivals", image: "/products/cookie-181-ivory-model.webp", active: true },
  { slug: "afghani-patiala", label: "Afghani & Patiala", tagline: "Classic suits with dhoti-style salwars", image: "/products/sn-11636-pink-model.webp", active: true },
  { slug: "co-ord-sets", label: "Co-ord Sets", tagline: "Shirts, blazers and denims made to match", image: "/products/sd-2000-taupe-model.webp", active: true },
  { slug: "dresses", label: "Dresses & Frocks", tagline: "Easy one-piece outfits for every day", image: "/products/d2497-pink-model.webp", active: true },
];
/** The original demo categories stay defined (hidden) so older products keep a valid category. */
export const LEGACY_CATEGORIES: CategoryDef[] = [
  ["men", "Men"], ["women", "Women"], ["kids", "Kids"], ["accessories", "Accessories"], ["seasonal", "Seasonal"],
].map(([slug, label]) => ({ slug, label, tagline: "", active: false }));

const range = (a: number, b: number) => Array.from({ length: (b - a) / 2 + 1 }, (_, i) => String(a + i * 2) as Size);

type Def = {
  code: string; name: string; brand: string; category: string; subcategory: string; kind: Product["kind"]; fabric: string;
  mrp: number; price: number; sizes: [number, number]; colors: [string, string, string[]][]; description: string; details: string[];
};

const DEFS: Def[] = [
  { code: "cookie-179", name: "Embroidered Kurti & Shimmer Plazo Set", brand: "Cookie", category: "ethnic-sets", subcategory: "Plazo Sets", kind: "dress", fabric: "Georgette", mrp: 2499, price: 1599, sizes: [22, 32],
    colors: [["Pink", "#e8708f", ["cookie-179-pink"]], ["Lavender", "#a58bd6", ["cookie-179-lavender"]], ["Teal", "#3bb3b0", ["cookie-179-teal"]]],
    description: "A sleeveless kurti covered in thread-and-sequin mandala embroidery, paired with shimmer-weave plazo pants and a sheer dupatta. Made for mehendi mornings and festive evenings.",
    details: ["3-piece set: kurti, plazo, dupatta", "Thread & sequin embroidery", "Elasticated plazo waist", "Dry clean recommended"] },
  { code: "cookie-181", name: "Ivory Floral Print Lehenga Choli", brand: "Cookie", category: "lehenga-choli", subcategory: "Lehenga Choli", kind: "dress", fabric: "Georgette", mrp: 3299, price: 2199, sizes: [22, 32],
    colors: [["Ivory", "#f1ecd8", ["cookie-181-ivory"]]],
    description: "A soft ivory lehenga with a flared, many-panelled skirt and a floral print border, worn with an embroidered crop choli and a matching dupatta.",
    details: ["3-piece set: choli, lehenga, dupatta", "Full-flare skirt with can-can lining", "Back tie-up choli", "Dry clean recommended"] },
  { code: "cookie-180", name: "Paisley Embroidered Lehenga Choli", brand: "Cookie", category: "lehenga-choli", subcategory: "Lehenga Choli", kind: "dress", fabric: "Georgette", mrp: 3499, price: 2349, sizes: [22, 32],
    colors: [["White", "#f6f4ee", ["cookie-180-white"]]],
    description: "Pastel paisleys and rainbow arches embroidered on a white lehenga, with a mirror-work choli and sheer dupatta — a favourite for weddings and sangeet.",
    details: ["3-piece set: choli, lehenga, dupatta", "Multicolour thread embroidery", "Zip-and-tie fastening", "Dry clean recommended"] },
  { code: "cookie-165", name: "Plazo Set with Embroidered Long Jacket", brand: "Cookie", category: "ethnic-sets", subcategory: "Jacket Sets", kind: "dress", fabric: "Chinon", mrp: 2799, price: 1849, sizes: [22, 32],
    colors: [["Mint", "#9fd8cb", ["cookie-165-mint"]], ["Pink", "#f2a3b3", ["cookie-165-pink"]]],
    description: "A tonal-embroidered long jacket over a matching top and wide plazo, finished with a lace-trimmed dupatta. Dressy without being fussy.",
    details: ["4-piece set: top, jacket, plazo, dupatta", "Full-sleeve open jacket", "Elasticated plazo waist", "Gentle hand wash"] },
  { code: "cookie-170", name: "Mirror-Work Kurti Sharara Set", brand: "Cookie", category: "ethnic-sets", subcategory: "Sharara Sets", kind: "dress", fabric: "Georgette", mrp: 2699, price: 1749, sizes: [24, 34],
    colors: [["Bottle Green", "#14695a", ["cookie-170-green"]], ["Rani Pink", "#c8185b", ["cookie-170-rani"]], ["Purple", "#5b2a7a", ["cookie-170-purple"]]],
    description: "Jewel-toned kurti with dense white thread and mirror work, a flowing sharara and a matching dupatta for festive days.",
    details: ["3-piece set: kurti, sharara, dupatta", "Mirror & thread work", "Lined kurti", "Dry clean recommended"] },
  { code: "2baby-floral", name: "Floral Appliqué Shirt & Pleated Plazo", brand: "2Baby", category: "co-ord-sets", subcategory: "Plazo Sets", kind: "shirt", fabric: "Cotton", mrp: 1299, price: 849, sizes: [22, 32],
    colors: [["White & Pink", "#ec1e86", ["2baby-floral-pink"]]],
    description: "A crisp white shirt with hand-finished floral appliqués, worn over a sleeveless inner and box-pleated hot-pink plazo.",
    details: ["3-piece set: shirt, inner top, plazo", "Appliqué flowers", "Elasticated waist", "Machine wash cold"] },
  { code: "2baby-1290", name: "Daisy Bell-Sleeve Shirt & Flared Pants", brand: "2Baby", category: "co-ord-sets", subcategory: "Flared Sets", kind: "shirt", fabric: "Cotton", mrp: 1399, price: 899, sizes: [22, 32],
    colors: [["White & Pink", "#e0158a", ["2baby-1290-pink"]]],
    description: "Big, happy daisies on a bell-sleeve shirt with a tasselled hem, matched with daisy-print flared pants.",
    details: ["2-piece set: shirt, pants", "Tassel hem detail", "Elasticated waist", "Machine wash cold"] },
  { code: "sd-2006", name: "Peplum Shirt & Wide-Leg Denim Set", brand: "SD Dresses", category: "co-ord-sets", subcategory: "Denim Sets", kind: "shirt", fabric: "Cotton & Denim", mrp: 1999, price: 1299, sizes: [22, 32],
    colors: [["Peach", "#e9b9a0", ["sd-2006-peach"]], ["Lavender", "#b9a6d9", ["sd-2006-lavender"]], ["Blush Pink", "#efb5c8", ["sd-2006-blush"]], ["Butter Yellow", "#efe3b0", ["sd-2006-butter"]], ["Sage", "#c3cfa3", ["sd-2006-sage"]], ["Ivory", "#f2ede0", ["sd-2006-ivory"]]],
    description: "A tiered peplum shirt with a tasselled tie-belt and embroidered pocket, paired with soft wide-leg denims and a patch-pocket detail.",
    details: ["2-piece set: shirt, denim", "Tie-belt with tassels", "Embroidered patch pocket", "Machine wash cold"] },
  { code: "sd-1948", name: "Palm Embroidered Jacket & Trouser Set", brand: "SD Dresses", category: "co-ord-sets", subcategory: "Jacket Sets", kind: "jacket", fabric: "Cotton Blend", mrp: 2299, price: 1499, sizes: [22, 32],
    colors: [["Cream & Olive", "#7a6a3d", ["sd-1948-olive"]]],
    description: "A cream overshirt jacket with palm-tree embroidery, a ribbed inner and relaxed olive trousers.",
    details: ["3-piece set: jacket, inner, trousers", "Palm embroidery", "Side pockets", "Machine wash cold"] },
  { code: "sd-1996", name: "Overshirt & Cargo Pant Set", brand: "SD Dresses", category: "co-ord-sets", subcategory: "Cargo Sets", kind: "shirt", fabric: "Cotton Blend", mrp: 2199, price: 1399, sizes: [22, 32],
    colors: [["Cream & Brown", "#6b4a2f", ["sd-1996-brown"]]],
    description: "A slogan tee under an embroidered cream overshirt, with wide brown cargo pants — weekend-ready.",
    details: ["3-piece set: overshirt, tee, cargo pants", "Utility cargo pockets", "Elasticated waist", "Machine wash cold"] },
  { code: "sd-2000", name: "Peplum Blazer & Wide Trouser Set", brand: "SD Dresses", category: "co-ord-sets", subcategory: "Blazer Sets", kind: "jacket", fabric: "Twill", mrp: 2499, price: 1649, sizes: [22, 32],
    colors: [["Taupe", "#b7a48f", ["sd-2000-taupe"]], ["Beige", "#cdbfa8", ["sd-2000-beige"]], ["Charcoal", "#4a4c4e", ["sd-2000-charcoal"]], ["Grey", "#8a8d91", ["sd-2000-grey"]]],
    description: "A notch-collar blazer with a cinched peplum waist and brooch detail, over high-rise wide-leg trousers. Smart enough for parties, comfy enough for school events.",
    details: ["2-piece set: blazer, trousers", "Gold-tone buttons & brooch", "Front pleated trousers", "Dry clean or gentle wash"] },
  { code: "sn-12622", name: "Sunburst Shirt & Capri Set", brand: "S.N", category: "co-ord-sets", subcategory: "Capri Sets", kind: "shirt", fabric: "Rayon", mrp: 1199, price: 749, sizes: [22, 32],
    colors: [["Bottle Green", "#1f3b2f", ["sn-12622-green"]], ["Brown", "#5a3a28", ["sn-12622-brown"]], ["Wine", "#4e1a2b", ["sn-12622-wine"]]],
    description: "A puff-sleeve shirt with a lace sunburst motif, paired with cream capris finished with bow ties at the hem.",
    details: ["2-piece set: shirt, capri", "Lace sunburst appliqué", "Bow-tie hem", "Machine wash cold"] },
  { code: "sn-12588", name: "Floral Embroidered Plazo Top Set", brand: "S.N", category: "ethnic-sets", subcategory: "Plazo Sets", kind: "dress", fabric: "Georgette", mrp: 2999, price: 1999, sizes: [36, 40],
    colors: [["Lilac", "#a98ad9", ["sn-12588-lilac"]], ["Aqua", "#5fd0c7", ["sn-12588-aqua"]], ["Pink", "#d877a8", ["sn-12588-pink"]]],
    description: "A sleeveless tunic with multicolour floral embroidery and a beaded hem, with flowing plazo and a matching dupatta — sized for older girls.",
    details: ["3-piece set: top, plazo, dupatta", "Beaded hem", "Elasticated waist", "Dry clean recommended"] },
  { code: "sn-12617", name: "Embroidered Afghani Suit with Dupatta", brand: "S.N", category: "afghani-patiala", subcategory: "Afghani Sets", kind: "dress", fabric: "Chinon", mrp: 2199, price: 1449, sizes: [22, 32],
    colors: [["Sky Blue", "#2fb4cf", ["sn-12617-blue"]], ["Rose Pink", "#d4607f", ["sn-12617-pink"]], ["Purple", "#8a5ccc", ["sn-12617-purple"]]],
    description: "A tonal jaal-embroidered kurti with tassel ties, pleated Afghani salwar and a soft dupatta. Comes with a matching mini potli bag.",
    details: ["3-piece set: kurti, salwar, dupatta", "Matching potli bag included", "Side tassel ties", "Dry clean recommended"] },
  { code: "sn-12561", name: "Pinafore Frock Top & Plazo Set", brand: "S.N", category: "co-ord-sets", subcategory: "Plazo Sets", kind: "dress", fabric: "Cotton Slub", mrp: 1499, price: 949, sizes: [22, 32],
    colors: [["Brown", "#5b3a22", ["sn-12561-brown"]], ["Mauve", "#6e4a5e", ["sn-12561-mauve"]], ["Pink", "#d86a8a", ["sn-12561-pink"]], ["Wine", "#4b2537", ["sn-12561-wine"]]],
    description: "A tie-shoulder pinafore frock with flower embroidery and a ruffled hem, layered over a white tee, with matching flared plazo.",
    details: ["3-piece set: pinafore, tee, plazo", "Tie-up shoulder straps", "Ruffle hem", "Machine wash cold"] },
  { code: "sn-11379", name: "Floral Thread-Work Afghani Suit", brand: "S.N", category: "afghani-patiala", subcategory: "Afghani Sets", kind: "dress", fabric: "Cotton Blend", mrp: 2099, price: 1399, sizes: [22, 32],
    colors: [["Mint", "#a8cf8e", ["sn-11379-mint"]], ["Dusty Pink", "#c7a0a0", ["sn-11379-pink"]]],
    description: "White floral thread-work on a curved-hem kurti, with an Afghani salwar, dupatta and matching handbag.",
    details: ["3-piece set: kurti, salwar, dupatta", "Matching handbag included", "Curved hemline", "Gentle hand wash"] },
  { code: "sn-12221", name: "Printed Shirt & Pleated Plazo Set", brand: "S.N", category: "co-ord-sets", subcategory: "Plazo Sets", kind: "shirt", fabric: "Crepe", mrp: 1599, price: 999, sizes: [22, 32],
    colors: [["Teal", "#1f4a45", ["sn-12221-teal"]], ["Peach", "#e39a86", ["sn-12221-peach"]], ["Brown", "#4a3224", ["sn-12221-brown"]]],
    description: "An art-print white shirt with contrast cuffs, tucked into box-pleated plazo with a pom-pom bow.",
    details: ["2-piece set: shirt, plazo", "Contrast cuffs", "Pom-pom bow detail", "Machine wash cold"] },
  { code: "sn-11636", name: "Peacock Embroidered Afghani Suit", brand: "S.N", category: "afghani-patiala", subcategory: "Afghani Sets", kind: "dress", fabric: "Rayon", mrp: 2299, price: 1549, sizes: [22, 32],
    colors: [["Black", "#1b1d24", ["sn-11636-black"]], ["Purple", "#5a2a86", ["sn-11636-purple"]], ["Rani Pink", "#e0335e", ["sn-11636-pink"]]],
    description: "A front-slit kurti with a hand-embroidered peacock and blossom panel, Afghani salwar with embroidered cuffs, and a sheer dupatta.",
    details: ["3-piece set: kurti, salwar, dupatta", "Peacock embroidery", "Embroidered salwar cuffs", "Dry clean recommended"] },
  { code: "sn-10171", name: "Sequin Afghani Suit with Ombré Dupatta", brand: "S.N", category: "afghani-patiala", subcategory: "Afghani Sets", kind: "dress", fabric: "Georgette", mrp: 2199, price: 1449, sizes: [22, 32],
    colors: [["Beige", "#b9a48e", ["sn-10171-beige"]], ["Grey", "#8f99a8", ["sn-10171-grey"]], ["Mauve", "#b06a9a", ["sn-10171-mauve"]]],
    description: "An all-over sequin lattice kurti with a curved hem, roomy Afghani salwar and an ombré dupatta, plus a matching handbag.",
    details: ["3-piece set: kurti, salwar, dupatta", "Matching handbag included", "Sequin lattice work", "Dry clean recommended"] },
  { code: "sn-12275", name: "Charm Shirt & Box-Pleat Plazo Set", brand: "S.N", category: "co-ord-sets", subcategory: "Plazo Sets", kind: "shirt", fabric: "Cotton", mrp: 1299, price: 799, sizes: [22, 32],
    colors: [["Brown", "#7a4a30", ["sn-12275-brown"]], ["Charcoal", "#3e3b45", ["sn-12275-charcoal"]], ["Olive", "#8a9a6e", ["sn-12275-olive"]], ["Wine", "#6e3a44", ["sn-12275-wine"]], ["Beige", "#b39a83", ["sn-12275-beige"]]],
    description: "A textured short-sleeve shirt with flower charms and a cherry tag, over off-white box-pleated plazo.",
    details: ["2-piece set: shirt, plazo", "Flower & cherry charms", "Elasticated waist", "Machine wash cold"] },
  { code: "sn-12572", name: "Asymmetric Kurti Plazo Set with Dupatta", brand: "S.N", category: "ethnic-sets", subcategory: "Plazo Sets", kind: "dress", fabric: "Georgette", mrp: 2799, price: 1849, sizes: [22, 32],
    colors: [["Lilac", "#9d7fd6", ["sn-12572-lilac"]], ["Aqua", "#5cc6bd", ["sn-12572-aqua"]], ["Pink", "#c9729e", ["sn-12572-pink"]]],
    description: "A floral-embroidered kurti with an asymmetric, bead-fringed hem, flowing shimmer plazo and a matching dupatta.",
    details: ["3-piece set: kurti, plazo, dupatta", "Asymmetric beaded hem", "Elasticated waist", "Dry clean recommended"] },
  { code: "sn-11417", name: "Printed Patiala Suit with Dupatta", brand: "S.N", category: "afghani-patiala", subcategory: "Patiala Sets", kind: "dress", fabric: "Cotton", mrp: 1899, price: 1249, sizes: [22, 32],
    colors: [["Tomato", "#e8475a", ["sn-11417-tomato"]]],
    description: "A printed kurti with a mirror placket, bandhani-print Patiala salwar and a bright bandhani dupatta. Comes with a matching handbag.",
    details: ["3-piece set: kurti, Patiala, dupatta", "Matching handbag included", "Mirror-work placket", "Machine wash cold"] },
  { code: "sn-12608", name: "Embellished Shirt & Pleated Plazo Set", brand: "S.N", category: "co-ord-sets", subcategory: "Plazo Sets", kind: "shirt", fabric: "Crepe", mrp: 1799, price: 1149, sizes: [34, 38],
    colors: [["Wine", "#4a1c33", ["sn-12608-wine"]], ["Bottle Green", "#1f3326", ["sn-12608-green"]], ["Brown", "#3e271d", ["sn-12608-brown"]]],
    description: "A Korean-style beige shirt with crystal wing embellishment, a statement buckle belt and high-waist pleated plazo — for teens.",
    details: ["3-piece set: shirt, plazo, belt", "Crystal embellishment", "Buckle belt included", "Dry clean or gentle wash"] },
  { code: "d955", name: "Striped Wrap Shirt & Plazo Set", brand: "Threadly", category: "co-ord-sets", subcategory: "Plazo Sets", kind: "shirt", fabric: "Cotton", mrp: 1499, price: 949, sizes: [22, 32],
    colors: [["Bottle Green", "#1f4038", ["d955-green"]], ["Rust", "#a0582e", ["d955-rust"]], ["Charcoal", "#3a3a3e", ["d955-charcoal"]]],
    description: "A striped asymmetric wrap shirt with a side tie, over crinkle-textured cream plazo.",
    details: ["2-piece set: shirt, plazo", "Side-tie wrap front", "Crinkle cotton plazo", "Machine wash cold"] },
  { code: "d2497", name: "Ombré Pinafore Dress with Tee", brand: "Threadly", category: "dresses", subcategory: "Frocks", kind: "dress", fabric: "Cotton", mrp: 1199, price: 749, sizes: [22, 26],
    colors: [["Cream & Pink", "#e23b7e", ["d2497-pink"]]],
    description: "A swingy cream-to-pink ombré pinafore with flower appliqués, layered over a ribbed white tee.",
    details: ["2-piece set: pinafore, tee", "Flower appliqués", "Pleated yoke", "Machine wash cold"] },
];

/** Deterministic stock so every server instance builds the same catalog. */
const stockFor = (sku: string) => { let h = 0; for (const c of sku) h = (h * 31 + c.charCodeAt(0)) | 0; return 3 + (Math.abs(h) % 10); };

export function buildGirlsCatalog(now = Date.now()): Product[] {
  return DEFS.map((d, i) => {
    const sizes = range(...d.sizes);
    // shoppers see the outfit worn by the model; the garment-only cutouts in /products are not shown
    const colors = d.colors.map(([name, hex, imgs]) => ({ name, hex, images: imgs.map((f) => `/products/${f}-model.webp`) }));
    const sku = d.code.toUpperCase();
    return {
      id: `gw-${d.code}`, slug: d.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), name: d.name, brand: d.brand,
      category: d.category, subcategory: d.subcategory, kind: d.kind, fabric: d.fabric, description: d.description, details: [`Design no. ${d.code.split("-").at(-1)}`, ...d.details],
      mrp: d.mrp, price: d.price, colors, sizes,
      variants: colors.flatMap((c) => sizes.map((s) => { const k = `${sku}-${c.name.replace(/\W+/g, "").toUpperCase().slice(0, 6)}-${s}`; return { sku: k, color: c.name, size: s, stock: stockFor(k) }; })),
      rating: 0, ratingCount: 0, sold: 0, views: 0, createdAt: now - i * 3_600_000, flashSale: null, active: true,
    };
  });
}
