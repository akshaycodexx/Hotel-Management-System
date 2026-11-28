/**
 * Local food image mapper for Restaurant Management System (POS & Menu).
 * 100% OFFLINE - Served directly from /images/food/.
 */

export interface DishImageMatcher {
  keywords: string[];
  localPath: string;
}

export const LOCAL_FOOD_PRESETS: DishImageMatcher[] = [
  // Biryani & Rice
  { keywords: ["mutton biryani", "gosht biryani"], localPath: "/images/food/mutton-biryani.jpg" },
  { keywords: ["egg biryani", "anda biryani"], localPath: "/images/food/egg-biryani.jpg" },
  { keywords: ["veg biryani", "vegetable biryani", "paneer biryani"], localPath: "/images/food/veg-biryani.jpg" },
  { keywords: ["chicken biryani", "biryani", "pulao"], localPath: "/images/food/chicken-biryani.jpg" },

  // Chicken & Starters
  { keywords: ["tandoori chicken", "tandoori"], localPath: "/images/food/tandoori.jpg" },
  { keywords: ["kabab", "kebab", "seekh"], localPath: "/images/food/kabab.jpg" },
  { keywords: ["chicken fry", "fry"], localPath: "/images/food/fry.jpg" },
  { keywords: ["gravy", "curry gravy", "butter gravy"], localPath: "/images/food/gravy.jpg" },
  { keywords: ["chicken", "murgh", "tikka"], localPath: "/images/food/chicken-dish.jpg" },

  // Curries & Gravies
  { keywords: ["curries", "curry", "paneer butter", "dal makhani", "korma"], localPath: "/images/food/curries.jpg" },

  // Rotis & Breads
  { keywords: ["butter roti", "butter naan"], localPath: "/images/food/butter-roti.jpg" },
  { keywords: ["roti", "chapati", "naan", "paratha", "kulcha"], localPath: "/images/food/roti.jpg" },

  // Desserts & Ice Cream
  { keywords: ["vanilla ice cream", "vanilla"], localPath: "/images/food/vanilla-ice-cream.jpg" },
  { keywords: ["ice cream", "icecream", "sundae", "kulfi", "dessert"], localPath: "/images/food/ice-cream.jpg" },

  // Fast Food & Snacks
  { keywords: ["pizza", "margherita"], localPath: "/images/food/pizza.jpg" },
  { keywords: ["snacks", "fries", "french fries", "burger", "sandwich"], localPath: "/images/food/snacks.jpg" },
  { keywords: ["chinese", "chowmin", "chowmein", "noodle", "hakka", "manchurian"], localPath: "/images/food/chinese.jpg" },
  { keywords: ["pasta", "macaroni", "spaghetti"], localPath: "/images/food/pasta.jpg" },

  // Drinks & Beverages
  { keywords: ["pepsi", "coke", "coca cola", "cola", "thums up", "sprite", "fanta", "cold drink"], localPath: "/images/food/pepsi-cold-drink.jpg" },
  { keywords: ["lemon soda", "fresh lime", "nimbu soda", "soda"], localPath: "/images/food/lemon-soda.jpg" },
  { keywords: ["cutting chai", "tapri chai"], localPath: "/images/food/cutting-chai.jpg" },
  { keywords: ["masala chai", "chai", "tea"], localPath: "/images/food/masala-chai.jpg" },
  { keywords: ["filter coffee", "south indian coffee"], localPath: "/images/food/filter-coffee.jpg" },
  { keywords: ["cold coffee", "iced coffee", "frappe"], localPath: "/images/food/cold-coffee.jpg" },
  { keywords: ["coffee", "cappuccino", "latte", "espresso"], localPath: "/images/food/cold-coffee.jpg" },
  { keywords: ["drinks", "beverage", "juice", "shake"], localPath: "/images/food/drinks.jpg" },
  { keywords: ["bisleri", "water", "mineral water", "kinley", "aquafina"], localPath: "/images/food/bisleri-water.jpg" },

  // Fallback
  { keywords: ["others", "special", "combo", "thali"], localPath: "/images/food/others.jpg" },
];

/**
 * Returns the best local food image for a dish.
 */
export function resolveDishImageUrl(
  dish: { name?: string; category?: string; image_url?: string | null }
): string {
  if (dish.image_url && dish.image_url.trim() !== "") {
    return dish.image_url.trim();
  }

  const nameLower = (dish.name || "").toLowerCase();
  const catLower = (dish.category || "").toLowerCase();
  const combined = `${nameLower} ${catLower}`.trim();

  for (const preset of LOCAL_FOOD_PRESETS) {
    for (const kw of preset.keywords) {
      if (combined.includes(kw)) {
        return preset.localPath;
      }
    }
  }

  return "/images/food/others.jpg";
}
