import type { Meal } from './food-log';

export type LoggedDay = { date: Date; meals: Meal[] };

// Calendar arithmetic, not 24-hour offsets: local days can cross DST changes.
export function weekDates(today = new Date()): Date[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index, 12));
}

export function summarizeWeek(days: LoggedDay[]) {
  let loggedDays = 0;
  let calories = 0;
  let protein = 0;
  const foods = new Map<string, { name: string; protein: number; quantity: number }>();
  for (const day of days) {
    if (!day.meals.length) continue;
    loggedDays += 1;
    for (const meal of day.meals) {
      for (const item of meal.items) {
        calories += item.calories * item.quantity;
        protein += item.protein * item.quantity;
        const key = item.name.trim().toLocaleLowerCase();
        const food = foods.get(key) ?? { name: item.name.trim(), protein: 0, quantity: 0 };
        food.protein += item.protein * item.quantity;
        food.quantity += item.quantity;
        foods.set(key, food);
      }
    }
  }
  return {
    loggedDays,
    average: loggedDays ? { calories: calories / loggedDays, protein: protein / loggedDays } : null,
    contributors: [...foods.values()].filter((food) => food.protein > 0)
      .sort((a, b) => b.protein - a.protein || a.name.localeCompare(b.name)).slice(0, 3),
  };
}
