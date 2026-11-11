import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import * as SQLite from 'expo-sqlite';

import { FoodItemSchema, MealDraftSchema, type FoodItem } from './nutrition';

export type Meal = {
  id: number;
  title: string;
  items: FoodItem[];
  loggedAt: string;
  photoUri: string | null;
};

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function database() {
  databasePromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('calfit.db');
    try {
      await db.execAsync(`
      CREATE TABLE IF NOT EXISTS meals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        items TEXT NOT NULL,
        logged_at TEXT NOT NULL,
        photo_uri TEXT
      );
      CREATE TABLE IF NOT EXISTS food_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        portion TEXT NOT NULL,
        calories INTEGER NOT NULL,
        protein REAL NOT NULL,
        carbs REAL NOT NULL,
        fat REAL NOT NULL
      );
      CREATE TABLE IF NOT EXISTS profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        age INTEGER,
        gender TEXT,
        height_cm REAL,
        weight_kg REAL,
        activity TEXT,
        goal TEXT NOT NULL DEFAULT 'awareness',
        diet TEXT,
        calories INTEGER NOT NULL DEFAULT 2000,
        protein INTEGER NOT NULL DEFAULT 120,
        carbs INTEGER NOT NULL DEFAULT 225,
        fat INTEGER NOT NULL DEFAULT 67,
        onboarding_complete INTEGER NOT NULL DEFAULT 0
      );
      INSERT OR IGNORE INTO profile (id) VALUES (1);
      `);
      const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      if ((version?.user_version ?? 0) < 1) {
        await db.withTransactionAsync(async () => {
          const legacy = await db.getFirstAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='food_entries'");
          const meals = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) as count FROM meals');
          if (legacy && !meals?.count) {
            const entries = await db.getAllAsync<{ name: string; calories: number; protein: number; carbs: number; fat: number; logged_at: string }>('SELECT name, calories, protein, carbs, fat, logged_at FROM food_entries');
            for (const entry of entries) {
              const parsedDate = new Date(typeof entry.logged_at === 'string' ? entry.logged_at.replace(' ', 'T') : NaN);
              const draft = MealDraftSchema.safeParse({ title: entry.name, items: [{ name: entry.name, portion: '1 serving', quantity: 1, calories: entry.calories, protein: entry.protein, carbs: entry.carbs, fat: entry.fat }] });
              if (!draft.success || Number.isNaN(parsedDate.getTime())) {
                console.warn('Skipped an unreadable legacy food entry; original data retained.');
                continue;
              }
              await db.runAsync('INSERT INTO meals (title, items, logged_at) VALUES (?, ?, ?)', draft.data.title, JSON.stringify(draft.data.items), parsedDate.toISOString());
            }
          }
          await db.execAsync('PRAGMA user_version = 1');
        });
      }
      return db;
    } catch (error) {
      try { await db.closeAsync(); }
      catch { console.warn('Unable to close food journal after initialization failed.'); }
      throw error;
    }
  })().catch((error) => {
    databasePromise = undefined;
    throw error;
  });
  return databasePromise;
}

export async function getMeals(date = new Date()) {
  const db = await database();
  const localDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const rows = await db.getAllAsync<{ id: number; title: string; items: string; loggedAt: string; photoUri: string | null }>(
    `SELECT id, title, items, logged_at AS loggedAt, photo_uri AS photoUri
     FROM meals WHERE date(logged_at, 'localtime') = ? ORDER BY logged_at ASC`, localDate,
  );
  const meals: Meal[] = [];
  for (const row of rows) {
    try {
      const draft = MealDraftSchema.parse({ title: row.title, items: JSON.parse(row.items) });
      if (!Number.isSafeInteger(row.id) || row.id <= 0 || !Number.isFinite(new Date(row.loggedAt).getTime())) throw new Error('Invalid meal identity');
      meals.push({ ...row, title: draft.title, items: draft.items });
    } catch {
      console.warn(`Skipped unreadable meal ${row.id}; stored data retained.`);
    }
  }
  if (rows.length && !meals.length) throw new Error('Saved meals could not be read. Stored data has not been changed.');
  return meals;
}

let photoSequence = 0;

