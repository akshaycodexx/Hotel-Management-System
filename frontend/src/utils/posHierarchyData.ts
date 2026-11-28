// src/utils/posHierarchyData.ts
import type {
  HierarchicalCategory,
  HierarchicalFoodItem,
} from "../types/posHierarchy";
import type { PosMenuItem } from "../api/posApi";

/**
 * 100% LOCAL, OFFLINE HIERARCHICAL MENU SPECIFICATION
 * Matches the TARGET UI REFERENCE pixel-to-pixel with zero emojis,
 * pure local image paths, authentic dishes, and complete portion variants.
 */

export const DEFAULT_CATEGORIES: HierarchicalCategory[] = [
  {
    id: "cat_chicken",
    name: "Chicken",
    image_url: "/images/food/chicken-dish.jpg",
    subcategories: [
      { id: "sub_biryani", name: "Biryani", image_url: "/images/food/chicken-biryani.jpg" },
      { id: "sub_curry", name: "Curry", image_url: "/images/food/curries.jpg" },
      { id: "sub_tandoori", name: "Tandoori", image_url: "/images/food/tandoori.jpg" },
      { id: "sub_kabab", name: "Kabab", image_url: "/images/food/kabab.jpg" },
      { id: "sub_fry", name: "Fry", image_url: "/images/food/fry.jpg" },
      { id: "sub_gravy", name: "Gravy", image_url: "/images/food/gravy.jpg" },
    ],
  },
  {
    id: "cat_biryani",
    name: "Biryani",
    image_url: "/images/food/chicken-biryani.jpg",
    subcategories: [
      { id: "sub_dum_biryani", name: "Dum Biryani", image_url: "/images/food/chicken-biryani.jpg" },
      { id: "sub_handi_biryani", name: "Handi Biryani", image_url: "/images/food/mutton-biryani.jpg" },
      { id: "sub_special_biryani", name: "Special Biryani", image_url: "/images/food/egg-biryani.jpg" },
    ],
  },
  {
    id: "cat_icecream",
    name: "Ice Cream",
    image_url: "/images/food/ice-cream.jpg",
    subcategories: [
      { id: "sub_scoops", name: "Scoops", image_url: "/images/food/vanilla-ice-cream.jpg" },
      { id: "sub_sundaes", name: "Sundaes", image_url: "/images/food/ice-cream.jpg" },
      { id: "sub_kulfi", name: "Kulfi", image_url: "/images/food/ice-cream.jpg" },
    ],
  },
  {
    id: "cat_roti",
    name: "Roti",
    image_url: "/images/food/roti.jpg",
    subcategories: [
      { id: "sub_tandoori_roti", name: "Tandoori Roti", image_url: "/images/food/butter-roti.jpg" },
      { id: "sub_naan", name: "Naan", image_url: "/images/food/roti.jpg" },
      { id: "sub_paratha", name: "Paratha", image_url: "/images/food/roti.jpg" },
    ],
  },
  {
    id: "cat_curries",
    name: "Curries",
    image_url: "/images/food/curries.jpg",
    subcategories: [
      { id: "sub_veg_curry", name: "Veg Curries", image_url: "/images/food/curries.jpg" },
      { id: "sub_paneer_curry", name: "Paneer Special", image_url: "/images/food/curries.jpg" },
      { id: "sub_dal", name: "Dal Special", image_url: "/images/food/curries.jpg" },
    ],
  },
  {
    id: "cat_drinks",
    name: "Drinks",
    image_url: "/images/food/drinks.jpg",
    subcategories: [
      { id: "sub_cold_drinks", name: "Cold Beverages", image_url: "/images/food/pepsi-cold-drink.jpg" },
      { id: "sub_hot_chai", name: "Chai & Coffee", image_url: "/images/food/cutting-chai.jpg" },
      { id: "sub_soda", name: "Fresh Soda", image_url: "/images/food/lemon-soda.jpg" },
    ],
  },
  {
    id: "cat_snacks",
    name: "Snacks",
    image_url: "/images/food/snacks.jpg",
    subcategories: [
      { id: "sub_fries", name: "Fries & Crisps", image_url: "/images/food/snacks.jpg" },
      { id: "sub_burgers", name: "Burgers & Sandwiches", image_url: "/images/food/snacks.jpg" },
    ],
  },
  {
    id: "cat_pizza",
    name: "Pizza",
    image_url: "/images/food/pizza.jpg",
    subcategories: [
      { id: "sub_veg_pizza", name: "Veg Pizza", image_url: "/images/food/pizza.jpg" },
      { id: "sub_nonveg_pizza", name: "Non-Veg Pizza", image_url: "/images/food/pizza.jpg" },
    ],
  },
  {
    id: "cat_chinese",
    name: "Chinese",
    image_url: "/images/food/chinese.jpg",
    subcategories: [
      { id: "sub_noodles", name: "Noodles", image_url: "/images/food/chinese.jpg" },
      { id: "sub_manchurian", name: "Manchurian", image_url: "/images/food/chinese.jpg" },
    ],
  },
  {
    id: "cat_tandoori",
    name: "Tandoori",
    image_url: "/images/food/tandoori.jpg",
    subcategories: [
      { id: "sub_tandoori_starters", name: "Tandoori Starters", image_url: "/images/food/tandoori.jpg" },
      { id: "sub_tikka", name: "Tikka Special", image_url: "/images/food/tandoori.jpg" },
    ],
  },
  {
    id: "cat_kabab",
    name: "Kabab",
    image_url: "/images/food/kabab.jpg",
    subcategories: [
      { id: "sub_seekh_kabab", name: "Seekh Kabab", image_url: "/images/food/kabab.jpg" },
      { id: "sub_reshmi_kabab", name: "Reshmi Kabab", image_url: "/images/food/kabab.jpg" },
    ],
  },
  {
    id: "cat_desserts",
    name: "Desserts",
    image_url: "/images/food/ice-cream.jpg",
    subcategories: [
      { id: "sub_sweets", name: "Indian Sweets", image_url: "/images/food/ice-cream.jpg" },
      { id: "sub_icecream_dessert", name: "Ice Creams", image_url: "/images/food/vanilla-ice-cream.jpg" },
    ],
  },
  {
    id: "cat_starters",
    name: "Starters",
    image_url: "/images/food/kabab.jpg",
    subcategories: [
      { id: "sub_veg_starters", name: "Veg Starters", image_url: "/images/food/snacks.jpg" },
      { id: "sub_nonveg_starters", name: "Non-Veg Starters", image_url: "/images/food/kabab.jpg" },
    ],
  },
  {
    id: "cat_others",
    name: "Others",
    image_url: "/images/food/others.jpg",
    subcategories: [
      { id: "sub_combos", name: "Special Combos", image_url: "/images/food/others.jpg" },
      { id: "sub_thali", name: "Deluxe Thali", image_url: "/images/food/others.jpg" },
    ],
  },
];

