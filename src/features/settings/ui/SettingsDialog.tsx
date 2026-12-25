import { useEffect, useState } from "react";
import { Cpu, HardDrive, Key, Target, ToggleLeft } from "lucide-react";
import { ErrorBanner } from "../../../shared/components/ErrorBanner";
import { Button } from "../../../shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../shared/components/ui/dialog";
import { Input } from "../../../shared/components/ui/input";
import type { Settings, SettingsValidationError } from "../model/types";
import { validateSettings } from "../model/types";
import { LOCAL_AI, fetchLocalAiInfo, type LocalAiInfo } from "../../../shared/lib/ai/localMode";
import {
  normalizeTargetLevel,
  targetLevelLabels,
  type TargetLevel,
} from "../../../entities/settings/model/types";
import {
  configureSpeech,
  isSpeechSupported,
  speakText,
  stopSpeaking,
  useKokoroVoices,
  useSpeechVoices,
} from "../../../shared/lib/audio/speech";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  onUpdateSettings: (settings: Settings) => void;
};

const KOKORO_ACCENTS: Record<string, string> = { a: "American", b: "British", h: "Indian" };

function kokoroVoiceLabel(id: string): string {
  const [prefix, name = id] = id.split("_");
  const accent = KOKORO_ACCENTS[prefix[0]] ?? prefix[0];
  const gender = prefix[1] === "m" ? "male" : "female";
  const pretty = name.charAt(0).toUpperCase() + name.slice(1);
  return `${pretty} (${accent} ${gender})${id === "bm_george" ? ", default" : ""}`;
}

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  onUpdateSettings,
}: SettingsDialogProps) {
  const [form, setForm] = useState<Settings>(settings);
  const voices = useSpeechVoices();
  const kokoroVoices = useKokoroVoices();
  const [errors, setErrors] = useState<SettingsValidationError[]>([]);
  // Local mode: which AI tool the server runs, and its default models.
  const [aiInfo, setAiInfo] = useState<LocalAiInfo | null>(null);
  useEffect(() => {
    if (LOCAL_AI && open) void fetchLocalAiInfo().then(setAiInfo);
  }, [open]);

  useEffect(() => {
    if (open) {
      setForm(settings);
      setErrors([]);
    }
  }, [open, settings]);

  function getFieldError(field: keyof Settings): string | undefined {
    return errors.find((e) => e.field === field)?.message;
  }

  function handleSave() {
    const validationErrors = validateSettings(form);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }
    onUpdateSettings(form);
    onOpenChange(false);
  }

  function patch<K extends keyof Settings>(key: K, value: Settings[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => prev.filter((e) => e.field !== key));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="settings-dialog" showClose>
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>Configure API keys, models, and feature toggles.</DialogDescription>
          {errors.length > 0 && (
            <ErrorBanner
              message={
                errors.length === 1 ? errors[0].message : "Please resolve the highlighted field errors below."
              }
            />
          )}
        </DialogHeader>

        {LOCAL_AI ? (
          <section className="settings-section">
            <div className="settings-section-heading">
              <Key size={14} />
              <span>AI provider</span>
            </div>
            <p className="settings-field-hint">
              Local mode: {aiInfo?.label ?? "your AI tool"} on this computer answers the interviewer,
              questions and judge, and Whisper on this computer transcribes your voice. No API keys are needed.
            </p>
          </section>
        ) : (
          <section className="settings-section">
            <div className="settings-section-heading">
              <Key size={14} />
              <span>API Keys</span>
            </div>
            <label className="settings-field">
              OpenRouter API Key
              <Input
                type="password"
                placeholder="sk-or-..."
                value={form.openRouterApiKey}
                onChange={(e) => patch("openRouterApiKey", e.target.value)}
                className={getFieldError("openRouterApiKey") ? "input--error" : ""}
              />
              {getFieldError("openRouterApiKey") && (
                <span className="settings-field-error">{getFieldError("openRouterApiKey")}</span>
              )}
              <span className="settings-field-hint">Used for judge, question gen, and chatbot</span>
            </label>
            <label className="settings-field">
              Gemini API Key
              <Input
                type="password"
                placeholder="AIza..."
                value={form.geminiApiKey}
                onChange={(e) => patch("geminiApiKey", e.target.value)}
                className={getFieldError("geminiApiKey") ? "input--error" : ""}
              />
              {getFieldError("geminiApiKey") && (
                <span className="settings-field-error">{getFieldError("geminiApiKey")}</span>
              )}
              <span className="settings-field-hint">Used for audio transcription via Google AI</span>
            </label>
          </section>
        )}

        <section className="settings-section">
          <div className="settings-section-heading">
            <Target size={14} />
            <span>Interview</span>
          </div>
          <label className="settings-field">
            Target level
            <select
              className="ui-input"
              value={normalizeTargetLevel(form.targetLevel)}
              onChange={(e) => patch("targetLevel", e.target.value as TargetLevel)}
            >
              {(Object.keys(targetLevelLabels) as TargetLevel[]).map((level) => (
                <option key={level} value={level}>
                  {targetLevelLabels[level]}
                </option>
              ))}
            </select>
            <span className="settings-field-hint">
              The judge grades you against this level&apos;s bar, and the interviewer pitches its
              questions to it.
            </span>
          </label>
          <label className="settings-field">
            App name
            <Input
              value={form.appName}
              maxLength={40}
              onChange={(e) => patch("appName", e.target.value)}
              placeholder="Solve Out Loud"
            />
          </label>
          <label className="settings-field">
            Interviewer&apos;s name
            <Input
              value={form.interviewerName}
              maxLength={30}
              onChange={(e) => patch("interviewerName", e.target.value)}
              placeholder="Hobbs"
            />
          </label>
          <label className="settings-field">
            Interview length (minutes)
            <Input
              type="number"
              min={10}
              max={120}
              step={5}
              value={form.interviewMinutes}
              onChange={(e) => {
                const minutes = Math.round(Number(e.target.value));
                patch("interviewMinutes", Number.isFinite(minutes) && minutes > 0 ? minutes : 45);
              }}
            />
            <span className="settings-field-hint">
              The clock starts with the recording. You can add 45 minutes up to twice during an interview.
            </span>
          </label>
          <div className="settings-toggles">
            <button
              type="button"
              className={`settings-toggle ${form.enableCurveballs ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableCurveballs", !form.enableCurveballs)}
            >
              <span className="settings-toggle-dot" />
              Curveball halfway through
            </button>
            <button
              type="button"
              className={`settings-toggle ${form.enableCanvasNudges ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableCanvasNudges", !form.enableCanvasNudges)}
            >
              <span className="settings-toggle-dot" />
              Nudge me when my diagram or code goes off track
            </button>
            <button
              type="button"
              className={`settings-toggle ${form.enableCodeRunning ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableCodeRunning", !form.enableCodeRunning)}
            >
              <span className="settings-toggle-dot" />
              Let me run my code in coding and low-level design interviews
            </button>
            <button
              type="button"
              className={`settings-toggle ${form.enableAiPartner ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableAiPartner", !form.enableAiPartner)}
            >
              <span className="settings-toggle-dot" />
              Give me an AI partner in low-level design interviews
            </button>
          </div>
        </section>

        {LOCAL_AI ? (
          <section className="settings-section">
            <div className="settings-section-heading">
              <HardDrive size={14} />
              <span>Backups and scorecards</span>
            </div>
            <div className="settings-toggles">
              <button
                type="button"
                className={`settings-toggle ${form.backupEnabled ? "settings-toggle--on" : ""}`}
                onClick={() => patch("backupEnabled", !form.backupEnabled)}
              >
                <span className="settings-toggle-dot" />
                Back up to disk
              </button>
              <button
                type="button"
                className={`settings-toggle ${form.feedbackEnabled ? "settings-toggle--on" : ""}`}
                onClick={() => patch("feedbackEnabled", !form.feedbackEnabled)}
              >
                <span className="settings-toggle-dot" />
                Scorecards to git repo
              </button>
            </div>
            <label className="settings-field">
              Backup folder
              <Input
                value={form.backupDir}
                placeholder="~/SolveOutLoud"
                onChange={(e) => patch("backupDir", e.target.value)}
              />
              <span className="settings-field-hint">
                Every canvas, chat, recording and score is copied here as plain files. Must be inside your home folder.
              </span>
            </label>
            <label className="settings-field">
              Scorecard repo (local clone)
              <Input
                value={form.feedbackRepoPath}
                placeholder="~/my-notes-repo"
                onChange={(e) => patch("feedbackRepoPath", e.target.value)}
              />
            </label>
            <label className="settings-field">
              Folder in that repo
              <Input
                value={form.feedbackFolder}
                placeholder="interview-feedback"
                onChange={(e) => patch("feedbackFolder", e.target.value)}
              />
              <span className="settings-field-hint">
                After each session (finished or not) the judge scores it, and the scorecard is committed and pushed with
                your own git. Nothing is force-pushed.
              </span>
            </label>
          </section>
        ) : null}

        {LOCAL_AI ? (
          <section className="settings-section">
            <div className="settings-section-heading">
              <Cpu size={14} />
              <span>AI models</span>
            </div>
            <p className="settings-field-hint">
              AI tool: <strong>{aiInfo?.label ?? "Claude Code"}</strong>. To switch between Claude Code and Codex, stop
              the app and run <code>npm run setup:codex</code> or <code>npm run setup:claude</code>. Leave a model empty
              to use the tool&apos;s default.
            </p>
            <label className="settings-field">
              Interviewer model
              <Input
                value={form.localInterviewerModel}
                placeholder={aiInfo?.models.interviewer ?? "sonnet"}
                onChange={(e) => patch("localInterviewerModel", e.target.value)}
              />
              <span className="settings-field-hint">Talks with you and writes questions. A fast model keeps replies quick.</span>
            </label>
            <label className="settings-field">
              Judge model
              <Input
                value={form.localJudgeModel}
                placeholder={aiInfo?.models.judge ?? "opus"}
                onChange={(e) => patch("localJudgeModel", e.target.value)}
              />
              <span className="settings-field-hint">
                Scores the session at the end. For Claude Code: sonnet, opus, haiku or a full model name. For Codex: sol,
                astra, terra, luna or a full model name.
              </span>
            </label>
          </section>
        ) : (
        <section className="settings-section">
            <div className="settings-section-heading">
              <Cpu size={14} />
              <span>Models</span>
            </div>
            <div className="settings-field">
              Audio transcription model
              <Input
                value={form.audioModel}
                onChange={(e) => patch("audioModel", e.target.value)}
              />
              <span className="settings-field-hint">Gemini model for audio → text</span>
            </div>
            <label className="settings-field">
              Smart model (reasoning)
              <Input
                value={form.smartModel}
                onChange={(e) => patch("smartModel", e.target.value)}
              />
              <span className="settings-field-hint">Used for judge evaluation</span>
            </label>
            <label className="settings-field">
              Fast model (quick tasks)
              <Input
                value={form.fastModel}
                onChange={(e) => patch("fastModel", e.target.value)}
              />
              <span className="settings-field-hint">Used for question gen and chatbot</span>
            </label>
          </section>
        )}

        <section className="settings-section">
          <div className="settings-section-heading">
            <ToggleLeft size={14} />
            <span>Features</span>
          </div>
          <div className="settings-toggles">
            <button
              type="button"
              className={`settings-toggle ${form.enableAudioRecording ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableAudioRecording", !form.enableAudioRecording)}
            >
              <span className="settings-toggle-dot" />
              Audio Recording
            </button>
            <button
              type="button"
              className={`settings-toggle ${form.enableAudioTranscription ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableAudioTranscription", !form.enableAudioTranscription)}
            >
              <span className="settings-toggle-dot" />
              Audio Transcription
            </button>
            <button
              type="button"
              className={`settings-toggle ${form.enableJudge ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableJudge", !form.enableJudge)}
            >
              <span className="settings-toggle-dot" />
              Judge
            </button>
            <button
              type="button"
              className={`settings-toggle ${form.enableQuestionGen ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableQuestionGen", !form.enableQuestionGen)}
            >
              <span className="settings-toggle-dot" />
              Question Gen
            </button>
            <button
              type="button"
              className={`settings-toggle ${form.enableChatbot ? "settings-toggle--on" : ""}`}
              onClick={() => patch("enableChatbot", !form.enableChatbot)}
            >
              <span className="settings-toggle-dot" />
              Chatbot
            </button>
            {isSpeechSupported() && (
              <button
                type="button"
                className={`settings-toggle ${form.speakReplies ? "settings-toggle--on" : ""}`}
                onClick={() => patch("speakReplies", !form.speakReplies)}
              >
                <span className="settings-toggle-dot" />
                Spoken Replies
              </button>
            )}
          </div>
          <label className="settings-field">
            Hands-free: pause before Hobbs talks (seconds)
            <Input
              type="number"
              min={0.5}
              max={5}
              step={0.1}
              value={(form.conversationSilenceMs / 1000).toString()}
              onChange={(e) => {
                const seconds = Number(e.target.value);
                patch(
                  "conversationSilenceMs",
                  Number.isFinite(seconds) && seconds > 0 ? Math.round(Math.min(5, Math.max(0.5, seconds)) * 1000) : 2000,
                );
              }}
            />
            <span className="settings-field-hint">
              In hands-free mode (headphones button in the chat), Hobbs only starts talking after you&apos;ve been quiet this long.
              He prepares his reply meanwhile, and drops it if you go on. If you end on &quot;um&quot;, &quot;and&quot; or
              &quot;so&quot;, he waits a few seconds more.
            </span>
          </label>
          <label className="settings-field">
            Hands-free: re-ask after silence (seconds)
            <Input
              type="number"
              min={0}
              max={120}
              step={5}
              value={String(form.conversationReaskSeconds ?? 20)}
              onChange={(e) => {
                const seconds = Number(e.target.value);
                patch("conversationReaskSeconds", Number.isFinite(seconds) ? Math.round(Math.min(120, Math.max(0, seconds))) : 20);
              }}
            />
            <span className="settings-field-hint">
              If you stay quiet this long after Hobbs asks something, he asks it once more in other words. 0 turns it off.
            </span>
          </label>
          <label className="settings-field">
            Hands-free: thinking time before a check-in (seconds)
            <Input
              type="number"
              min={0}
              max={600}
              step={15}
              value={String(form.conversationThinkingSeconds ?? 120)}
              onChange={(e) => {
                const seconds = Number(e.target.value);
                patch("conversationThinkingSeconds", Number.isFinite(seconds) ? Math.round(Math.min(600, Math.max(0, seconds))) : 120);
              }}
            />
            <span className="settings-field-hint">
              Say &quot;let me think&quot; or &quot;give me a minute&quot; and Hobbs waits quietly. After this long he checks in
              once, gently. 0 means he never checks in. The interview clock keeps running.
            </span>
          </label>
          <div className="settings-toggles">
            <button
              type="button"
              className={`settings-toggle ${form.conversationBargeIn ? "settings-toggle--on" : ""}`}
              onClick={() => patch("conversationBargeIn", !form.conversationBargeIn)}
            >
              <span className="settings-toggle-dot" />
              Stop Hobbs by talking over him
            </button>
          </div>
          {LOCAL_AI && form.speakReplies && (
            <label className="settings-field">
              Voice engine
              <select
                className="ui-input"
                value={form.ttsEngine}
                onChange={(e) => patch("ttsEngine", e.target.value as Settings["ttsEngine"])}
              >
                <option value="kokoro">Kokoro: natural voice on this computer</option>
                <option value="browser">Browser&apos;s built-in voice</option>
              </select>
              <span className="settings-field-hint">
                {kokoroVoices.length
                  ? "Kokoro is running. If it ever stops, the browser's voice takes over."
                  : "Kokoro isn't running yet (it may still be downloading its model). The browser's voice is used until it's ready."}
              </span>
            </label>
          )}
          {LOCAL_AI && form.speakReplies && form.ttsEngine === "kokoro" && (
            <label className="settings-field">
              Interviewer voice
              <select
                className="ui-input"
                value={form.kokoroVoice}
                onChange={(e) => patch("kokoroVoice", e.target.value)}
              >
                {(kokoroVoices.length ? kokoroVoices : [form.kokoroVoice || "bm_george"])
                  .filter((v) => /^[abh][fm]_/.test(v))
                  .map((v) => (
                    <option key={v} value={v}>
                      {kokoroVoiceLabel(v)}
                    </option>
                  ))}
              </select>
              <span className="settings-field-hint">
                <button
                  type="button"
                  className="settings-voice-test"
                  onClick={() => {
                    configureSpeech({ engine: "kokoro", kokoroVoice: form.kokoroVoice });
                    speakText(`Hi, I'm ${form.interviewerName || "Hobbs"}, and I'll be your interviewer today. Walk me through your design.`);
                  }}
                >
                  Test voice
                </button>{" "}
                <button type="button" className="settings-voice-test" onClick={() => stopSpeaking()}>
                  Stop
                </button>
              </span>
            </label>
          )}
          {isSpeechSupported() && form.speakReplies && (!LOCAL_AI || form.ttsEngine === "browser") && (
            <label className="settings-field">
              Interviewer voice
              <select
                className="ui-input"
                value={form.replyVoice}
                onChange={(e) => patch("replyVoice", e.target.value)}
              >
                <option value="">Browser default</option>
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.name}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
              <span className="settings-field-hint">
                Uses your browser&apos;s built-in voices, free and on this computer.{" "}
                <button
                  type="button"
                  className="settings-voice-test"
                  onClick={() =>
                    speakText("Hi, I'll be your interviewer today. Walk me through your design.", form.replyVoice)
                  }
                >
                  Test voice
                </button>{" "}
                <button type="button" className="settings-voice-test" onClick={() => stopSpeaking()}>
                  Stop
                </button>
              </span>
            </label>
          )}
        </section>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
