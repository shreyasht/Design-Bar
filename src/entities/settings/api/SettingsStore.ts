import { defaultSettings, type Settings } from "../model/types";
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

const KEYS = Object.keys(defaultSettings) as (keyof Settings)[];

/** A copy of `settings` in which each key that `from` answers for has that value. */
function replace(settings: Settings, from: (key: keyof Settings) => unknown): Settings {
  return { ...settings, ...Object.fromEntries(KEYS.map((key) => [key, from(key)])) };
}

// Settings used to be saved whole, old defaults included. Move the defaults that have changed since over.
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
  // The app used to be called Design Bar. Unless you changed it, its backup folder is the default,
  // so your config file can still set it. The server keeps using the old folder if it's there.
  if (next.backupDir === "~/DesignBar") next = { ...next, backupDir: defaultSettings.backupDir };
  return next;
}

/** Your own choices first, then your config file, then the defaults. */
function resolve(saved: Settings, file: Partial<Settings>): Settings {
  let own = saved;
  let { chosen } = saved;
  if (!chosen) {
    // Saved before choices were kept: what's neither the default nor what the file says must be a choice.
    own = withNewDefaults(saved);
    chosen = KEYS.filter((key) => own[key] !== defaultSettings[key] && own[key] !== file[key]);
  }
  const picked = new Set(chosen);
  return { ...replace(own, (key) => (picked.has(key) ? own[key] : (file[key] ?? defaultSettings[key]))), chosen };
}

/** Local mode: personal settings from solve-out-loud.config.json (not in git). */
async function loadConfigFile(): Promise<Partial<Settings>> {
  if (!LOCAL_AI) return {};
  try {
    const response = await fetch("/api/config");
    if (!response.ok) return {};
    return ((await response.json()) as { settings?: Partial<Settings> }).settings ?? {};
  } catch {
    return {}; // no config; built-in defaults stay
  }
}

export async function loadSettings(): Promise<Settings> {
  const [saved, file] = await Promise.all([window.settingsAPI.load(), loadConfigFile()]);
  // The app's name used to be a setting. It may still be in what was saved.
  delete (saved as { appName?: string }).appName;
  return withLocalKeys(resolve(saved, file));
}

/** What you change in the app is your choice from then on, also when it's the same as the default. */
export function changeSettings(settings: Settings, patch: Partial<Settings>): Settings {
  const chosen = new Set([...(settings.chosen ?? []), ...(Object.keys(patch) as (keyof Settings)[])]);
  return { ...settings, ...patch, chosen: [...chosen] };
}

/** Saves your choices. What came from the config file stays there, so changing the file still works. */
export async function saveSettings(settings: Settings): Promise<void> {
  const picked = new Set(settings.chosen);
  return window.settingsAPI.save(withoutLocalKeys(replace(settings, (key) => (picked.has(key) ? settings[key] : defaultSettings[key]))));
}
