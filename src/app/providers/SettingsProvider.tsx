import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Settings } from "../../entities/settings";
import { defaultSettings, loadSettings, saveSettings } from "../../entities/settings";
import { configureSpeech } from "../../shared/lib/audio/speech";
import { configureBackup } from "../../shared/lib/storage/diskBackup";
import { LOCAL_AI, configureLocalModels } from "../../shared/lib/ai/localMode";

type SettingsContextValue = {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
};

const SettingsContext = createContext<SettingsContextValue>({
  settings: defaultSettings,
  updateSettings: () => {},
});

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);

  useEffect(() => {
    void loadSettings().then(async (loaded) => {
      setSettings(loaded);
      // Local mode: personal defaults from solve-out-loud.config.json (not in git)
      // fill in any setting that's still at its built-in default.
      if (!LOCAL_AI) return;
      try {
        const response = await fetch("/api/config");
        if (!response.ok) return;
        const { settings: overrides } = (await response.json()) as { settings?: Partial<Settings> };
        if (!overrides) return;
        setSettings((current) => {
          const next = { ...current };
          for (const [key, value] of Object.entries(overrides) as [keyof Settings, never][]) {
            if (key in defaultSettings && current[key] === defaultSettings[key]) next[key] = value;
          }
          return next;
        });
      } catch {
        // no config; built-in defaults stay
      }
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  // Spoken replies use the engine and voice chosen in Settings.
  useEffect(() => {
    configureSpeech({ engine: settings.ttsEngine ?? "kokoro", kokoroVoice: settings.kokoroVoice || "bm_george" });
  }, [settings.ttsEngine, settings.kokoroVoice]);

  useEffect(() => {
    document.title = settings.appName || "Solve Out Loud";
  }, [settings.appName]);

  // Disk backup follows the folder and switch in Settings.
  useEffect(() => {
    configureBackup({ enabled: settings.backupEnabled ?? true, dir: settings.backupDir || "~/SolveOutLoud" });
  }, [settings.backupEnabled, settings.backupDir]);

  // Local mode: the app's fast model is the interviewer, its smart model the judge.
  useEffect(() => {
    if (LOCAL_AI) configureLocalModels({
        fastId: settings.fastModel,
        smartId: settings.smartModel,
        interviewer: settings.localInterviewerModel?.trim() ?? "",
        judge: settings.localJudgeModel?.trim() ?? "",
      });
  }, [settings.fastModel, settings.smartModel, settings.localInterviewerModel, settings.localJudgeModel]);

  const value = useMemo(() => ({ settings, updateSettings }), [settings, updateSettings]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  return useContext(SettingsContext);
}
