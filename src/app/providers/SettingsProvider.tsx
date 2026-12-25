import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Settings } from "../../entities/settings";
import { changeSettings, defaultSettings, loadSettings, saveSettings } from "../../entities/settings";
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
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    void loadSettings().then((loaded) => {
      setSettings(loaded);
      setSettled(true);
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = changeSettings(current, patch);
      void saveSettings(next);
      return next;
    });
  }, []);

  // Spoken replies use the engine and voice chosen in Settings.
  useEffect(() => {
    configureSpeech({ engine: settings.ttsEngine ?? "kokoro", kokoroVoice: settings.kokoroVoice || "bm_george" });
  }, [settings.ttsEngine, settings.kokoroVoice]);

  // Disk backup follows the folder and switch in Settings.
  useEffect(() => {
    configureBackup({ enabled: settings.backupEnabled ?? true, dir: settings.backupDir || "~/SolveOutLoud", settled });
  }, [settings.backupEnabled, settings.backupDir, settled]);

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
