import type { Settings } from "../model/types";
import { LOCAL_AI, LOCAL_KEY_PLACEHOLDER } from "../../../shared/lib/ai/localMode";

// In local mode the app needs no API keys, but parts of it only run AI features
// when a key is set. Fill the key fields with a placeholder in memory and never
// save the placeholder.
function withLocalKeys(settings: Settings): Settings {
  if (!LOCAL_AI) return settings;
  return {
    ...settings,
    openRouterApiKey: settings.openRouterApiKey || LOCAL_KEY_PLACEHOLDER,
    geminiApiKey: settings.geminiApiKey || LOCAL_KEY_PLACEHOLDER,
  };
}

function withoutLocalKeys(settings: Settings): Settings {
  if (!LOCAL_AI) return settings;
  return {
    ...settings,
    openRouterApiKey:
      settings.openRouterApiKey === LOCAL_KEY_PLACEHOLDER ? "" : settings.openRouterApiKey,
    geminiApiKey: settings.geminiApiKey === LOCAL_KEY_PLACEHOLDER ? "" : settings.geminiApiKey,
  };
}

// Settings are saved whole, old defaults included. Move the defaults that have changed since over.
function withNewDefaults(settings: Settings): Settings {
  // The first Kokoro default (af_heart) was replaced by the interviewer's British voice.
  let next = settings.kokoroVoice === "af_heart" ? { ...settings, kokoroVoice: "bm_george" } : settings;
  // The hands-free pause defaulted to 1.2 s, then 0.8 s (too short: it cut people off); now 2 s.
  if (next.conversationSilenceMs === 1200 || next.conversationSilenceMs === 800) {
    next = { ...next, conversationSilenceMs: 2000 };
  }
  // The interviewer used to be called Jarvis. Only the first load renames him, so you can still pick that name yourself.
  if (!next.interviewerRenamed) {
    next = { ...next, interviewerRenamed: true, interviewerName: next.interviewerName === "Jarvis" ? "Hobbs" : next.interviewerName };
  }
  // Stopping when you talk over him used to be off by default. Switch it on once; turning it off again sticks.
  if (!next.bargeInOffered) next = { ...next, bargeInOffered: true, conversationBargeIn: true };
  return next;
}

export async function loadSettings(): Promise<Settings> {
  return withLocalKeys(withNewDefaults(await window.settingsAPI.load()));
}

export async function saveSettings(settings: Settings): Promise<void> {
  return window.settingsAPI.save(withoutLocalKeys(settings));
}