export const DEFAULT_FOOD_ITEMS: HierarchicalFoodItem[] = [
  // ─── Chicken > Biryani Items ───────────────────────────────────────────
  {
    id: "item_chicken_biryani",
    name: "Chicken Biryani",
    category: "Chicken",
    subcategory: "Biryani",
    description: "Aromatic basmati rice cooked with tender chicken, traditional spices and herbs.",
    price: 120.0,
    is_vegetarian: false,
    image_url: "/images/food/chicken-biryani.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    is_popular: true,
    variants: [
      { id: "var_cb_half", name: "Half Plate", price: 120.0, is_default: true },
      { id: "var_cb_full", name: "Full Plate", price: 220.0 },
      { id: "var_cb_family", name: "Family Pack", price: 399.0 },
    ],
  },
  {
    id: "item_mutton_biryani",
    name: "Mutton Biryani",
    category: "Chicken",
    subcategory: "Biryani",
    description: "Tender slow-cooked mutton layered with saffron scented basmati rice and rich spices.",
    price: 280.0,
    is_vegetarian: false,
    image_url: "/images/food/mutton-biryani.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    is_popular: true,
    variants: [
      { id: "var_mb_half", name: "Half Plate", price: 280.0, is_default: true },
      { id: "var_mb_full", name: "Full Plate", price: 480.0 },
      { id: "var_mb_family", name: "Family Pack", price: 850.0 },
    ],
  },
  {
    id: "item_egg_biryani",
    name: "Egg Biryani",
    category: "Chicken",
    subcategory: "Biryani",
    description: "Boiled fried eggs simmered in rich biryani spices with fragrant basmati rice.",
    price: 140.0,
    is_vegetarian: false,
    image_url: "/images/food/egg-biryani.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    is_popular: true,
    variants: [
      { id: "var_eb_half", name: "Half Plate", price: 140.0, is_default: true },
      { id: "var_eb_full", name: "Full Plate", price: 240.0 },
    ],
  },
  {
    id: "item_veg_biryani",
    name: "Veg Biryani",
    category: "Chicken",
    subcategory: "Biryani",
    description: "Assorted garden fresh vegetables and paneer cooked with fragrant biryani rice.",
    price: 110.0,
    is_vegetarian: true,
    image_url: "/images/food/veg-biryani.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    is_popular: true,
    variants: [
      { id: "var_vb_half", name: "Half Plate", price: 110.0, is_default: true },
      { id: "var_vb_full", name: "Full Plate", price: 190.0 },
      { id: "var_vb_family", name: "Family Pack", price: 350.0 },
    ],
  },

  // ─── Chicken > Other Subcategories ─────────────────────────────────────
  {
    id: "item_butter_chicken",
    name: "Butter Chicken",
    category: "Chicken",
    subcategory: "Curry",
    description: "Tender chicken simmered in rich creamy tomato butter sauce.",
    price: 240.0,
    is_vegetarian: false,
    image_url: "/images/food/curries.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_bc_half", name: "Half", price: 240.0, is_default: true },
      { id: "var_bc_full", name: "Full", price: 420.0 },
    ],
  },
  {
    id: "item_chicken_curry",
    name: "Home Style Chicken Curry",
    category: "Chicken",
    subcategory: "Curry",
    description: "Spicy traditional village style chicken curry with roasted ground spices.",
    price: 210.0,
    is_vegetarian: false,
    image_url: "/images/food/curries.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_cc_half", name: "Half", price: 210.0, is_default: true },
      { id: "var_cc_full", name: "Full", price: 380.0 },
    ],
  },
  {
    id: "item_tandoori_chicken",
    name: "Tandoori Chicken",
    category: "Chicken",
    subcategory: "Tandoori",
    description: "Classic marinated chicken roasted in clay oven with charred spices.",
    price: 180.0,
    is_vegetarian: false,
    image_url: "/images/food/tandoori.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_tc_half", name: "Half (4 Pcs)", price: 180.0, is_default: true },
      { id: "var_tc_full", name: "Full (8 Pcs)", price: 340.0 },
    ],
  },
  {
    id: "item_chicken_seekh_kabab",
    name: "Chicken Seekh Kabab",
    category: "Chicken",
    subcategory: "Kabab",
    description: "Minced spiced chicken skewers char-grilled to juicy perfection.",
    price: 180.0,
    is_vegetarian: false,
    image_url: "/images/food/kabab.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_csk_regular", name: "Plate (4 Pcs)", price: 180.0, is_default: true },
      { id: "var_csk_large", name: "Platter (8 Pcs)", price: 320.0 },
    ],
  },
  {
    id: "item_chicken_fry",
    name: "Crispy Chicken Fry",
    category: "Chicken",
    subcategory: "Fry",
    description: "Deep fried crispy spiced chicken drumsticks with lemon slices.",
    price: 160.0,
    is_vegetarian: false,
    image_url: "/images/food/fry.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_cf_regular", name: "Regular", price: 160.0, is_default: true },
      { id: "var_cf_large", name: "Large", price: 290.0 },
    ],
  },
  {
    id: "item_chicken_gravy",
    name: "Kadai Chicken Gravy",
    category: "Chicken",
    subcategory: "Gravy",
    description: "Rich thick kadai gravy simmered with bell peppers, onion, and chicken.",
    price: 220.0,
    is_vegetarian: false,
    image_url: "/images/food/gravy.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_cg_half", name: "Half Plate", price: 220.0, is_default: true },
      { id: "var_cg_full", name: "Full Plate", price: 390.0 },
    ],
  },

  // ─── Ice Cream Category ────────────────────────────────────────────────
  {
    id: "item_vanilla_icecream",
    name: "Vanilla Ice Cream",
    category: "Ice Cream",
    subcategory: "Scoops",
    description: "Creamy vanilla dairy ice cream prepared with pure natural bourbon vanilla extract.",
    price: 50.0,
    is_vegetarian: true,
    image_url: "/images/food/vanilla-ice-cream.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    is_popular: true,
    variants: [
      { id: "var_vic_single", name: "Single Scoop", price: 30.0 },
      { id: "var_vic_med", name: "Medium", price: 50.0, is_default: true },
      { id: "var_vic_double", name: "Double Scoop", price: 80.0 },
    ],
  },
  {
    id: "item_chocolate_icecream",
    name: "Chocolate Sundae Ice Cream",
    category: "Ice Cream",
    subcategory: "Sundaes",
    description: "Rich Belgian chocolate scoops drizzled with hot fudge and toasted nuts.",
    price: 70.0,
    is_vegetarian: true,
    image_url: "/images/food/ice-cream.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_cic_regular", name: "Regular Cup", price: 70.0, is_default: true },
      { id: "var_cic_large", name: "Large Sundae", price: 120.0 },
    ],
  },

  // ─── Roti Category ─────────────────────────────────────────────────────
  {
    id: "item_butter_roti",
    name: "Butter Roti",
    category: "Roti",
    subcategory: "Tandoori Roti",
    description: "Crispy freshly baked whole wheat tandoori roti brushed with creamy butter.",
    price: 12.0,
    is_vegetarian: true,
    image_url: "/images/food/butter-roti.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    is_popular: true,
    variants: [
      { id: "var_br_single", name: "1 Piece", price: 12.0, is_default: true },
      { id: "var_br_basket", name: "Basket of 4", price: 45.0 },
    ],
  },
  {
    id: "item_plain_roti",
    name: "Plain Tandoori Roti",
    category: "Roti",
    subcategory: "Tandoori Roti",
    description: "Crisp and soft clay oven baked whole wheat roti without butter.",
    price: 10.0,
    is_vegetarian: true,
    image_url: "/images/food/roti.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_pr_single", name: "1 Piece", price: 10.0, is_default: true },
      { id: "var_pr_basket", name: "Basket of 4", price: 38.0 },
    ],
  },
  {
    id: "item_butter_naan",
    name: "Butter Naan",
    category: "Roti",
    subcategory: "Naan",
    description: "Traditional soft tandoori refined flour flatbread layered with salted butter.",
    price: 35.0,
    is_vegetarian: true,
    image_url: "/images/food/roti.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_bn_single", name: "1 Piece", price: 35.0, is_default: true },
      { id: "var_bn_basket", name: "Basket of 3", price: 95.0 },
    ],
  },

  // ─── Drinks Category ───────────────────────────────────────────────────
  {
    id: "item_pepsi",
    name: "Pepsi Cold Drink",
    category: "Drinks",
    subcategory: "Cold Beverages",
    description: "Chilled sparkling cola served cold with ice.",
    price: 40.0,
    is_vegetarian: true,
    image_url: "/images/food/pepsi-cold-drink.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    is_popular: true,
    variants: [
      { id: "var_pep_can", name: "300ml Can", price: 40.0, is_default: true },
      { id: "var_pep_bottle", name: "750ml Bottle", price: 60.0 },
    ],
  },
  {
    id: "item_lemon_soda",
    name: "Fresh Lemon Soda",
    category: "Drinks",
    subcategory: "Fresh Soda",
    description: "Freshly squeezed lime with rock salt, sugar and chilled carbonated soda.",
    price: 35.0,
    is_vegetarian: true,
    image_url: "/images/food/lemon-soda.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_ls_sweet", name: "Sweet & Salt", price: 35.0, is_default: true },
      { id: "var_ls_salt", name: "Salted Only", price: 35.0 },
    ],
  },
  {
    id: "item_masala_chai",
    name: "Special Masala Chai",
    category: "Drinks",
    subcategory: "Chai & Coffee",
    description: "Aromatic milk tea brewed with cardamom, ginger, cloves and fresh tea leaves.",
    price: 20.0,
    is_vegetarian: true,
    image_url: "/images/food/masala-chai.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_mc_cup", name: "Single Cup", price: 20.0, is_default: true },
      { id: "var_mc_pot", name: "Pot (4 Cups)", price: 70.0 },
    ],
  },
  {
    id: "item_cutting_chai",
    name: "Cutting Chai",
    category: "Drinks",
    subcategory: "Chai & Coffee",
    description: "Strong brewed milk tea with rich ginger and cardamom aroma.",
    price: 15.0,
    is_vegetarian: true,
    image_url: "/images/food/cutting-chai.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [{ id: "var_cc_single", name: "1 Cup", price: 15.0, is_default: true }],
  },
  {
    id: "item_water_bottle",
    name: "Bisleri Mineral Water",
    category: "Drinks",
    subcategory: "Cold Beverages",
    description: "Packaged natural purified drinking mineral water bottle.",
    price: 20.0,
    is_vegetarian: true,
    image_url: "/images/food/bisleri-water.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_bw_1l", name: "1 Litre", price: 20.0, is_default: true },
      { id: "var_bw_500ml", name: "500 ml", price: 10.0 },
    ],
  },

  // ─── Snacks & Fast Food ───────────────────────────────────────────────
  {
    id: "item_french_fries",
    name: "Crispy French Fries",
    category: "Snacks",
    subcategory: "Fries & Crisps",
    description: "Golden fried salted potato batons served with spicy ketchup and mayo dip.",
    price: 80.0,
    is_vegetarian: true,
    image_url: "/images/food/snacks.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_ff_med", name: "Medium Pack", price: 80.0, is_default: true },
      { id: "var_ff_peri", name: "Peri Peri Large", price: 110.0 },
    ],
  },
  {
    id: "item_margherita_pizza",
    name: "Margherita Cheese Pizza",
    category: "Pizza",
    subcategory: "Veg Pizza",
    description: "Classic Italian thin crust topped with San Marzano tomato sauce and fresh mozzarella.",
    price: 180.0,
    is_vegetarian: true,
    image_url: "/images/food/pizza.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_mp_regular", name: "Regular 7 inch", price: 180.0, is_default: true },
      { id: "var_mp_medium", name: "Medium 10 inch", price: 299.0 },
    ],
  },
  {
    id: "item_hakka_noodles",
    name: "Veg Hakka Noodles",
    category: "Chinese",
    subcategory: "Noodles",
    description: "Wok tossed noodles with crunchy cabbage, capsicum, carrot, and soy sauce.",
    price: 90.0,
    is_vegetarian: true,
    image_url: "/images/food/chinese.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_hn_half", name: "Half Plate", price: 90.0, is_default: true },
      { id: "var_hn_full", name: "Full Plate", price: 160.0 },
    ],
  },
  {
    id: "item_paneer_butter",
    name: "Paneer Butter Masala",
    category: "Curries",
    subcategory: "Paneer Special",
    description: "Cottage cheese cubes simmered in buttery creamy tomato gravy.",
    price: 180.0,
    is_vegetarian: true,
    image_url: "/images/food/curries.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_pbm_half", name: "Half Plate", price: 180.0, is_default: true },
      { id: "var_pbm_full", name: "Full Plate", price: 320.0 },
    ],
  },
  {
    id: "item_special_thali",
    name: "Agri PHD Special Deluxe Platter",
    category: "Others",
    subcategory: "Deluxe Platter",
    description: "Complete royal meal served with flatbreads, rice, spiced lentils, paneer curry, sweet, and salad.",
    price: 199.0,
    is_vegetarian: true,
    image_url: "/images/food/others.jpg",
    is_available: true,
    tax_rate: 5,
    discount: 0,
    variants: [
      { id: "var_st_veg", name: "Veg Deluxe Platter", price: 199.0, is_default: true },
      { id: "var_st_nonveg", name: "Non-Veg Chicken Platter", price: 269.0 },
    ],
  },
];