export async function saveMeal(title: string, items: FoodItem[], photoUri: string | null = null) {
  const draft = MealDraftSchema.parse({ title, items });
  const db = await database();
  // Web picker URLs are analysis-only until durable browser photo storage exists.
  let savedPhoto: string | null = null;
  let photoFile: File | undefined;
  try {
    if (photoUri && Platform.OS !== 'web') {
      const directory = new Directory(Paths.document, 'meal-photos');
      directory.create({ idempotent: true, intermediates: true });
      const extension = /\.(jpe?g|png|webp|heic|heif)(?:[?#].*)?$/i.exec(photoUri)?.[1].toLowerCase() ?? 'image';
      let destination: File;
      do { destination = new File(directory, `${Date.now()}-${photoSequence++}.${extension}`); }
      while (destination.exists);
      destination.create();
      photoFile = destination;
      await new File(photoUri).copy(destination, { overwrite: true });
      savedPhoto = destination.uri;
    }
    const loggedAt = new Date().toISOString();
    const result = await db.runAsync(
      'INSERT INTO meals (title, items, logged_at, photo_uri) VALUES (?, ?, ?, ?)',
      draft.title, JSON.stringify(draft.items), loggedAt, savedPhoto,
    );
    // The insert is committed: refresh, widgets and food memory belong outside this promise.
    return { id: result.lastInsertRowId, title: draft.title, items: draft.items, loggedAt, photoUri: savedPhoto } satisfies Meal;
  } catch (error) {
    try { if (photoFile?.exists) photoFile.delete(); }
    catch { console.warn('Unable to remove an uncommitted meal photo.'); }
    throw error;
  }
}

export async function deleteMeal(id: number) {
  const db = await database();
  const meal = await db.getFirstAsync<{ photoUri: string | null }>('SELECT photo_uri AS photoUri FROM meals WHERE id = ?', id);
  await db.runAsync('DELETE FROM meals WHERE id = ?', id);
  if (meal?.photoUri && Platform.OS !== 'web') {
    try {
      const directory = new Directory(Paths.document, 'meal-photos');
      const prefix = `${directory.uri.replace(/\/$/, '')}/`;
      const uri = meal.photoUri;
      if (!uri.startsWith(prefix) || !/^\d+(?:-\d+)?\.(jpe?g|png|webp|heic|heif|image)$/i.test(uri.slice(prefix.length))) return;
      const shared = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM meals WHERE photo_uri = ?', uri);
      if (shared?.count !== 0) return;
      const photo = new File(uri);
      if (photo.exists) photo.delete();
    } catch { console.warn('Meal deleted, but its owned photo could not be removed.'); }
  }
}

export async function rememberFood(item: FoodItem) {
  const food = FoodItemSchema.parse(item);
  const db = await database();
  await db.runAsync(
    `INSERT INTO food_memory (name, portion, calories, protein, carbs, fat) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET portion=excluded.portion, calories=excluded.calories,
     protein=excluded.protein, carbs=excluded.carbs, fat=excluded.fat`,
    food.name.toLowerCase(), food.portion, food.calories, food.protein, food.carbs, food.fat,
  );
}

export async function getFoodMemory() {
  const rows = await (await database()).getAllAsync<unknown>('SELECT name, portion, 1 AS quantity, calories, protein, carbs, fat FROM food_memory ORDER BY name');
  return rows.flatMap((row) => {
    const food = FoodItemSchema.safeParse(row);
    return food.success ? [food.data] : [];
  });
}

export type Profile = { age: number | null; gender: string | null; height_cm: number | null; weight_kg: number | null; activity: string | null; goal: string; diet: string | null; calories: number; protein: number; carbs: number; fat: number; onboarding_complete: number };
export async function getProfile() {
  return (await database()).getFirstAsync<Profile>('SELECT * FROM profile WHERE id = 1');
}
export async function saveProfile(profile: Pick<Profile, 'age' | 'gender' | 'height_cm' | 'weight_kg' | 'activity' | 'goal' | 'diet' | 'calories' | 'protein' | 'carbs' | 'fat'> & { onboarding_complete?: number }) {
  const db = await database();
  await db.runAsync(
    `UPDATE profile SET age=?, gender=?, height_cm=?, weight_kg=?, activity=?, goal=?, diet=?,
     calories=?, protein=?, carbs=?, fat=?, onboarding_complete=COALESCE(?, onboarding_complete) WHERE id=1`,
    profile.age, profile.gender, profile.height_cm, profile.weight_kg, profile.activity, profile.goal,
    profile.diet, profile.calories, profile.protein, profile.carbs, profile.fat, profile.onboarding_complete ?? null,
  );
}
