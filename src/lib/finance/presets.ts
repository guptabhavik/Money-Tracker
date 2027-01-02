import { z } from "zod";
import { MAX_AMOUNT, MAX_NOTE, MAX_PRESETS, MAX_PRESET_LABEL } from "./backup";
import { fromCents, parsePositiveAmount, toCents } from "./calc";
import type { QuickPreset } from "./types";

export { MAX_PRESETS, MAX_PRESET_LABEL };
export const PRESETS_SETTING_KEY = "presets";

const presetSchema = z.object({
  id: z.string().min(1).max(100),
  label: z.string().trim().min(1).max(MAX_PRESET_LABEL),
  amount: z.number().positive().max(MAX_AMOUNT),
  categoryId: z.string().min(1).max(100),
  note: z.string().trim().max(MAX_NOTE).optional(),
});

const presetsListSchema = z.array(presetSchema).max(MAX_PRESETS);

/** Reads stored presets safely; malformed or corrupted values fall back to an empty list. */
export function parsePresets(raw: string | undefined): QuickPreset[] {
  if (!raw) return [];
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return [];
  }
  const result = presetsListSchema.safeParse(parsedJson);
  if (!result.success) return [];
  const seen = new Set<string>();
  const out: QuickPreset[] = [];
  for (const item of result.data) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const roundedAmount = fromCents(toCents(item.amount));
    const preset: QuickPreset = {
      id: item.id,
      label: item.label,
      amount: roundedAmount,
      categoryId: item.categoryId,
    };
    if (item.note) preset.note = item.note;
    out.push(preset);
  }
  return out;
}

export function serializePresets(presets: readonly QuickPreset[]): string {
  const clean = presets.slice(0, MAX_PRESETS).map((p) => {
    const out: QuickPreset = {
      id: p.id,
      label: p.label.trim().slice(0, MAX_PRESET_LABEL),
      amount: fromCents(toCents(p.amount)),
      categoryId: p.categoryId,
    };
    const trimmedNote = p.note?.trim().slice(0, MAX_NOTE);
    if (trimmedNote) out.note = trimmedNote;
    return out;
  });
  return JSON.stringify(clean);
}

export type PresetValidationResult =
  | { ok: true; preset: QuickPreset }
  | { ok: false; error: string };

/** Validates user input from the quick-add preset form. */
export function validatePresetInput(input: {
  id: string;
  label: string;
  amountRaw: string;
  categoryId: string;
  noteRaw?: string;
}): PresetValidationResult {
  const label = input.label.trim().slice(0, MAX_PRESET_LABEL);
  if (!label) return { ok: false, error: "Enter a short label for the preset." };

  const amount = parsePositiveAmount(input.amountRaw, MAX_AMOUNT);
  if (amount === null) return { ok: false, error: "Enter an amount above 0." };

  const categoryId = input.categoryId.trim();
  if (!categoryId) return { ok: false, error: "Choose a category." };

  const note = input.noteRaw?.trim().slice(0, MAX_NOTE);
  const preset: QuickPreset = { id: input.id, label, amount, categoryId };
  if (note) preset.note = note;
  return { ok: true, preset };
}