const CATEGORY_STORAGE_KEY = "pos_custom_categories_v2";
const CATEGORY_DELETED_KEY = "pos_deleted_categories_v2";

export function getCustomCategories(): HierarchicalCategory[] {
  try {
    const raw = localStorage.getItem(CATEGORY_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveCustomCategory(category: HierarchicalCategory): void {
  try {
    const list = getCustomCategories();
    const idx = list.findIndex(
      (c) => c.id === category.id || c.name.toLowerCase() === category.name.toLowerCase()
    );
    if (idx >= 0) {
      list[idx] = category;
    } else {
      list.push(category);
    }
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(list));

    const deletedList: string[] = JSON.parse(localStorage.getItem(CATEGORY_DELETED_KEY) || "[]");
    const updatedDeleted = deletedList.filter(
      (d) => d.toLowerCase() !== category.id.toLowerCase() && d.toLowerCase() !== category.name.toLowerCase()
    );
    localStorage.setItem(CATEGORY_DELETED_KEY, JSON.stringify(updatedDeleted));
  } catch {}
}

export function deleteCustomCategory(categoryIdOrName: string): void {
  try {
    const key = categoryIdOrName.toLowerCase();
    const list = getCustomCategories().filter(
      (c) => c.id.toLowerCase() !== key && c.name.toLowerCase() !== key
    );
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(list));

    const deletedList: string[] = JSON.parse(localStorage.getItem(CATEGORY_DELETED_KEY) || "[]");
    if (!deletedList.includes(key)) {
      deletedList.push(key);
      localStorage.setItem(CATEGORY_DELETED_KEY, JSON.stringify(deletedList));
    }
  } catch {}
}

const FOOD_ITEM_STORAGE_KEY = "pos_custom_food_items_v2";
const FOOD_ITEM_DELETED_KEY = "pos_deleted_food_items_v2";

export function getCustomFoodItems(): HierarchicalFoodItem[] {
  try {
    const raw = localStorage.getItem(FOOD_ITEM_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveCustomFoodItem(item: HierarchicalFoodItem): void {
  try {
    const list = getCustomFoodItems();
    const key = item.name.toLowerCase().trim();
    const idx = list.findIndex(
      (it) => it.id === item.id || it.name.toLowerCase().trim() === key
    );
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.push(item);
    }
    localStorage.setItem(FOOD_ITEM_STORAGE_KEY, JSON.stringify(list));

    // Remove from deleted list if re-added
    const deletedList: string[] = JSON.parse(localStorage.getItem(FOOD_ITEM_DELETED_KEY) || "[]");
    const updatedDeleted = deletedList.filter(
      (d) => d.toLowerCase() !== item.id.toLowerCase() && d.toLowerCase() !== key
    );
    localStorage.setItem(FOOD_ITEM_DELETED_KEY, JSON.stringify(updatedDeleted));
  } catch {}
}

export function deleteCustomFoodItem(itemIdOrName: string): void {
  try {
    const key = itemIdOrName.toLowerCase().trim();
    const list = getCustomFoodItems().filter(
      (it) => it.id.toLowerCase() !== key && it.name.toLowerCase().trim() !== key
    );
    localStorage.setItem(FOOD_ITEM_STORAGE_KEY, JSON.stringify(list));

    const deletedList: string[] = JSON.parse(localStorage.getItem(FOOD_ITEM_DELETED_KEY) || "[]");
    if (!deletedList.includes(key)) {
      deletedList.push(key);
      localStorage.setItem(FOOD_ITEM_DELETED_KEY, JSON.stringify(deletedList));
    }
  } catch {}
}

/**
 * Automatically infers an authentic subcategory based on dish name and parent category.
 */
export function inferSubcategory(name: string, category: string): string {
  const n = name.toLowerCase().trim();
  const c = category.toLowerCase().trim();

  // Drinks / Beverages
  if (c.includes("drink") || c.includes("beverage")) {
    if (n.includes("chai") || n.includes("tea") || n.includes("coffee")) return "Chai & Coffee";
    if (n.includes("soda") || n.includes("lemon") || n.includes("lime") || n.includes("mint")) return "Fresh Soda";
    return "Cold Beverages";
  }

  // Biryani
  if (c.includes("biryani")) {
    if (n.includes("handi")) return "Handi Biryani";
    if (n.includes("special") || n.includes("family") || n.includes("hyderabadi")) return "Special Biryani";
    return "Dum Biryani";
  }

  // Chicken
  if (c.includes("chicken")) {
    if (n.includes("biryani")) return "Biryani";
    if (n.includes("tandoori") || n.includes("tikka")) return "Tandoori";
    if (n.includes("kabab") || n.includes("kebab") || n.includes("seekh")) return "Kabab";
    if (n.includes("fry") || n.includes("crispy") || n.includes("lollypop") || n.includes("lollipop")) return "Fry";
    if (n.includes("gravy") || n.includes("kadai") || n.includes("masala") || n.includes("curry") || n.includes("butter")) return "Curry";
    return "Curry";
  }

  // Chinese
  if (c.includes("chinese")) {
    if (n.includes("manchurian") || n.includes("chilli") || n.includes("spring roll")) return "Manchurian";
    if (n.includes("rice") || n.includes("fried rice")) return "Fried Rice";
    return "Noodles";
  }

  // Ice Cream
  if (c.includes("ice") || c.includes("cream")) {
    if (n.includes("sundae") || n.includes("fudge") || n.includes("special")) return "Sundaes";
    if (n.includes("kulfi") || n.includes("matka")) return "Kulfi";
    return "Scoops";
  }

  // Roti / Breads
  if (c.includes("roti") || c.includes("bread") || c.includes("naan")) {
    if (n.includes("naan") || n.includes("kulcha")) return "Naan";
    if (n.includes("paratha")) return "Paratha";
    return "Tandoori Roti";
  }

  // Curries
  if (c.includes("curr")) {
    if (n.includes("paneer")) return "Paneer Special";
    if (n.includes("dal") || n.includes("makhani") || n.includes("tadka")) return "Dal Special";
    if (n.includes("chicken") || n.includes("mutton") || n.includes("egg") || n.includes("fish")) return "Non-Veg Curries";
    return "Veg Curries";
  }

  // Pizza
  if (c.includes("pizza")) {
    if (n.includes("chicken") || n.includes("pepperoni") || n.includes("meat") || n.includes("mutton")) return "Non-Veg Pizza";
    return "Veg Pizza";
  }

  // Snacks
  if (c.includes("snack")) {
    if (n.includes("burger") || n.includes("sandwich")) return "Burgers & Sandwiches";
    return "Fries & Crisps";
  }

  // Kabab
  if (c.includes("kabab") || c.includes("kebab")) {
    if (n.includes("reshmi") || n.includes("malai") || n.includes("tangdi")) return "Reshmi Kabab";
    return "Seekh Kabab";
  }

  // Tandoori
  if (c.includes("tandoori")) {
    if (n.includes("tikka")) return "Tikka Special";
    return "Tandoori Starters";
  }

  // Desserts
  if (c.includes("dessert") || c.includes("sweet")) {
    if (n.includes("ice") || n.includes("cream") || n.includes("kulfi")) return "Ice Creams";
    return "Indian Sweets";
  }

  // Starters
  if (c.includes("starter")) {
    if (n.includes("chicken") || n.includes("mutton") || n.includes("fish") || n.includes("egg")) return "Non-Veg Starters";
    return "Veg Starters";
  }

  return "General";
}

/**
 * Resolves authentic local offline food images from /images/food/
 */
export function resolveFoodImage(name: string, category: string, customImage?: string): string {
  if (customImage && customImage.trim() !== "" && !customImage.includes("others.jpg")) {
    return customImage;
  }
  const n = name.toLowerCase().trim();
  const c = category.toLowerCase().trim();

  // Beverages / Drinks
  if (n.includes("pepsi") || n.includes("coke") || n.includes("coca") || n.includes("sprite") || n.includes("fanta") || n.includes("thums") || n.includes("cold drink")) {
    return "/images/food/pepsi-cold-drink.jpg";
  }
  if (n.includes("bisleri") || n.includes("water") || n.includes("aquafina") || n.includes("mineral")) {
    return "/images/food/bisleri-water.jpg";
  }
  if (n.includes("cutting") || n.includes("tea") || n.includes("chai")) {
    return n.includes("masala") ? "/images/food/masala-chai.jpg" : "/images/food/cutting-chai.jpg";
  }
  if (n.includes("cold coffee")) return "/images/food/cold-coffee.jpg";
  if (n.includes("coffee")) return "/images/food/filter-coffee.jpg";
  if (n.includes("soda") || n.includes("lemon") || n.includes("lime")) return "/images/food/lemon-soda.jpg";
  if (c.includes("drink")) return "/images/food/drinks.jpg";

  // Biryanis
  if (n.includes("mutton biryani")) return "/images/food/mutton-biryani.jpg";
  if (n.includes("egg biryani")) return "/images/food/egg-biryani.jpg";
  if (n.includes("veg biryani")) return "/images/food/veg-biryani.jpg";
  if (n.includes("biryani") || c.includes("biryani")) return "/images/food/chicken-biryani.jpg";

  // Chinese & Noodles
  if (n.includes("chowmin") || n.includes("chow mein") || n.includes("noodle") || n.includes("hakka")) {
    return "/images/food/chowmin-noodles.jpg";
  }
  if (c.includes("chinese")) return "/images/food/chinese.jpg";

  // Ice Cream & Desserts
  if (n.includes("vanilla")) return "/images/food/vanilla-ice-cream.jpg";
  if (c.includes("ice") || n.includes("ice cream") || n.includes("kulfi") || c.includes("dessert")) {
    return "/images/food/ice-cream.jpg";
  }

  // Roti & Naan
  if (n.includes("butter naan") || n.includes("butter roti") || n.includes("garlic naan")) {
    return "/images/food/butter-roti.jpg";
  }
  if (c.includes("roti") || n.includes("roti") || n.includes("naan") || n.includes("paratha") || n.includes("kulcha")) {
    return "/images/food/roti.jpg";
  }

  // Pizza & Pasta
  if (n.includes("pizza") || c.includes("pizza")) return "/images/food/pizza.jpg";
  if (n.includes("pasta")) return "/images/food/pasta.jpg";

  // Kabab & Tandoori
  if (n.includes("kabab") || n.includes("kebab") || c.includes("kabab")) return "/images/food/kabab.jpg";
  if (n.includes("tandoori") || n.includes("tikka") || c.includes("tandoori")) return "/images/food/tandoori.jpg";

  // Snacks & Starters
  if (n.includes("snack") || n.includes("fry") || n.includes("fries") || n.includes("crispy") || c.includes("snack")) {
    return "/images/food/snacks.jpg";
  }
  if (c.includes("starter")) return "/images/food/kabab.jpg";

  // Curries & Chicken Dishes
  if (n.includes("butter chicken") || n.includes("curry") || c.includes("curry") || c.includes("curries")) {
    return "/images/food/curries.jpg";
  }
  if (n.includes("gravy")) return "/images/food/gravy.jpg";
  if (n.includes("fry")) return "/images/food/fry.jpg";
  if (c.includes("chicken") || n.includes("chicken")) return "/images/food/chicken-dish.jpg";

  return "/images/food/others.jpg";
}

/**
 * Merges built-in hierarchical data with real backend menu items (from database / BUSY).
 */
export function buildMergedHierarchy(backendItems: PosMenuItem[] = []): {
  categories: HierarchicalCategory[];
  items: HierarchicalFoodItem[];
} {
  const itemMap = new Map<string, HierarchicalFoodItem>();

  // 1. Prepare preset items map for instant enrichment
  const defaultItemsMap = new Map<string, HierarchicalFoodItem>();
  for (const item of DEFAULT_FOOD_ITEMS) {
    defaultItemsMap.set(item.name.toLowerCase().trim(), item);
  }

  // 2. If backend is empty (demo / offline), seed all DEFAULT_FOOD_ITEMS
  if (backendItems.length === 0) {
    for (const item of DEFAULT_FOOD_ITEMS) {
      itemMap.set(item.name.toLowerCase().trim(), { ...item });
    }
  }

  // 3. Process backend items (from database / BUSY)
  for (const bItem of backendItems) {
    const rawName = bItem.name.trim();
    const key = rawName.toLowerCase();
    const cat = bItem.category || "Others";

    // Check if preset default item matches (exact or fuzzy)
    let matchedPreset: HierarchicalFoodItem | undefined = defaultItemsMap.get(key);
    if (!matchedPreset) {
      for (const [presetKey, presetItem] of defaultItemsMap.entries()) {
        if (key.includes(presetKey) || presetKey.includes(key)) {
          matchedPreset = presetItem;
          break;
        }
      }
    }

    const subcategory = inferSubcategory(rawName, cat);
    const imageUrl = resolveFoodImage(rawName, cat, bItem.image_url || matchedPreset?.image_url);

    // Variants resolution:
    let variants = matchedPreset?.variants ? matchedPreset.variants.map((v) => ({ ...v })) : [];
    if (variants.length === 0) {
      variants = [
        {
          id: `var_${bItem.id}_standard`,
          name: "Standard",
          price: bItem.price,
          is_default: true,
        },
      ];
    } else {
      // Adjust default variant price to live backend price if > 0
      if (bItem.price > 0) {
        const defaultVar = variants.find((v) => v.is_default) || variants[0];
        defaultVar.price = bItem.price;
      }
    }

    const newItem: HierarchicalFoodItem = {
      id: bItem.id,
      busy_item_id: bItem.busy_item_id,
      name: rawName,
      category: cat,
      subcategory: subcategory,
      description: matchedPreset?.description || `${rawName} freshly prepared to order.`,
      price: bItem.price,
      is_vegetarian: bItem.is_vegetarian ?? (matchedPreset ? matchedPreset.is_vegetarian : false),
      image_url: imageUrl,
      is_available: bItem.is_available ?? true,
      tax_rate: bItem.tax_rate ?? matchedPreset?.tax_rate ?? 5,
      discount: bItem.discount ?? matchedPreset?.discount ?? 0,
      is_popular: matchedPreset?.is_popular ?? false,
      variants: variants,
    };

    itemMap.set(key, newItem);
  }

  // 4. Also apply any custom / user edited items from localStorage
  const customItems = getCustomFoodItems();
  for (const cItem of customItems) {
    itemMap.set(cItem.name.toLowerCase().trim(), { ...cItem });
  }

  // 5. Filter out any locally deleted items
  try {
    const deletedItems: string[] = JSON.parse(localStorage.getItem(FOOD_ITEM_DELETED_KEY) || "[]");
    for (const del of deletedItems) {
      itemMap.delete(del.toLowerCase());
    }
  } catch {}

  const allItems = Array.from(itemMap.values());

  // 6. Build categories map
  const categoriesMap = new Map<string, HierarchicalCategory>();

  // Map of all known categories (default + custom)
  const defaultCatsMap = new Map<string, HierarchicalCategory>();
  for (const cat of DEFAULT_CATEGORIES) {
    defaultCatsMap.set(cat.name.toLowerCase().trim(), {
      ...cat,
      subcategories: [...cat.subcategories],
    });
  }

  const customCats = getCustomCategories();
  for (const cCat of customCats) {
    defaultCatsMap.set(cCat.name.toLowerCase().trim(), { ...cCat });
  }

  if (backendItems.length === 0) {
    for (const [k, v] of defaultCatsMap.entries()) {
      categoriesMap.set(k, v);
    }
  } else {
    for (const item of allItems) {
      const catKey = item.category.toLowerCase().trim();
      if (!categoriesMap.has(catKey)) {
        const preset = defaultCatsMap.get(catKey);
        if (preset) {
          categoriesMap.set(catKey, {
            ...preset,
            subcategories: [...preset.subcategories],
          });
        } else {
          categoriesMap.set(catKey, {
            id: `cat_${catKey}`,
            name: item.category,
            image_url: resolveFoodImage(item.name, item.category),
            subcategories: [],
          });
        }
      }

      // Ensure the category has this item's subcategory registered
      const currentCat = categoriesMap.get(catKey);
      if (currentCat && item.subcategory && item.subcategory !== "General") {
        const subExists = currentCat.subcategories.some(
          (s) => s.name.toLowerCase().trim() === item.subcategory.toLowerCase().trim()
        );
        if (!subExists) {
          currentCat.subcategories.push({
            id: `sub_${catKey}_${item.subcategory.toLowerCase().replace(/\s+/g, "_")}`,
            name: item.subcategory,
            image_url: item.image_url,
          });
        }
      }
    }
  }

  // Filter out any locally deleted categories
  try {
    const deletedList: string[] = JSON.parse(localStorage.getItem(CATEGORY_DELETED_KEY) || "[]");
    for (const del of deletedList) {
      categoriesMap.delete(del.toLowerCase());
    }
  } catch {}

  return {
    categories: Array.from(categoriesMap.values()),
    items: allItems,
  };
}
