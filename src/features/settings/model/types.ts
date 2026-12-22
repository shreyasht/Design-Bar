import type { Settings } from "../../../entities/settings/model/types";
import { LOCAL_AI } from "../../../shared/lib/ai/localMode";

export type { Settings } from "../../../entities/settings/model/types";
export { defaultSettings } from "../../../entities/settings/model/types";

export type SettingsValidationError = {
  field: keyof Settings;
  message: string;
};

export function validateSettings(settings: Settings): SettingsValidationError[] {
  const errors: SettingsValidationError[] = [];

  // Local mode uses Claude Code and Whisper on this computer, so no keys are needed.
  if (LOCAL_AI) return errors;

  if (!settings.openRouterApiKey.trim()) {
    errors.push({ field: "openRouterApiKey", message: "OpenRouter API key is required" });
  }
  if (!settings.geminiApiKey.trim()) {
    errors.push({ field: "geminiApiKey", message: "Gemini API key is required" });
  }

  return errors;
}

