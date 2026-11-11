import { z } from 'zod';

export const FoodItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  portion: z.string().trim().min(1).max(120),
  quantity: z.number().min(0.25).max(20).default(1),
  calories: z.number().int().min(0).max(5000),
  protein: z.number().min(0).max(500),
  carbs: z.number().min(0).max(1000),
  fat: z.number().min(0).max(500),
});

export const MealDraftSchema = z.object({
  title: z.string().trim().min(1).max(120),
  items: z.array(FoodItemSchema).min(1).max(20),
  note: z.string().max(240).optional(),
});

export type FoodItem = z.infer<typeof FoodItemSchema>;
export type MealDraft = z.infer<typeof MealDraftSchema>;

export const GOALS = { calories: 2000, protein: 120, carbs: 225, fat: 67 };
export const totals = (items: FoodItem[]) => {
  const total = items.reduce((sum, item) => ({
    calories: sum.calories + item.calories * item.quantity,
    protein: sum.protein + item.protein * item.quantity,
    carbs: sum.carbs + item.carbs * item.quantity,
    fat: sum.fat + item.fat * item.quantity,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
  return { ...total, calories: Math.round(total.calories) };
};
