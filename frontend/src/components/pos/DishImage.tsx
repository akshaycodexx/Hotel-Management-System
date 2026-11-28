import { useState, useEffect } from "react";
import { resolveDishImageUrl } from "../../utils/foodImageMap";
import { Utensils, Coffee, Flame } from "lucide-react";
import { clsx } from "clsx";

interface DishImageProps {
  name: string;
  category?: string;
  imageUrl?: string | null;
  isVegetarian?: boolean;
  className?: string;
  imgClassName?: string;
}

export default function DishImage({
  name,
  category,
  imageUrl,
  isVegetarian = true,
  className = "",
  imgClassName = "w-full h-full object-contain p-1 group-hover:scale-105 transition-transform duration-200",
}: DishImageProps) {
  const resolved = resolveDishImageUrl({ name, category, image_url: imageUrl });
  const [imgSrc, setImgSrc] = useState<string | null>(resolved);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const next = resolveDishImageUrl({ name, category, image_url: imageUrl });
    setImgSrc(next);
    setHasError(false);
  }, [name, category, imageUrl]);

  if (imgSrc && !hasError) {
    return (
      <div className={clsx("relative w-full h-full flex items-center justify-center overflow-hidden bg-[#FFFFFF]", className)}>
        <img
          src={imgSrc}
          alt={name}
          className={imgClassName}
          loading="lazy"
          onError={() => {
            setHasError(true);
          }}
        />
      </div>
    );
  }

  // Graceful visual plate fallback when no photo file is found on disk
  const isDrink = /chai|tea|coffee|soda|drink|pepsi|water|beverage/i.test(`${name} ${category}`);
  const isSpicy = /chicken|spicy|tikka|biryani|curry/i.test(`${name} ${category}`);

  return (
    <div
      className={clsx(
        "relative w-full h-full flex flex-col items-center justify-center gap-1 select-none bg-[#FFFFFF]",
        className
      )}
    >
      <div
        className={clsx(
          "w-10 h-10 rounded-full flex items-center justify-center shadow-2xs border",
          isVegetarian
            ? "bg-emerald-50 border-emerald-100 text-emerald-600"
            : "bg-rose-50 border-rose-100 text-rose-600"
        )}
      >
        {isDrink ? (
          <Coffee className="w-5 h-5" />
        ) : isSpicy ? (
          <Flame className="w-5 h-5" />
        ) : (
          <Utensils className="w-5 h-5" />
        )}
      </div>
      <span className="text-[10px] font-bold text-[#64748B] tracking-tight">
        {name.split(" ")[0]}
      </span>
    </div>
  );
}
